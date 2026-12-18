"use server";

import { and, count, desc, eq, inArray, sql } from "drizzle-orm";
import { headers } from "next/headers";
import { after } from "next/server";

import { recordAudit } from "@/modules/audit/audit.service";
import { requestTypes } from "@/modules/request-types/request-types.schema";
import { buildFormValidator } from "@/modules/request-types/request-types.validation";
import { ATTACHMENT_MAX_BYTES } from "@/modules/requests/requests.constant";
import {
  attachments,
  requestComments,
  requestCounters,
  requestFollowers,
  requestItems,
  requestRevisions,
  requests,
  type RequestSnapshot,
} from "@/modules/requests/requests.schema";
import { formatRequestCode, isAllowedAttachmentName, resolveAttachmentType } from "@/modules/requests/requests.service";
import { user } from "@/modules/users/users.schema";
import { ROLES } from "@/shared/constants/role.constant";
import { ActionError, authedProcedure, roleProcedure } from "@/shared/libs/action.lib";
import { auth } from "@/shared/libs/auth.lib";
import { db } from "@/shared/libs/db.lib";
import { logger } from "@/shared/libs/logger.lib";
import { flushMailOutbox, isMailConfigured } from "@/shared/libs/mail.lib";
import { deleteStoredFile, saveFile } from "@/shared/libs/storage.lib";

import {
  advance,
  closeOpenWork,
  createRound,
  hashContent,
  liveInstances,
  loadFacts,
  loadRequestContent,
  loadRequester,
  loadStepConfigs,
  planRoute,
  type RequestCtx,
  saveRevision,
} from "./approvals.engine";
import {
  beforeSubmitValidate,
  computeOverBudget,
  onClosed,
  onRequesterSigned,
  onResubmitted,
  onSubmitted,
} from "./approvals.hooks";
import {
  followersOf,
  notify,
  notifyProgress,
  type Outbox,
  queueNotificationMails,
  type Tx,
  withDelegates,
} from "./approvals.notify";
import { canViewRequest, countPendingApprovals, getActorContext } from "./approvals.query";
import { approvalLimits, approvals, requestConsultations, stepInstances } from "./approvals.schema";
import { amountFromNumeric, decideAct, draftItemsTotal, evaluateStep, planResume } from "./approvals.service";
import {
  answerConsultInput,
  approvalLimitIdInput,
  approvalLimitInput,
  approveInput,
  cancelInput,
  commentInput,
  consultInput,
  followersInput,
  previewRouteInput,
  reassignInput,
  rejectInput,
  requestIdInput,
  returnInput,
  submitInput,
} from "./approvals.validation";

const PLEDGE = "Tôi cam đoan nội dung đề nghị là đúng sự thật và chịu trách nhiệm trước pháp luật";

async function inTransaction<T>(work: (tx: Tx, outbox: Outbox) => Promise<T>) {
  const result = await db.transaction(async (tx) => {
    const outbox: Outbox = [];
    const value = await work(tx, outbox);
    await queueNotificationMails(tx, outbox);
    return value;
  });
  if (isMailConfigured) after(() => flushMailOutbox().catch((error) => logger.error("mail.flush_failed", { error })));
  return result;
}

async function confirmPassword(password: string | undefined) {
  if (!password) throw new ActionError("UNPROCESSABLE_CONTENT", "Vui lòng nhập lại mật khẩu để ký xác nhận");
  try {
    await auth.api.verifyPassword({ body: { password }, headers: await headers() });
  } catch {
    throw new ActionError("FORBIDDEN", "Mật khẩu xác nhận không đúng");
  }
}

async function lockRequest(tx: Tx, requestId: string) {
  const [request] = await tx.select().from(requests).where(eq(requests.id, requestId)).for("update");
  if (!request) throw new ActionError("NOT_FOUND", "Không tìm thấy đơn");
  return request;
}

type RequestRow = Awaited<ReturnType<typeof lockRequest>>;

function ctxOf(request: RequestRow, patch: Partial<RequestCtx> = {}): RequestCtx {
  return {
    id: request.id,
    code: request.code ?? "",
    title: request.title,
    requesterId: request.requesterId,
    round: request.round,
    snapshot: request.snapshot!,
    ...patch,
  };
}

async function validateContent(tx: Tx, request: RequestRow, snapshot: Pick<RequestSnapshot, "formSchema" | "hasLineItems">) {
  const form = buildFormValidator(snapshot.formSchema).safeParse(request.formData);
  if (!form.success) {
    const field = snapshot.formSchema.find((f) => f.key === form.error.issues[0]?.path[0]);
    throw new ActionError(
      "UNPROCESSABLE_CONTENT",
      field ? `Biểu mẫu chưa hợp lệ ở trường "${field.label}"` : "Biểu mẫu còn thiếu thông tin bắt buộc",
    );
  }
  if (snapshot.hasLineItems) {
    const [{ total }] = await tx.select({ total: count() }).from(requestItems).where(eq(requestItems.requestId, request.id));
    if (total === 0) throw new ActionError("UNPROCESSABLE_CONTENT", "Cần ít nhất một hạng mục chi tiết");
  }
}

