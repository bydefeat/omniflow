import { createHash } from "node:crypto";

import { and, asc, eq, inArray, isNull, sql } from "drizzle-orm";

import { departments } from "@/modules/departments/departments.schema";
import { approvalStepAssignees, approvalSteps } from "@/modules/request-types/request-types.schema";
import type { FormField, StepAssignee, Urgency } from "@/modules/request-types/request-types.validation";
import {
  attachments,
  requestItems,
  requestRevisions,
  requests,
  type RequestSnapshot,
  type RouteStep,
  type RouteUser,
  type StepSnapshot,
} from "@/modules/requests/requests.schema";
import { delegations } from "@/modules/delegations/delegations.schema";
import { loadHolidaySet } from "@/modules/leave/leave.query";
import { user } from "@/modules/users/users.schema";
import { ActionError } from "@/shared/libs/action.lib";
import type { db } from "@/shared/libs/db.lib";
import { parseRoles } from "@/shared/libs/role.lib";

import { onFinalApproved } from "./approvals.hooks";
import { notify, notifyProgress, type Outbox, roleLabel, type Tx, withDelegates } from "./approvals.notify";
import { approvalLimits, approvals, stepInstances } from "./approvals.schema";
import {
  amountFromNumeric,
  bestLimit,
  buildRoute,
  canonicalJson,
  computeDueAt,
  escalateForLimit,
  limitCovers,
  type Route,
  type RouteContext,
  type RouteFacts,
  type UserLimit,
} from "./approvals.service";

export type Executor = Tx | typeof db;

export type Requester = { id: string; name: string; managerId: string | null; departmentId: string };

export async function loadStepConfigs(ex: Executor, requestTypeId: string): Promise<StepSnapshot[]> {
  const steps = await ex
    .select()
    .from(approvalSteps)
    .where(eq(approvalSteps.requestTypeId, requestTypeId))
    .orderBy(asc(approvalSteps.stepOrder));
  if (steps.length === 0) return [];
  const assignees = await ex
    .select()
    .from(approvalStepAssignees)
    .where(inArray(approvalStepAssignees.stepId, steps.map((s) => s.id)))
    .orderBy(asc(approvalStepAssignees.sortOrder));
  return steps.map((s) => ({
    stepOrder: s.stepOrder,
    name: s.name,
    mode: s.mode,
    quorum: s.quorum,
    assignees: assignees
      .filter((a) => a.stepId === s.id)
      .map((a) => ({ kind: a.kind, role: a.role, userId: a.userId, required: a.required })),
    condition: s.condition,
    returnTarget: s.returnTarget,
    resumeFrom: s.resumeFrom,
    requiresSignature: s.requiresSignature,
    signerTitle: s.signerTitle,
    slaHours: s.slaHours,
    escalateAfterHours: s.escalateAfterHours,
  }));
}

export async function loadRequester(ex: Executor, userId: string): Promise<Requester> {
  const [row] = await ex
    .select({ id: user.id, name: user.name, managerId: user.managerId, departmentId: user.departmentId })
    .from(user)
    .where(eq(user.id, userId));
  if (!row) throw new ActionError("NOT_FOUND", "Không tìm thấy người làm đơn");
  return row;
}

async function eligible(ex: Executor, people: { id: string; name: string; banned: boolean | null }[]): Promise<RouteUser[]> {
  const banned = people.filter((p) => p.banned).map((p) => p.id);
  let covered = new Set<string>();
  if (banned.length > 0) {
    const delegate = user;
    const rows = await ex
      .select({ delegatorId: delegations.delegatorId })
      .from(delegations)
      .innerJoin(delegate, eq(delegate.id, delegations.delegateId))
      .where(
        and(
          inArray(delegations.delegatorId, banned),
          eq(delegations.status, "ACTIVE"),
          sql`${delegations.startsAt} <= now()`,
          sql`${delegations.endsAt} > now()`,
          sql`${delegate.banned} is not true`,
        ),
      );
    covered = new Set(rows.map((r) => r.delegatorId));
  }
  return people.filter((p) => !p.banned || covered.has(p.id)).map((p) => ({ id: p.id, name: p.name }));
}

