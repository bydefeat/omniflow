import { and, asc, eq, gt, isNull, or } from "drizzle-orm";

import { approvals } from "@/modules/approvals/approvals.schema";

import { recordAudit } from "@/modules/audit/audit.service";
import { departments } from "@/modules/departments/departments.schema";
import { getOrganization } from "@/modules/documents/documents.service";
import { renderAcceptanceRecord } from "@/modules/documents/documents.template";
import { requestTypes } from "@/modules/request-types/request-types.schema";
import { replaceItems } from "@/modules/requests/requests.items";
import { attachments, requestItems, requests } from "@/modules/requests/requests.schema";
import { signingEnvelopes } from "@/modules/signing/signing.schema";
import { createEnvelope } from "@/modules/signing/signing.service";
import { user } from "@/modules/users/users.schema";
import { ActionError } from "@/shared/libs/action.lib";
import { db } from "@/shared/libs/db.lib";
import { isVatRate, sumVnd } from "@/shared/libs/money.lib";
import { formatPlaceDate } from "@/shared/libs/pdf.lib";

import {
  type Actor,
  committedAmount,
  ensureRequestFinance,
  itemTotals,
  linkedClaims,
  loadActor,
  loadRequestFinance,
  loadSettings,
  loadTypeSettings,
  type Tx,
  vnd,
} from "./finance.ledger";
import { VOUCHER_PREPARER_ROLES } from "./finance.constant";
import { requestFinance, suppliers } from "./finance.schema";
import {
  defaultSettlementDue,
  type LinkTarget,
  linkCapProblem,
  linkSourceProblem,
  linkTargetOf,
  vnDate,
} from "./finance.service";

type Executor = Pick<Tx, "select">;

const unprocessable = (message: string): never => {
  throw new ActionError("UNPROCESSABLE_CONTENT", message);
};

async function loadSource(tx: Tx | typeof db, sourceId: string, lock: boolean) {
  const query = tx
    .select({
      id: requests.id,
      code: requests.code,
      title: requests.title,
      reason: requests.reason,
      status: requests.status,
      requesterId: requests.requesterId,
      requestTypeId: requests.requestTypeId,
      typeCode: requestTypes.code,
      formData: requests.formData,
      payableAmount: requests.payableAmount,
      submittedAt: requests.submittedAt,
    })
    .from(requests)
    .innerJoin(requestTypes, eq(requestTypes.id, requests.requestTypeId))
    .where(eq(requests.id, sourceId));
  const [row] = lock ? await query.for("update", { of: requests }) : await query;
  if (!row) throw new ActionError("NOT_FOUND", "Không tìm thấy đơn gốc");
  const type = await loadTypeSettings(tx, row.requestTypeId);
  const kind = type?.kind ?? null;
  return { ...row, status: String(row.status), kind, target: linkTargetOf({ typeCode: row.typeCode, kind }) };
}

type Source = Awaited<ReturnType<typeof loadSource>>;

function estimateOf(formData: Record<string, unknown>) {
  const value = formData.estimatedCost;
  return typeof value === "string" && /^\d{1,15}$/.test(value) ? BigInt(value) : null;
}

export function capOf(source: Pick<Source, "kind" | "payableAmount" | "formData">) {
  if (source.kind) return vnd(source.payableAmount);
  return estimateOf(source.formData);
}

export async function usedOf(tx: Executor, source: Pick<Source, "id" | "kind">, excludeId?: string) {
  return (await linkedClaims(tx, source.id, excludeId)) + (source.kind ? await committedAmount(tx, source.id) : 0n);
}

const tripEnd = (formData: Record<string, unknown>) => {
  const dates = formData.tripDates;
  return Array.isArray(dates) && typeof dates[1] === "string" ? dates[1] : null;
};