async function buildRouteFor(tx: Tx, request: RequestRow, snapshot: Omit<RequestSnapshot, "route">) {
  const requester = await loadRequester(tx, request.requesterId);
  const overBudget = await computeOverBudget(tx, request.id);
  const facts = await loadFacts(tx, { ...request, departmentId: requester.departmentId }, overBudget);
  const route = await planRoute(tx, {
    requester,
    steps: snapshot.steps,
    formSchema: snapshot.formSchema,
    allowOverBudget: snapshot.allowOverBudget || overBudget,
    facts,
  });
  if (route.problems.length > 0) throw new ActionError("PRECONDITION_FAILED", route.problems[0]);
  return { route: route.steps, requester };
}

async function requesterSignatureNeeded(requestId: string, userId: string) {
  const [row] = await db
    .select({ status: requests.status, snapshot: requests.snapshot, typeFlag: requestTypes.requiresRequesterSignature })
    .from(requests)
    .innerJoin(requestTypes, eq(requestTypes.id, requests.requestTypeId))
    .where(and(eq(requests.id, requestId), eq(requests.requesterId, userId)));
  if (!row) return false;
  return row.status === "RETURNED" ? Boolean(row.snapshot?.requiresRequesterSignature) : row.typeFlag;
}

async function checkRequesterSignature(input: { requestId: string; password?: string; pledge?: boolean }, userId: string) {
  if (!(await requesterSignatureNeeded(input.requestId, userId))) return false;
  if (!input.pledge) throw new ActionError("UNPROCESSABLE_CONTENT", `Vui lòng xác nhận: "${PLEDGE}"`);
  await confirmPassword(input.password);
  return true;
}

export const submitRequest = authedProcedure
  .createServerAction()
  .input(submitInput)
  .handler(async ({ input, ctx }) => {
    const signed = await checkRequesterSignature(input, ctx.user.id);
    return inTransaction(async (tx, outbox) => {
      const request = await lockRequest(tx, input.requestId);
      if (request.requesterId !== ctx.user.id) throw new ActionError("NOT_FOUND", "Không tìm thấy đơn của bạn");
      if (request.status !== "DRAFT") throw new ActionError("CONFLICT", "Đơn này đã được gửi");

      const [type] = await tx.select().from(requestTypes).where(eq(requestTypes.id, request.requestTypeId)).for("share");
      if (!type?.isActive) throw new ActionError("PRECONDITION_FAILED", "Loại đơn đã ngừng sử dụng");
      const steps = await loadStepConfigs(tx, type.id);
      if (steps.length === 0) throw new ActionError("PRECONDITION_FAILED", "Loại đơn chưa được cấu hình bước duyệt");
      const base = {
        formSchema: type.formSchema,
        hasLineItems: type.hasLineItems,
        slaHours: type.slaHours,
        allowOverBudget: type.allowOverBudget,
        requiresRequesterSignature: type.requiresRequesterSignature,
        steps,
      };
      await validateContent(tx, request, base);
      await beforeSubmitValidate(tx, request.id);
      const { route, requester } = await buildRouteFor(tx, request, base);

      const now = new Date();
      let code = request.code;
      if (!code) {
        const year = now.getFullYear();
        const [counter] = await tx
          .insert(requestCounters)
          .values({ year, lastNumber: 1 })
          .onConflictDoUpdate({ target: requestCounters.year, set: { lastNumber: sql`${requestCounters.lastNumber} + 1` } })
          .returning({ lastNumber: requestCounters.lastNumber });
        code = formatRequestCode(year, counter.lastNumber);
      }
      const round = request.round + 1;
      const snapshot: RequestSnapshot = { ...base, route };
      await tx
        .update(requests)
        .set({
          status: "IN_REVIEW",
          code,
          round,
          submittedAt: request.submittedAt ?? now,
          resubmittedAt: request.submittedAt ? now : null,
          departmentId: requester.departmentId,
          snapshot,
        })
        .where(eq(requests.id, request.id));
      const revision = await saveRevision(tx, request.id, round, { signedById: signed ? ctx.user.id : null });
      if (signed) await onRequesterSigned(tx, request.id, revision.id);
      await onSubmitted(tx, request.id, ctx.user.id);
      await createRound(tx, outbox, ctxOf({ ...request, code, round, snapshot }), route, new Map());
      await recordAudit(tx, ctx.user, {
        action: round > 1 ? "REQUEST_RESUBMITTED" : "REQUEST_SUBMITTED",
        targetType: "request",
        targetId: request.id,
        summary: `${code} · ${request.title}${signed ? " (đã ký xác nhận)" : ""}`,
        changes: { round, sha256: revision.sha256 },
      });
      return { id: request.id, code };
    });
  });