const personColumns = { id: user.id, name: user.name, banned: user.banned };

export async function roleHolders(ex: Executor, role: string): Promise<RouteUser[]> {
  const rows = await ex
    .select(personColumns)
    .from(user)
    .where(sql`(',' || coalesce(${user.role}, '') || ',') like ${`%,${role},%`}`)
    .orderBy(asc(user.name));
  return eligible(ex, rows);
}

export async function resolveAssignee(ex: Executor, assignee: StepAssignee, requester: Requester): Promise<RouteUser[]> {
  switch (assignee.kind) {
    case "MANAGER": {
      if (!requester.managerId) return [];
      return eligible(ex, await ex.select(personColumns).from(user).where(eq(user.id, requester.managerId)));
    }
    case "DEPARTMENT_HEAD": {
      const rows = await ex
        .select(personColumns)
        .from(departments)
        .innerJoin(user, eq(user.id, departments.headId))
        .where(eq(departments.id, requester.departmentId));
      return eligible(ex, rows);
    }
    case "ROLE":
      return roleHolders(ex, assignee.role ?? "");
    case "USER":
      return eligible(ex, await ex.select(personColumns).from(user).where(eq(user.id, assignee.userId ?? "")));
  }
}

export async function loadLimits(ex: Executor, requester: Requester, userIds: string[]): Promise<RouteContext["limits"]> {
  const rows = await ex
    .select({ role: approvalLimits.role, userId: approvalLimits.userId, maxAmount: approvalLimits.maxAmount, userName: user.name })
    .from(approvalLimits)
    .leftJoin(user, eq(user.id, approvalLimits.userId));
  if (rows.length === 0) return { enabled: false, byUser: {}, ladder: [] };

  const toAmount = (value: string | null) => (value === null ? null : amountFromNumeric(value));
  const roleRows = rows.filter((r) => r.role !== null);
  const ladder: RouteContext["limits"]["ladder"] = [];
  for (const row of roleRows) {
    if (row.role === "approver" || row.role === "employee") continue;
    const assignee: StepAssignee =
      row.role === "department_head"
        ? { kind: "DEPARTMENT_HEAD", role: null, userId: null, required: false }
        : { kind: "ROLE", role: row.role, userId: null, required: false };
    ladder.push({
      role: row.role!,
      label: roleLabel(row.role!),
      maxAmount: toAmount(row.maxAmount),
      assignee,
      users: await resolveAssignee(ex, assignee, requester),
    });
  }

  const ids = [...new Set([...userIds, ...ladder.flatMap((e) => e.users.map((u) => u.id))])];
  const people = ids.length
    ? await ex
        .select({
          id: user.id,
          role: user.role,
          isHead: sql<boolean>`exists (select 1 from departments d where d.head_id = "user".id)`,
        })
        .from(user)
        .where(inArray(user.id, ids))
    : [];
  const byUser: Record<string, UserLimit> = {};
  for (const person of people) {
    const own = rows.find((r) => r.userId === person.id);
    if (own) {
      byUser[person.id] = { maxAmount: toAmount(own.maxAmount), source: own.userName ?? "" };
      continue;
    }
    const roles = new Set([...parseRoles(person.role), ...(person.isHead ? ["department_head"] : [])]);
    const matches = roleRows
      .filter((r) => roles.has(r.role!))
      .map((r) => ({ maxAmount: toAmount(r.maxAmount), source: roleLabel(r.role!) }));
    if (matches.length === 0) continue;
    byUser[person.id] = matches.reduce((best, m) =>
      best.maxAmount === null ? best : m.maxAmount === null || m.maxAmount > best.maxAmount ? m : best,
    );
  }
  return { enabled: true, byUser, ladder };
}