export async function createLinkedDraft(tx: Tx, actor: Actor & { departmentId: string | null }, sourceId: string, wanted: LinkTarget) {
  const source = await loadSource(tx, sourceId, true);
  const problem = linkSourceProblem({
    status: source.status,
    sourceRequesterId: source.requesterId,
    actorId: actor.id,
    actorRoles: actor.roles,
    target: source.target,
    wanted,
  });
  if (problem) throw new ActionError("FORBIDDEN", problem);
  const cap = capOf(source);
  const used = await usedOf(tx, source);
  if (cap != null && used >= cap) throw new ActionError("CONFLICT", `Đơn ${source.code} đã được đề nghị hoặc chi đủ số được duyệt`);

  const [type] = await tx
    .select({ id: requestTypes.id, hasLineItems: requestTypes.hasLineItems, defaultUrgency: requestTypes.defaultUrgency })
    .from(requestTypes)
    .where(and(eq(requestTypes.code, wanted), eq(requestTypes.isActive, true)));
  if (!type) throw new ActionError("NOT_FOUND", `Chưa cấu hình loại đơn ${wanted}`);

  const sourceItems = await tx
    .select()
    .from(requestItems)
    .where(and(eq(requestItems.requestId, source.id), gt(requestItems.approvedQuantity, "0")))
    .orderBy(asc(requestItems.sortOrder));
  const form = source.formData;
  const purpose = typeof form.purpose === "string" ? form.purpose : source.reason;
  const estimate = estimateOf(form);
  const draft =
    wanted === "PAYMENT"
      ? {
          title: `Thanh toán ${source.title}`,
          reason: `Thanh toán cho hàng hóa, dịch vụ đã mua theo đơn ${source.code} đã được phê duyệt.`,
          formData: { payee: typeof form.supplier === "string" ? form.supplier : "" },
          items: sourceItems.map((item) => ({
            name: item.name,
            unit: item.unit,
            quantity: item.approvedQuantity!,
            unitPrice: item.approvedUnitPrice!,
            vatRate: isVatRate(item.vatRate) ? item.vatRate : ("KCT" as const),
          })),
        }
      : {
          title: `Tạm ứng ${source.title}`,
          reason: `Tạm ứng chi phí công tác theo đề nghị ${source.code} đã được phê duyệt. Mục đích: ${purpose}`,
          formData: { purpose: `Công tác ${typeof form.destination === "string" ? form.destination : ""}: ${purpose}`.slice(0, 500) },
          items:
            estimate && estimate > 0n
              ? [{ name: "Tạm ứng chi phí công tác", unit: "chuyến", quantity: "1", unitPrice: estimate.toString(), vatRate: "KCT" as const }]
              : [],
        };

  const [created] = await tx
    .insert(requests)
    .values({
      requesterId: actor.id,
      requestTypeId: type.id,
      departmentId: actor.departmentId,
      title: draft.title.slice(0, 200),
      reason: draft.reason,
      formData: draft.formData,
      urgency: type.defaultUrgency,
      sourceRequestId: source.id,
    })
    .returning({ id: requests.id });
  await replaceItems(tx, created.id, draft.items, type.hasLineItems);
  const sourceFinance = await loadRequestFinance(tx, source.id);
  if (wanted === "PAYMENT" && sourceFinance?.supplierId) {
    const [supplier] = await tx.select({ name: suppliers.name }).from(suppliers).where(eq(suppliers.id, sourceFinance.supplierId));
    await ensureRequestFinance(tx, created.id);
    await tx.update(requestFinance).set({ supplierId: sourceFinance.supplierId }).where(eq(requestFinance.requestId, created.id));
    if (supplier) await tx.update(requests).set({ formData: { payee: supplier.name } }).where(eq(requests.id, created.id));
  }
  if (wanted === "ADVANCE") {
    const settings = await loadSettings(tx);
    await ensureRequestFinance(tx, created.id);
    await tx
      .update(requestFinance)
      .set({ settlementDueDate: defaultSettlementDue(tripEnd(form), vnDate(), settings.advanceSettlementDays) })
      .where(eq(requestFinance.requestId, created.id));
  }
  await recordAudit(tx, actor, {
    action: "REQUEST_LINKED",
    targetType: "request",
    targetId: created.id,
    summary: `Lập ${wanted === "PAYMENT" ? "đề nghị thanh toán" : "đơn tạm ứng"} từ ${source.code} · ${source.title}`,
    changes: { sourceRequestId: source.id },
  });
  return { id: created.id };
}