async function lockActionable(tx: Tx, approvalId: string, actorId: string) {
  const [target] = await tx.select({ requestId: approvals.requestId }).from(approvals).where(eq(approvals.id, approvalId));
  if (!target) throw new ActionError("NOT_FOUND", "Không tìm thấy lượt duyệt");
  const request = await lockRequest(tx, target.requestId);
  const [row] = await tx
    .select({ approval: approvals, instance: stepInstances })
    .from(approvals)
    .innerJoin(stepInstances, eq(stepInstances.id, approvals.stepInstanceId))
    .where(eq(approvals.id, approvalId))
    .for("update", { of: approvals });
  if (!row) throw new ActionError("NOT_FOUND", "Không tìm thấy lượt duyệt");
  if (request.status !== "IN_REVIEW" || row.instance.status !== "ACTIVE") {
    throw new ActionError("CONFLICT", "Đơn không còn chờ duyệt ở bước này");
  }
  const actor = await getActorContext(actorId);
  const decision = decideAct(
    { result: row.approval.result, approverId: row.approval.approverId, requesterId: request.requesterId },
    actorId,
    actor.delegators.map((d) => d.id),
  );
  if (!decision.allowed) {
    if (decision.reason === "NOT_WAITING") throw new ActionError("CONFLICT", "Lượt duyệt này đã được xử lý");
    if (decision.reason === "OWN_REQUEST") throw new ActionError("FORBIDDEN", "Bạn không thể tự duyệt đơn của mình");
    throw new ActionError("FORBIDDEN", "Bạn không phải người duyệt của bước này");
  }
  return { request, approval: row.approval, instance: row.instance, onBehalfOfId: decision.onBehalfOfId };
}

async function stepOutcome(tx: Tx, instanceId: string, mode: Parameters<typeof evaluateStep>[0], quorum: number | null) {
  const votes = await tx
    .select({ result: approvals.result, required: approvals.required })
    .from(approvals)
    .where(eq(approvals.stepInstanceId, instanceId));
  return evaluateStep(mode, quorum, votes);
}

async function completeStep(tx: Tx, instanceId: string, status: "APPROVED" | "REJECTED" | "RETURNED") {
  const now = new Date();
  await tx.update(stepInstances).set({ status, completedAt: now }).where(eq(stepInstances.id, instanceId));
  await tx
    .update(approvals)
    .set({ result: "CANCELLED", decidedAt: now })
    .where(and(eq(approvals.stepInstanceId, instanceId), eq(approvals.result, "WAITING")));
}

function actorLabel(name: string, onBehalfOfName: string | null) {
  return onBehalfOfName ? `${name} (thay ${onBehalfOfName})` : name;
}

async function nameOf(tx: Tx, id: string | null) {
  if (!id) return null;
  const [row] = await tx.select({ name: user.name }).from(user).where(eq(user.id, id));
  return row?.name ?? null;
}

export const approveRequest = authedProcedure
  .createServerAction()
  .input(approveInput)
  .handler(async ({ input, ctx }) => {
    const [pre] = await db
      .select({ config: stepInstances.config })
      .from(approvals)
      .innerJoin(stepInstances, eq(stepInstances.id, approvals.stepInstanceId))
      .where(eq(approvals.id, input.approvalId));
    const needsSignature = Boolean(pre?.config.requiresSignature);
    if (needsSignature) await confirmPassword(input.password);

    return inTransaction(async (tx, outbox) => {
      const { request, approval, instance, onBehalfOfId } = await lockActionable(tx, input.approvalId, ctx.user.id);
      const now = new Date();
      const contentHash = instance.config.requiresSignature ? hashContent(await loadRequestContent(tx, request.id)) : null;
      await tx
        .update(approvals)
        .set({
          result: "APPROVED",
          actedById: ctx.user.id,
          onBehalfOfId,
          comment: input.comment,
          decidedAt: now,
          contentHash,
          signedAt: contentHash ? now : null,
        })
        .where(eq(approvals.id, approval.id));

      const outcome = await stepOutcome(tx, instance.id, instance.config.mode, instance.config.quorum);
      const who = actorLabel(ctx.user.name, await nameOf(tx, onBehalfOfId));
      let completed = false;
      if (outcome === "APPROVED") {
        await completeStep(tx, instance.id, "APPROVED");
        completed = (await advance(tx, outbox, ctxOf(request), instance.stepOrder)) === "APPROVED";
      } else if (outcome === "REJECTED") {
        await closeRejected(tx, outbox, request, instance.id, `${instance.name}: không đạt số phiếu đồng ý`);
      } else {
        await notifyProgress(tx, outbox, request, `${request.code}: ${who} đã đồng ý ở bước ${instance.name}, chờ các thành viên còn lại`);
      }
      await recordAudit(tx, ctx.user, {
        action: "REQUEST_APPROVED",
        targetType: "request",
        targetId: request.id,
        summary: `${request.code} · ${instance.name}${onBehalfOfId ? " (duyệt thay)" : ""}`,
        changes: { round: request.round, step: instance.stepOrder, onBehalfOfId },
      });
      if (contentHash) {
        await recordAudit(tx, ctx.user, {
          action: "REQUEST_SIGNED",
          targetType: "request",
          targetId: request.id,
          summary: `${request.code} · ký duyệt ${instance.config.signerTitle ?? instance.name}`,
          changes: { sha256: contentHash, approvalId: approval.id },
        });
      }
      return { completed };
    });
  });

async function closeRejected(
  tx: Tx,
  outbox: Outbox,
  request: RequestRow,
  instanceId: string,
  reason: string,
) {
  await completeStep(tx, instanceId, "REJECTED");
  await closeOpenWork(tx, request.id, request.round);
  await tx.update(requests).set({ status: "REJECTED", completedAt: new Date() }).where(eq(requests.id, request.id));
  await onClosed(tx, request.id, "REJECTED");
  await notifyProgress(tx, outbox, request, `${request.code} bị từ chối: ${reason}`, "REQUEST_REJECTED");
}