export async function loadFacts(
  ex: Executor,
  request: {
    totalAmount: string | null;
    departmentId: string | null;
    urgency: Urgency;
    formData: Record<string, unknown>;
  },
  overBudget: boolean,
): Promise<RouteFacts> {
  const [department] = request.departmentId
    ? await ex.select({ code: departments.code }).from(departments).where(eq(departments.id, request.departmentId))
    : [];
  return {
    totalAmount: amountFromNumeric(request.totalAmount),
    departmentCode: department?.code ?? null,
    urgency: request.urgency,
    form: request.formData,
    overBudget,
  };
}

export async function planRoute(
  ex: Executor,
  args: {
    requester: Requester;
    steps: StepSnapshot[];
    formSchema: FormField[];
    allowOverBudget: boolean;
    facts: RouteFacts;
  },
): Promise<Route> {
  const resolved = [];
  for (const step of args.steps) {
    const withUsers = [];
    for (const assignee of step.assignees) {
      withUsers.push({ ...assignee, users: await resolveAssignee(ex, assignee, args.requester) });
    }
    resolved.push({ ...step, resolved: withUsers });
  }
  const managerUsers = await resolveAssignee(ex, { kind: "MANAGER", role: null, userId: null, required: false }, args.requester);
  const ceo = await roleHolders(ex, "ceo");
  const ids = [...new Set([...resolved.flatMap((s) => s.resolved.flatMap((a) => a.users.map((u) => u.id))), ...managerUsers.map((u) => u.id), ...ceo.map((u) => u.id)])];
  const limits = await loadLimits(ex, args.requester, ids);
  return buildRoute(
    resolved,
    args.facts,
    {
      requester: { id: args.requester.id, name: args.requester.name, manager: managerUsers[0] ?? null },
      formLabels: Object.fromEntries(args.formSchema.map((f) => [f.key, f.label])),
      allowOverBudget: args.allowOverBudget,
      ceo,
      limits,
    },
    roleLabel,
  );
}

export async function loadRequestContent(ex: Executor, requestId: string) {
  const [[request], items, files] = await Promise.all([
    ex
      .select({
        code: requests.code,
        round: requests.round,
        title: requests.title,
        reason: requests.reason,
        urgency: requests.urgency,
        formData: requests.formData,
        totalAmount: requests.totalAmount,
      })
      .from(requests)
      .where(eq(requests.id, requestId)),
    ex.select().from(requestItems).where(eq(requestItems.requestId, requestId)).orderBy(asc(requestItems.sortOrder)),
    ex
      .select({ id: attachments.id, fileName: attachments.fileName, sizeBytes: attachments.sizeBytes, mimeType: attachments.mimeType })
      .from(attachments)
      .where(and(eq(attachments.requestId, requestId), isNull(attachments.removedAt), isNull(attachments.commentId)))
      .orderBy(asc(attachments.uploadedAt)),
  ]);
  const genericItems = items.map((item) => {
    const copy: Record<string, unknown> = { ...item };
    for (const key of ["id", "requestId", "createdAt", "updatedAt"]) delete copy[key];
    return copy;
  });
  return { ...request, items: genericItems, attachments: files };
}

export type RequestContent = Awaited<ReturnType<typeof loadRequestContent>>;

export function hashContent(content: RequestContent) {
  return createHash("sha256").update(canonicalJson(content)).digest("hex");
}

export async function saveRevision(
  tx: Tx,
  requestId: string,
  round: number,
  options: { returnReason?: string | null; signedById?: string | null } = {},
) {
  const content = await loadRequestContent(tx, requestId);
  const [row] = await tx
    .insert(requestRevisions)
    .values({
      requestId,
      revision: round,
      title: content.title,
      reason: content.reason,
      formData: content.formData,
      totalAmount: content.totalAmount,
      items: content.items,
      attachments: content.attachments.map(({ id, fileName, sizeBytes }) => ({ id, fileName, sizeBytes })),
      sha256: hashContent(content),
      returnReason: options.returnReason ?? null,
      signedById: options.signedById ?? null,
      signedAt: options.signedById ? new Date() : null,
    })
    .returning({ id: requestRevisions.id, sha256: requestRevisions.sha256 });
  return row;
}