export async function acceptanceOf(tx: Executor, requestId: string) {
  const [file] = await tx
    .select({ id: attachments.id, fileName: attachments.fileName })
    .from(attachments)
    .where(and(eq(attachments.requestId, requestId), eq(attachments.isAcceptanceRecord, true), isNull(attachments.removedAt)))
    .limit(1);
  const rf = await loadRequestFinance(tx, requestId);
  const [envelope] = rf?.acceptanceEnvelopeId
    ? await tx
        .select({ id: signingEnvelopes.id, status: signingEnvelopes.status })
        .from(signingEnvelopes)
        .where(eq(signingEnvelopes.id, rf.acceptanceEnvelopeId))
    : [];
  const [confirmer] =
    file && rf?.acceptanceConfirmedAttachmentId === file.id && rf.acceptanceConfirmedById
      ? await tx.select({ name: user.name }).from(user).where(eq(user.id, rf.acceptanceConfirmedById))
      : [];
  const signed = envelope?.status === "COMPLETED";
  return {
    file: file ?? null,
    envelope: envelope ?? null,
    done: Boolean(file) || signed,
    confirmed: signed || Boolean(confirmer),
    confirmation: confirmer ? { name: confirmer.name, at: rf!.acceptanceConfirmedAt! } : null,
  };
}

export async function acceptanceConfirmProblem(tx: Executor, actor: Actor, requestId: string) {
  const [request] = await tx.select({ requesterId: requests.requesterId, status: requests.status }).from(requests).where(eq(requests.id, requestId));
  if (!request) return "Không tìm thấy đơn";
  if (request.requesterId === actor.id) return "Người làm đơn không tự xác nhận biên bản nghiệm thu của mình";
  if (!["PENDING", "IN_REVIEW", "APPROVED", "COMPLETED"].includes(String(request.status))) return "Chỉ xác nhận biên bản khi đơn đã trình";
  if (VOUCHER_PREPARER_ROLES.some((r) => actor.roles.includes(r))) return null;
  const [approver] = await tx
    .select({ id: approvals.id })
    .from(approvals)
    .where(and(eq(approvals.requestId, requestId), or(eq(approvals.approverId, actor.id), eq(approvals.actedById, actor.id))))
    .limit(1);
  return approver ? null : "Chỉ kế toán hoặc người duyệt đơn được xác nhận biên bản nghiệm thu";
}

export async function confirmAcceptanceFile(tx: Tx, actor: Actor, requestId: string) {
  const [locked] = await tx.select({ code: requests.code, title: requests.title }).from(requests).where(eq(requests.id, requestId)).for("update");
  if (!locked) throw new ActionError("NOT_FOUND", "Không tìm thấy đơn");
  const problem = await acceptanceConfirmProblem(tx, actor, requestId);
  if (problem) throw new ActionError("FORBIDDEN", problem);
  const current = await acceptanceOf(tx, requestId);
  if (!current.file) throw new ActionError("CONFLICT", "Đơn chưa đánh dấu tệp biên bản nghiệm thu");
  if (current.confirmed) throw new ActionError("CONFLICT", "Biên bản nghiệm thu đã được xác nhận");
  await ensureRequestFinance(tx, requestId);
  await tx
    .update(requestFinance)
    .set({ acceptanceConfirmedAttachmentId: current.file.id, acceptanceConfirmedById: actor.id, acceptanceConfirmedAt: new Date() })
    .where(eq(requestFinance.requestId, requestId));
  await recordAudit(tx, actor, {
    action: "ACCEPTANCE_CONFIRMED",
    targetType: "request",
    targetId: requestId,
    summary: `${locked.code ?? locked.title}: xác nhận "${current.file.fileName}" là biên bản nghiệm thu đã ký`,
    changes: { attachmentId: current.file.id },
  });
}