export const rejectRequest = authedProcedure
  .createServerAction()
  .input(rejectInput)
  .handler(async ({ input, ctx }) => {
    await inTransaction(async (tx, outbox) => {
      const { request, approval, instance, onBehalfOfId } = await lockActionable(tx, input.approvalId, ctx.user.id);
      await tx
        .update(approvals)
        .set({ result: "REJECTED", actedById: ctx.user.id, onBehalfOfId, comment: input.comment, decidedAt: new Date() })
        .where(eq(approvals.id, approval.id));
      const outcome = await stepOutcome(tx, instance.id, instance.config.mode, instance.config.quorum);
      if (outcome === "REJECTED") {
        await closeRejected(tx, outbox, request, instance.id, `${instance.name} — ${input.comment}`);
      } else {
        await notifyProgress(tx, outbox, request, `${request.code}: ${ctx.user.name} không đồng ý ở bước ${instance.name}`);
      }
      await recordAudit(tx, ctx.user, {
        action: "REQUEST_REJECTED",
        targetType: "request",
        targetId: request.id,
        summary: `${request.code} · ${instance.name}: ${input.comment}`,
        changes: { round: request.round, step: instance.stepOrder, onBehalfOfId },
      });
    });
  });

export const returnRequest = authedProcedure
  .createServerAction()
  .input(returnInput)
  .handler(async ({ input, ctx }) => {
    return inTransaction(async (tx, outbox) => {
      const { request, approval, instance, onBehalfOfId } = await lockActionable(tx, input.approvalId, ctx.user.id);
      await tx
        .update(approvals)
        .set({ result: "RETURNED", actedById: ctx.user.id, onBehalfOfId, comment: input.comment, decidedAt: new Date() })
        .where(eq(approvals.id, approval.id));
      await completeStep(tx, instance.id, "RETURNED");

      const live = await liveInstances(tx, request.id, request.round);
      const previous =
        instance.config.returnTarget === "PREVIOUS_STEP"
          ? [...live].reverse().find((i) => i.stepOrder < instance.stepOrder && i.status === "APPROVED")
          : undefined;
      const summary = `${request.code} · ${instance.name}: ${input.comment}`;

      if (previous) {
        for (const source of [previous, instance]) {
          await tx.insert(stepInstances).values({
            requestId: request.id,
            round: request.round,
            stepOrder: source.stepOrder,
            name: source.name,
            status: "PENDING",
            reason: source.id === previous.id ? `Mở lại do ${instance.name} trả lại: ${input.comment}` : source.config.reason,
            config: source.config,
          });
        }
        await advance(tx, outbox, ctxOf(request), previous.stepOrder - 1);
        await notifyProgress(
          tx,
          outbox,
          request,
          `${request.code} bị trả lại từ bước ${instance.name} về bước ${previous.name}: ${input.comment}`,
          "REQUEST_RETURNED",
        );
        await recordAudit(tx, ctx.user, {
          action: "REQUEST_RETURNED",
          targetType: "request",
          targetId: request.id,
          summary: `${summary} (về bước ${previous.name})`,
          changes: { round: request.round, step: instance.stepOrder, target: "PREVIOUS_STEP" },
        });
        return { target: "PREVIOUS_STEP" as const };
      }

      await closeOpenWork(tx, request.id, request.round);
      await tx.update(requests).set({ status: "RETURNED" }).where(eq(requests.id, request.id));
      await onClosed(tx, request.id, "RETURNED", ctx.user.id);
      await notifyProgress(
        tx,
        outbox,
        request,
        `${request.code} bị trả lại ở bước ${instance.name}: ${input.comment}`,
        "REQUEST_RETURNED",
      );
      await recordAudit(tx, ctx.user, {
        action: "REQUEST_RETURNED",
        targetType: "request",
        targetId: request.id,
        summary,
        changes: { round: request.round, step: instance.stepOrder, target: "REQUESTER", onBehalfOfId },
      });
      return { target: "REQUESTER" as const };
    });
  });