export type InstanceRow = typeof stepInstances.$inferSelect;

export async function liveInstances(ex: Executor, requestId: string, round: number): Promise<InstanceRow[]> {
  const rows = await ex
    .select()
    .from(stepInstances)
    .where(and(eq(stepInstances.requestId, requestId), eq(stepInstances.round, round)))
    .orderBy(asc(stepInstances.stepOrder), asc(stepInstances.id));
  const latest = new Map<number, InstanceRow>();
  for (const row of rows) latest.set(row.stepOrder, row);
  return [...latest.values()].sort((a, b) => a.stepOrder - b.stepOrder);
}

export async function approversOf(ex: Executor, instance: InstanceRow) {
  const rows = await ex
    .select({ actedById: approvals.actedById, onBehalfOfId: approvals.onBehalfOfId })
    .from(approvals)
    .where(and(eq(approvals.stepInstanceId, instance.carriedFromId ?? instance.id), eq(approvals.result, "APPROVED")));
  return rows;
}

export type RequestCtx = {
  id: string;
  code: string;
  title: string;
  requesterId: string;
  round: number;
  snapshot: RequestSnapshot;
};

export async function createRound(tx: Tx, outbox: Outbox, request: RequestCtx, route: RouteStep[], carry: Map<number, string>) {
  const now = new Date();
  for (const step of route) {
    const carriedFromId = step.applies ? carry.get(step.stepOrder) : undefined;
    await tx.insert(stepInstances).values({
      requestId: request.id,
      round: request.round,
      stepOrder: step.stepOrder,
      name: step.name,
      status: !step.applies ? "SKIPPED" : carriedFromId ? "APPROVED" : "PENDING",
      reason: carriedFromId ? `Giữ kết quả đã duyệt ở vòng trước${step.reason ? `. ${step.reason}` : ""}` : step.reason,
      config: step,
      carriedFromId: carriedFromId ?? null,
      completedAt: !step.applies || carriedFromId ? now : null,
    });
  }
  return advance(tx, outbox, request, 0);
}

export async function advance(tx: Tx, outbox: Outbox, request: RequestCtx, afterOrder: number): Promise<"ACTIVE" | "APPROVED"> {
  let after = afterOrder;
  const requester = await loadRequester(tx, request.requesterId);
  for (;;) {
    const live = await liveInstances(tx, request.id, request.round);
    const next = live.find((i) => i.status === "PENDING" && i.stepOrder > after);
    if (!next) return finalize(tx, outbox, request);

    const users = new Map<string, RouteUser & { required: boolean }>();
    for (const assignee of next.config.assignees) {
      for (const person of await resolveAssignee(tx, assignee, requester)) {
        if (person.id === requester.id) continue;
        const existing = users.get(person.id);
        users.set(person.id, { ...person, required: assignee.required || Boolean(existing?.required) });
      }
    }
    if (users.size === 0) {
      throw new ActionError(
        "PRECONDITION_FAILED",
        `Bước "${next.name}" hiện không còn ai có thể duyệt (người duyệt bị khóa, chưa có quản lý hoặc chưa ai giữ vai trò). Vui lòng liên hệ quản trị viên.`,
      );
    }
    const people = [...users.values()];
    if (people.length === 1) {
      const previous = [...live].reverse().find((i) => i.stepOrder < next.stepOrder && i.status === "APPROVED");
      const approvedBy = previous ? await approversOf(tx, previous) : [];
      if (approvedBy.some((a) => a.actedById === people[0].id || a.onBehalfOfId === people[0].id)) {
        await tx
          .update(stepInstances)
          .set({ status: "SKIPPED", reason: `Bỏ qua: ${people[0].name} đã duyệt ở bước trước`, completedAt: new Date() })
          .where(eq(stepInstances.id, next.id));
        after = next.stepOrder;
        continue;
      }
    }

    const now = new Date();
    await tx.update(stepInstances).set({ status: "ACTIVE", activatedAt: now }).where(eq(stepInstances.id, next.id));
    const dueAt = computeDueAt(now, next.config.slaHours ?? request.snapshot.slaHours, await loadHolidaySet(tx));
    await tx.insert(approvals).values(
      people.map((person) => ({
        requestId: request.id,
        stepInstanceId: next.id,
        round: request.round,
        stepOrder: next.stepOrder,
        stepName: next.name,
        approverId: person.id,
        required: person.required,
        dueAt,
      })),
    );
    await notify(tx, outbox, await withDelegates(tx, people.map((p) => p.id), request.requesterId), {
      type: "APPROVAL_NEEDED",
      title: `${request.code} chờ bạn duyệt (${next.name}): ${request.title}`,
      href: `/workspace/approvals/${request.id}`,
    });
    await notifyProgress(tx, outbox, request, `${request.code} đang chờ duyệt ở bước ${next.name}`);
    return "ACTIVE";
  }
}