export async function validateLinked(tx: Tx, request: { id: string; requesterId: string; kind: string }) {
  const [row] = await tx.select({ sourceId: requests.sourceRequestId }).from(requests).where(eq(requests.id, request.id));
  if (!row?.sourceId) return;
  const source = await loadSource(tx, row.sourceId, true);
  const requester = await loadActor(tx, request.requesterId);
  const wanted: LinkTarget | null = request.kind === "PAYMENT" || request.kind === "ADVANCE" ? request.kind : null;
  if (!wanted) unprocessable("Loại đơn này không lập từ đơn gốc được");
  const problem = linkSourceProblem({
    status: source.status,
    sourceRequesterId: source.requesterId,
    actorId: requester.id,
    actorRoles: requester.roles,
    target: source.target,
    wanted: wanted!,
  });
  if (problem) unprocessable(problem);
  const capProblem = linkCapProblem({
    cap: capOf(source),
    used: await usedOf(tx, source, request.id),
    requested: (await itemTotals(tx, request.id)).total,
    sourceCode: source.code ?? "",
  });
  if (capProblem) throw new ActionError("CONFLICT", capProblem);
  if (source.kind === "PURCHASE" && !(await acceptanceOf(tx, request.id)).done) {
    unprocessable(
      `Đề nghị thanh toán cho đơn mua sắm ${source.code} cần biên bản nghiệm thu: tải lên biên bản đã ký và đánh dấu là biên bản nghiệm thu, hoặc lập biên bản nghiệm thu để người nhận hàng và trưởng bộ phận ký số`,
    );
  }
}

async function ownEditablePayment(tx: Tx, requestId: string, actorId: string) {
  const [row] = await tx
    .select({ id: requests.id, code: requests.code, title: requests.title, status: requests.status, sourceId: requests.sourceRequestId, requesterId: requests.requesterId })
    .from(requests)
    .where(and(eq(requests.id, requestId), eq(requests.requesterId, actorId)));
  if (!row || (row.status !== "DRAFT" && row.status !== "RETURNED")) throw new ActionError("NOT_FOUND", "Không tìm thấy đơn đang soạn của bạn");
  if (!row.sourceId) unprocessable("Đơn này không lập từ đơn mua sắm nên không cần biên bản nghiệm thu");
  const source = await loadSource(tx, row.sourceId!, false);
  if (source.kind !== "PURCHASE") unprocessable("Đơn gốc không phải đơn mua sắm");
  return { request: row, source };
}

export async function markAcceptanceFile(tx: Tx, actor: Actor, input: { requestId: string; attachmentId: string | null }) {
  const { request } = await ownEditablePayment(tx, input.requestId, actor.id);
  await tx.update(attachments).set({ isAcceptanceRecord: false }).where(eq(attachments.requestId, request.id));
  await tx
    .update(requestFinance)
    .set({ acceptanceConfirmedAttachmentId: null, acceptanceConfirmedById: null, acceptanceConfirmedAt: null })
    .where(eq(requestFinance.requestId, request.id));
  if (!input.attachmentId) return;
  const [marked] = await tx
    .update(attachments)
    .set({ isAcceptanceRecord: true })
    .where(and(eq(attachments.id, input.attachmentId), eq(attachments.requestId, request.id), isNull(attachments.removedAt), isNull(attachments.commentId)))
    .returning({ fileName: attachments.fileName });
  if (!marked) throw new ActionError("NOT_FOUND", "Không tìm thấy tệp đính kèm của đơn");
  await recordAudit(tx, actor, {
    action: "ACCEPTANCE_RECORDED",
    targetType: "request",
    targetId: request.id,
    summary: `${request.code ?? request.title}: gắn "${marked.fileName}" làm biên bản nghiệm thu`,
  });
}