export const resubmitRequest = authedProcedure
  .createServerAction()
  .input(submitInput)
  .handler(async ({ input, ctx }) => {
    const signed = await checkRequesterSignature(input, ctx.user.id);
    return inTransaction(async (tx, outbox) => {
      const request = await lockRequest(tx, input.requestId);
      if (request.requesterId !== ctx.user.id) throw new ActionError("NOT_FOUND", "Không tìm thấy đơn của bạn");
      if (request.status !== "RETURNED") throw new ActionError("CONFLICT", "Đơn này không ở trạng thái bị trả lại");
      const snapshot = request.snapshot!;
      await validateContent(tx, request, snapshot);
      await beforeSubmitValidate(tx, request.id);

      const live = await liveInstances(tx, request.id, request.round);
      const returned = [...live].reverse().find((i) => i.status === "RETURNED");
      const [returnRow] = returned
        ? await tx
            .select({ comment: approvals.comment })
            .from(approvals)
            .where(and(eq(approvals.stepInstanceId, returned.id), eq(approvals.result, "RETURNED")))
            .limit(1)
        : [];
      const { route } = await buildRouteFor(tx, request, snapshot);
      const approvedBefore = new Map(
        live.filter((i) => i.status === "APPROVED").map((i) => [i.stepOrder, i.carriedFromId ?? i.id] as const),
      );
      const [previous] = await tx
        .select({ totalAmount: requestRevisions.totalAmount })
        .from(requestRevisions)
        .where(eq(requestRevisions.requestId, request.id))
        .orderBy(desc(requestRevisions.revision))
        .limit(1);
      const [current] = await tx.select({ totalAmount: requests.totalAmount }).from(requests).where(eq(requests.id, request.id));
      const amountIncreased = amountFromNumeric(current?.totalAmount) > amountFromNumeric(previous?.totalAmount);
      const finance = await onResubmitted(tx, request.id, ctx.user.id);
      const requiresFullReview = finance.requiresFullReview || amountIncreased;
      const resumeAt =
        !requiresFullReview && returned && returned.config.resumeFrom === "RETURNING_STEP" ? returned.stepOrder : null;
      const carry = new Map(
        planResume(route, new Set(requiresFullReview ? [] : approvedBefore.keys()), resumeAt)
          .filter((d) => d.carry)
          .map((d) => [d.stepOrder, approvedBefore.get(d.stepOrder)!] as const),
      );

      const round = request.round + 1;
      const nextSnapshot: RequestSnapshot = { ...snapshot, route };
      await tx
        .update(requests)
        .set({ status: "IN_REVIEW", round, resubmittedAt: new Date(), snapshot: nextSnapshot })
        .where(eq(requests.id, request.id));
      const revision = await saveRevision(tx, request.id, round, {
        returnReason: returnRow?.comment ?? null,
        signedById: signed ? ctx.user.id : null,
      });
      if (signed) await onRequesterSigned(tx, request.id, revision.id);
      await createRound(tx, outbox, ctxOf(request, { round, snapshot: nextSnapshot }), route, carry);
      await recordAudit(tx, ctx.user, {
        action: "REQUEST_RESUBMITTED",
        targetType: "request",
        targetId: request.id,
        summary: `${request.code} · vòng ${round}${carry.size ? `, giữ ${carry.size} bước đã duyệt` : ""}`,
        changes: { round, sha256: revision.sha256, carried: [...carry.keys()], requiresFullReview },
      });
      return { id: request.id };
    });
  });

export const withdrawRequest = authedProcedure
  .createServerAction()
  .input(requestIdInput)
  .handler(async ({ input, ctx }) => {
    await inTransaction(async (tx, outbox) => {
      const request = await lockRequest(tx, input.requestId);
      if (request.requesterId !== ctx.user.id) throw new ActionError("NOT_FOUND", "Không tìm thấy đơn của bạn");
      if (request.status !== "IN_REVIEW") throw new ActionError("CONFLICT", "Chỉ rút được đơn đang chờ duyệt");
      const [{ total }] = await tx
        .select({ total: count() })
        .from(approvals)
        .where(and(eq(approvals.requestId, request.id), eq(approvals.round, request.round), eq(approvals.result, "APPROVED")));
      if (total > 0) {
        throw new ActionError("CONFLICT", "Đã có người duyệt trong vòng này nên không rút về được. Bạn có thể hủy đơn.");
      }
      const assignees = await closeOpenWork(tx, request.id, request.round);
      await tx.update(requests).set({ status: "DRAFT", snapshot: null }).where(eq(requests.id, request.id));
      await onClosed(tx, request.id, "WITHDRAWN", ctx.user.id);
      await notify(tx, outbox, await withDelegates(tx, assignees, request.requesterId), {
        type: "REQUEST_PROGRESS",
        title: `${request.code} đã được người đề xuất rút về để sửa: ${request.title}`,
        href: `/workspace/approvals/${request.id}`,
      });
      await recordAudit(tx, ctx.user, {
        action: "REQUEST_WITHDRAWN",
        targetType: "request",
        targetId: request.id,
        summary: `${request.code} · ${request.title}`,
        changes: { round: request.round },
      });
    });
  });