async function finalize(tx: Tx, outbox: Outbox, request: RequestCtx): Promise<"ACTIVE" | "APPROVED"> {
  const [current] = await tx.select({ totalAmount: requests.totalAmount }).from(requests).where(eq(requests.id, request.id));
  const amount = amountFromNumeric(current?.totalAmount ?? null);
  if (amount > 0n) {
    const live = await liveInstances(tx, request.id, request.round);
    const approvedBy: string[] = [];
    for (const instance of live.filter((i) => i.status === "APPROVED")) {
      for (const a of await approversOf(tx, instance)) {
        const authority = a.onBehalfOfId ?? a.actedById;
        if (authority) approvedBy.push(authority);
      }
    }
    const requester = await loadRequester(tx, request.requesterId);
    const limits = await loadLimits(tx, requester, approvedBy);
    if (limits.enabled) {
      const best = bestLimit(limits, approvedBy);
      if (!limitCovers(best.maxAmount, amount)) {
        const maxOrder = Math.max(0, ...live.map((i) => i.stepOrder));
        const extra = escalateForLimit(best, amount, limits, requester.id, maxOrder + 1);
        if (extra.steps.length === 0) {
          throw new ActionError(
            "PRECONDITION_FAILED",
            "Người duyệt không đủ hạn mức phê duyệt cho số tiền của đơn và không còn cấp cao hơn. Vui lòng liên hệ quản trị viên.",
          );
        }
        for (const step of extra.steps) {
          await tx.insert(stepInstances).values({
            requestId: request.id,
            round: request.round,
            stepOrder: step.stepOrder,
            name: step.name,
            status: "PENDING",
            reason: step.reason,
            config: step,
          });
        }
        const snapshot = { ...request.snapshot, route: [...request.snapshot.route, ...extra.steps] };
        await tx.update(requests).set({ snapshot }).where(eq(requests.id, request.id));
        return advance(tx, outbox, { ...request, snapshot }, maxOrder);
      }
    }
  }
  await tx.update(requests).set({ status: "APPROVED", completedAt: new Date() }).where(eq(requests.id, request.id));
  await onFinalApproved(tx, request.id);
  await notifyProgress(tx, outbox, request, `${request.code} đã được duyệt: ${request.title}`, "REQUEST_APPROVED");
  return "APPROVED";
}

export async function closeOpenWork(tx: Tx, requestId: string, round: number) {
  const now = new Date();
  const waiting = await tx
    .update(approvals)
    .set({ result: "CANCELLED", decidedAt: now })
    .where(and(eq(approvals.requestId, requestId), eq(approvals.result, "WAITING")))
    .returning({ approverId: approvals.approverId });
  await tx
    .update(stepInstances)
    .set({ status: "CANCELLED", completedAt: now })
    .where(
      and(
        eq(stepInstances.requestId, requestId),
        eq(stepInstances.round, round),
        inArray(stepInstances.status, ["PENDING", "ACTIVE"]),
      ),
    );
  return waiting.map((w) => w.approverId).filter((id): id is string => Boolean(id));
}