export async function startAcceptanceSigning(actor: Actor, requestId: string) {
  const prepared = await db.transaction(async (tx) => {
    const { request, source } = await ownEditablePayment(tx, requestId, actor.id);
    const current = await acceptanceOf(tx, request.id);
    if (current.envelope && (current.envelope.status === "IN_PROGRESS" || current.envelope.status === "COMPLETED")) {
      throw new ActionError("CONFLICT", "Biên bản nghiệm thu đã được trình ký");
    }
    const [requester] = await tx
      .select({ id: user.id, name: user.name, headId: departments.headId })
      .from(user)
      .leftJoin(departments, eq(departments.id, user.departmentId))
      .where(eq(user.id, actor.id));
    if (!requester.headId) unprocessable("Bộ phận của bạn chưa có trưởng bộ phận để ký biên bản nghiệm thu");
    const [head] = await tx.select({ id: user.id, name: user.name }).from(user).where(eq(user.id, requester.headId!));
    const items = await tx.select().from(requestItems).where(eq(requestItems.requestId, request.id)).orderBy(asc(requestItems.sortOrder));
    if (items.length === 0) unprocessable("Đơn chưa có hạng mục để nghiệm thu");
    const [payee] = await tx.select({ formData: requests.formData }).from(requests).where(eq(requests.id, request.id));
    const org = await getOrganization(tx);
    const receivers =
      head.id === requester.id
        ? [{ id: requester.id, name: requester.name, title: "Trưởng bộ phận, người nhận hàng" }]
        : [
            { id: requester.id, name: requester.name, title: "người nhận hàng" },
            { id: head.id, name: head.name, title: "trưởng bộ phận" },
          ];
    const bytes = await renderAcceptanceRecord({
      org,
      placeDate: formatPlaceDate(org.place, new Date()),
      sourceLine: `đơn mua sắm ${source.code} "${source.title}" đã được phê duyệt`,
      paymentLine: `đề nghị thanh toán "${request.title}"`,
      supplier: typeof payee.formData.payee === "string" && payee.formData.payee.trim() ? payee.formData.payee : "........................................",
      receivers,
      items: items.map((item) => ({ name: item.name, unit: item.unit, quantity: item.quantity, unitPrice: item.unitPrice, amount: item.totalAmount })),
      total: sumVnd(items.map((item) => BigInt(item.totalAmount))).toString(),
    });
    return { request, receivers, bytes };
  });
  const envelope = await createEnvelope(actor, {
    title: `Biên bản nghiệm thu - ${prepared.request.title}`.slice(0, 200),
    note: "Ký xác nhận nghiệm thu hàng hóa, dịch vụ làm căn cứ đề nghị thanh toán",
    file: new File([prepared.bytes as Uint8Array<ArrayBuffer>], "bien-ban-nghiem-thu.pdf", { type: "application/pdf" }),
    signers: prepared.receivers.map((r, i) => ({ userId: r.id, stepOrder: i + 1, mode: "DIRECT" as const, title: r.title.charAt(0).toUpperCase() + r.title.slice(1) })),
  });
  await db.transaction(async (tx) => {
    await ensureRequestFinance(tx, prepared.request.id);
    await tx.update(requestFinance).set({ acceptanceEnvelopeId: envelope.id }).where(eq(requestFinance.requestId, prepared.request.id));
    await recordAudit(tx, actor, {
      action: "ACCEPTANCE_RECORDED",
      targetType: "request",
      targetId: prepared.request.id,
      summary: `${prepared.request.code ?? prepared.request.title}: lập biên bản nghiệm thu, trình ký số`,
      changes: { envelopeId: envelope.id },
    });
  });
  return envelope;
}