export const cancelRequest = authedProcedure
  .createServerAction()
  .input(cancelInput)
  .handler(async ({ input, ctx }) => {
    await inTransaction(async (tx, outbox) => {
      const request = await lockRequest(tx, input.requestId);
      if (request.requesterId !== ctx.user.id) throw new ActionError("NOT_FOUND", "Không tìm thấy đơn của bạn");
      if (!["DRAFT", "IN_REVIEW", "RETURNED"].includes(request.status)) {
        throw new ActionError("CONFLICT", "Chỉ hủy được đơn nháp, đang chờ duyệt hoặc bị trả lại");
      }
      if (request.status === "DRAFT" && !request.code) {
        throw new ActionError("PRECONDITION_FAILED", "Đơn nháp chưa từng gửi, hãy dùng nút Xóa nháp");
      }
      const assignees = await closeOpenWork(tx, request.id, request.round);
      const [returner] =
        request.status === "RETURNED"
          ? await tx
              .select({ actedById: approvals.actedById })
              .from(approvals)
              .where(and(eq(approvals.requestId, request.id), eq(approvals.result, "RETURNED")))
              .orderBy(desc(approvals.decidedAt))
              .limit(1)
          : [];
      await tx
        .update(requests)
        .set({ status: "CANCELLED", completedAt: new Date(), cancelReason: input.reason })
        .where(eq(requests.id, request.id));
      await onClosed(tx, request.id, "CANCELLED", ctx.user.id);
      const title = `${request.code} đã bị người đề xuất hủy: ${input.reason}`;
      await notify(
        tx,
        outbox,
        await withDelegates(tx, [...assignees, ...(returner?.actedById ? [returner.actedById] : [])], request.requesterId),
        { type: "REQUEST_CANCELLED", title, href: `/workspace/approvals/${request.id}` },
      );
      await notify(
        tx,
        outbox,
        (await followersOf(tx, request.id)).filter((id) => id !== request.requesterId),
        { type: "REQUEST_CANCELLED", title, href: `/workspace/approvals/${request.id}` },
      );
      await recordAudit(tx, ctx.user, {
        action: "REQUEST_CANCELLED",
        targetType: "request",
        targetId: request.id,
        summary: `${request.code} · ${input.reason}`,
        changes: { from: request.status, reason: input.reason },
      });
    });
  });

export const reassignApproval = roleProcedure(ROLES.ADMIN)
  .createServerAction()
  .input(reassignInput)
  .handler(async ({ input, ctx }) => {
    await inTransaction(async (tx, outbox) => {
      const [target] = await tx.select({ requestId: approvals.requestId }).from(approvals).where(eq(approvals.id, input.approvalId));
      if (!target) throw new ActionError("NOT_FOUND", "Không tìm thấy lượt duyệt");
      const request = await lockRequest(tx, target.requestId);
      const [row] = await tx.select().from(approvals).where(eq(approvals.id, input.approvalId)).for("update");
      if (request.status !== "IN_REVIEW" || row.result !== "WAITING") {
        throw new ActionError("CONFLICT", "Lượt duyệt này đã được xử lý");
      }
      if (input.approverId === request.requesterId) {
        throw new ActionError("UNPROCESSABLE_CONTENT", "Không thể giao cho chính người làm đơn");
      }
      const [assignee] = await tx.select({ banned: user.banned, name: user.name }).from(user).where(eq(user.id, input.approverId));
      if (!assignee || assignee.banned) {
        throw new ActionError("UNPROCESSABLE_CONTENT", "Người được chọn không tồn tại hoặc đã bị khóa");
      }
      const [duplicate] = await tx
        .select({ id: approvals.id })
        .from(approvals)
        .where(
          and(
            eq(approvals.stepInstanceId, row.stepInstanceId!),
            eq(approvals.approverId, input.approverId),
            eq(approvals.result, "WAITING"),
          ),
        );
      if (duplicate) throw new ActionError("CONFLICT", "Người này đang là người duyệt của bước");
      const now = new Date();
      await tx.update(approvals).set({ result: "CANCELLED", decidedAt: now }).where(eq(approvals.id, row.id));
      await tx.insert(approvals).values({
        requestId: row.requestId,
        stepInstanceId: row.stepInstanceId,
        round: row.round,
        stepOrder: row.stepOrder,
        stepName: row.stepName,
        approverId: input.approverId,
        required: row.required,
        dueAt: row.dueAt,
        reassignedById: ctx.user.id,
        reassignedAt: now,
        escalatedFromId: row.id,
      });
      await recordAudit(tx, ctx.user, {
        action: "APPROVAL_REASSIGNED",
        targetType: "approval",
        targetId: row.id,
        summary: `${request.code} · ${row.stepName} → ${assignee.name}`,
        changes: { approverId: { from: row.approverId, to: input.approverId } },
      });
      await notify(tx, outbox, await withDelegates(tx, [input.approverId], request.requesterId), {
        type: "APPROVAL_NEEDED",
        title: `${request.code} được giao cho bạn duyệt (${row.stepName}): ${request.title}`,
        href: `/workspace/approvals/${request.id}`,
      });
      if (row.approverId) {
        await notify(tx, outbox, [row.approverId], {
          type: "REQUEST_PROGRESS",
          title: `${request.code} · ${row.stepName} đã được quản trị viên giao lại cho ${assignee.name}`,
          href: `/workspace/approvals/${request.id}`,
        });
      }
    });
  });

async function actingRow(tx: Tx, requestId: string, actorId: string) {
  const actor = await getActorContext(actorId);
  const ids = [actorId, ...actor.delegators.map((d) => d.id)];
  const [row] = await tx
    .select({ id: approvals.id })
    .from(approvals)
    .where(and(eq(approvals.requestId, requestId), eq(approvals.result, "WAITING"), inArray(approvals.approverId, ids)))
    .limit(1);
  return row;
}

export const consultRequest = authedProcedure
  .createServerAction()
  .input(consultInput)
  .handler(async ({ input, ctx }) => {
    await inTransaction(async (tx, outbox) => {
      const request = await lockRequest(tx, input.requestId);
      if (request.status !== "IN_REVIEW" || !(await actingRow(tx, request.id, ctx.user.id))) {
        throw new ActionError("FORBIDDEN", "Chỉ người đang giữ lượt duyệt mới được xin ý kiến");
      }
      const targets = [...new Set(input.userIds)].filter((id) => id !== ctx.user.id);
      const people = await tx
        .select({ id: user.id, name: user.name })
        .from(user)
        .where(and(inArray(user.id, targets), sql`${user.banned} is not true`));
      if (people.length === 0) throw new ActionError("UNPROCESSABLE_CONTENT", "Người được hỏi không hợp lệ");
      await tx.insert(requestConsultations).values(
        people.map((p) => ({ requestId: request.id, round: request.round, askedById: ctx.user.id, askedToId: p.id, question: input.question })),
      );
      await notify(tx, outbox, people.map((p) => p.id), {
        type: "CONSULT_REQUESTED",
        title: `${ctx.user.name} xin ý kiến về ${request.code}: ${input.question}`,
        href: `/workspace/approvals/${request.id}`,
      });
      await recordAudit(tx, ctx.user, {
        action: "REQUEST_CONSULTED",
        targetType: "request",
        targetId: request.id,
        summary: `${request.code} · hỏi ${people.map((p) => p.name).join(", ")}`,
        changes: { question: input.question },
      });
    });
  });

export const answerConsultation = authedProcedure
  .createServerAction()
  .input(answerConsultInput)
  .handler(async ({ input, ctx }) => {
    await inTransaction(async (tx, outbox) => {
      const [row] = await tx
        .select()
        .from(requestConsultations)
        .where(eq(requestConsultations.id, input.consultationId))
        .for("update");
      if (!row || row.askedToId !== ctx.user.id) throw new ActionError("NOT_FOUND", "Không tìm thấy yêu cầu xin ý kiến");
      if (row.answeredAt) throw new ActionError("CONFLICT", "Bạn đã trả lời yêu cầu này");
      await tx
        .update(requestConsultations)
        .set({ answer: input.answer, answeredAt: new Date() })
        .where(eq(requestConsultations.id, row.id));
      const [request] = await tx.select({ code: requests.code }).from(requests).where(eq(requests.id, row.requestId));
      await notify(tx, outbox, [row.askedById], {
        type: "CONSULT_ANSWERED",
        title: `${ctx.user.name} đã cho ý kiến về ${request?.code}: ${input.answer}`,
        href: `/workspace/approvals/${row.requestId}`,
      });
      await recordAudit(tx, ctx.user, {
        action: "REQUEST_CONSULT_ANSWERED",
        targetType: "request",
        targetId: row.requestId,
        summary: `${request?.code} · ${input.answer}`,
      });
    });
  });

export const addComment = authedProcedure
  .createServerAction()
  .input(commentInput, { type: "formData" })
  .handler(async ({ input, ctx }) => {
    if (!(await canViewRequest(input.requestId, ctx.user.id))) throw new ActionError("NOT_FOUND", "Không tìm thấy đơn");
    const file = input.file;
    let stored: { key: string; mimeType: string } | null = null;
    if (file) {
      if (file.size > ATTACHMENT_MAX_BYTES) throw new ActionError("PAYLOAD_TOO_LARGE", "Tệp vượt quá 10 MB");
      if (!isAllowedAttachmentName(file.name)) throw new ActionError("UNPROCESSABLE_CONTENT", "Chỉ nhận PDF, ảnh, Word hoặc Excel");
      const data = new Uint8Array(await file.arrayBuffer());
      const mimeType = resolveAttachmentType(data, file.name);
      if (!mimeType) throw new ActionError("UNPROCESSABLE_CONTENT", "Nội dung hoặc đuôi tệp không khớp định dạng");
      stored = { key: await saveFile(data), mimeType };
    }
    try {
      await inTransaction(async (tx, outbox) => {
        const [request] = await tx
          .select({ id: requests.id, code: requests.code, requesterId: requests.requesterId, status: requests.status })
          .from(requests)
          .where(eq(requests.id, input.requestId));
        if (!request || request.status === "DRAFT") throw new ActionError("PRECONDITION_FAILED", "Đơn nháp chưa có trao đổi");
        const [comment] = await tx
          .insert(requestComments)
          .values({ requestId: request.id, authorId: ctx.user.id, body: input.body })
          .returning({ id: requestComments.id });
        if (file && stored) {
          await tx.insert(attachments).values({
            requestId: request.id,
            commentId: comment.id,
            fileName: file.name.slice(0, 255),
            storageKey: stored.key,
            mimeType: stored.mimeType,
            sizeBytes: file.size,
            uploadedById: ctx.user.id,
          });
        }
        const participants = await tx
          .selectDistinct({ id: approvals.approverId })
          .from(approvals)
          .where(eq(approvals.requestId, request.id));
        const recipients = [request.requesterId, ...(await followersOf(tx, request.id)), ...participants.map((p) => p.id!)].filter(
          (id) => id && id !== ctx.user.id,
        );
        await notify(tx, outbox, recipients, {
          type: "REQUEST_COMMENTED",
          title: `${ctx.user.name} trao đổi về ${request.code}: ${input.body}`,
          href: `/workspace/approvals/${request.id}`,
        });
      });
    } catch (error) {
      if (stored) await deleteStoredFile(stored.key);
      throw error;
    }
  });

export const setFollowers = authedProcedure
  .createServerAction()
  .input(followersInput)
  .handler(async ({ input, ctx }) => {
    await db.transaction(async (tx) => {
      const request = await lockRequest(tx, input.requestId);
      if (request.requesterId !== ctx.user.id) throw new ActionError("NOT_FOUND", "Không tìm thấy đơn của bạn");
      await tx.delete(requestFollowers).where(eq(requestFollowers.requestId, request.id));
      const ids = [...new Set(input.userIds)].filter((id) => id !== ctx.user.id);
      if (ids.length) await tx.insert(requestFollowers).values(ids.map((userId) => ({ requestId: request.id, userId })));
    });
  });

export const previewRoute = authedProcedure
  .createServerAction()
  .input(previewRouteInput)
  .handler(async ({ input, ctx }) => {
    const [type] = await db.select().from(requestTypes).where(eq(requestTypes.id, input.requestTypeId));
    if (!type) throw new ActionError("NOT_FOUND", "Không tìm thấy loại đơn");
    let snapshot: Omit<RequestSnapshot, "route"> | null = null;
    if (input.requestId) {
      const [own] = await db
        .select({ snapshot: requests.snapshot, requesterId: requests.requesterId })
        .from(requests)
        .where(eq(requests.id, input.requestId));
      if (own?.requesterId === ctx.user.id && own.snapshot) snapshot = own.snapshot;
    }
    snapshot ??= {
      formSchema: type.formSchema,
      hasLineItems: type.hasLineItems,
      slaHours: type.slaHours,
      allowOverBudget: type.allowOverBudget,
      requiresRequesterSignature: type.requiresRequesterSignature,
      steps: await loadStepConfigs(db, type.id),
    };
    const requester = await loadRequester(db, ctx.user.id);
    let totalAmount = 0n;
    try {
      totalAmount = snapshot.hasLineItems ? draftItemsTotal(input.items) : 0n;
    } catch {
      totalAmount = 0n;
    }
    const facts = await loadFacts(
      db,
      { totalAmount: totalAmount.toString(), departmentId: requester.departmentId, urgency: input.urgency ?? type.defaultUrgency, formData: input.formData },
      false,
    );
    const route = await planRoute(db, {
      requester,
      steps: snapshot.steps,
      formSchema: snapshot.formSchema,
      allowOverBudget: snapshot.allowOverBudget,
      facts,
    });
    return {
      totalAmount: totalAmount.toString(),
      requiresRequesterSignature: snapshot.requiresRequesterSignature,
      problems: route.problems,
      steps: route.steps.map((s) => ({
        stepOrder: s.stepOrder,
        name: s.name,
        mode: s.mode,
        quorum: s.quorum,
        applies: s.applies,
        reason: s.reason,
        origin: s.origin,
        requiresSignature: s.requiresSignature,
        candidates: s.candidates.map((c) => c.name),
      })),
    };
  });

export type RoutePreview = NonNullable<Awaited<ReturnType<typeof previewRoute>>[0]>;

const adminProcedure = roleProcedure(ROLES.ADMIN);

export const saveApprovalLimit = adminProcedure
  .createServerAction()
  .input(approvalLimitInput)
  .handler(async ({ input, ctx }) => {
    await db.transaction(async (tx) => {
      const target = input.role ? eq(approvalLimits.role, input.role) : eq(approvalLimits.userId, input.userId!);
      const [existing] = await tx.select().from(approvalLimits).where(target).for("update");
      if (existing) {
        await tx.update(approvalLimits).set({ maxAmount: input.maxAmount }).where(eq(approvalLimits.id, existing.id));
      } else {
        await tx.insert(approvalLimits).values(input);
      }
      const subject = input.role ?? (await nameOf(tx, input.userId)) ?? "";
      await recordAudit(tx, ctx.user, {
        action: "APPROVAL_LIMIT_SAVED",
        targetType: "approval_limit",
        targetId: existing?.id ?? null,
        summary: `${subject}: ${input.maxAmount === null ? "không giới hạn" : `${input.maxAmount} đ`}`,
        changes: { maxAmount: { from: existing?.maxAmount ?? null, to: input.maxAmount } },
      });
    });
  });

export const deleteApprovalLimit = adminProcedure
  .createServerAction()
  .input(approvalLimitIdInput)
  .handler(async ({ input, ctx }) => {
    await db.transaction(async (tx) => {
      const [row] = await tx.delete(approvalLimits).where(eq(approvalLimits.id, input.id)).returning();
      if (!row) throw new ActionError("NOT_FOUND", "Không tìm thấy hạn mức");
      await recordAudit(tx, ctx.user, {
        action: "APPROVAL_LIMIT_DELETED",
        targetType: "approval_limit",
        targetId: row.id,
        summary: `${row.role ?? (await nameOf(tx, row.userId))}: ${row.maxAmount ?? "không giới hạn"}`,
      });
    });
  });

export const getMyPendingApprovalCount = authedProcedure
  .createServerAction()
  .handler(async ({ ctx }) => countPendingApprovals(ctx.user.id));

