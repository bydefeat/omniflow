import { URGENCY_META } from "@/modules/request-types/request-types.constant";
import { evaluateCondition, explainCondition } from "@/modules/request-types/request-types.service";
import type { StepAssignee, StepMode, Urgency } from "@/modules/request-types/request-types.validation";
import type { RouteStep, RouteUser, StepSnapshot } from "@/modules/requests/requests.schema";
import { APPROVER_ROLES } from "@/shared/constants/role.constant";
import { computeLine, computeTotals, formatVnd, isVatRate } from "@/shared/libs/money.lib";
import { addWorkingHours, type HolidaySet } from "@/shared/libs/work-calendar.lib";

export type RouteFacts = {
  totalAmount: bigint;
  departmentCode: string | null;
  urgency: Urgency;
  form: Record<string, unknown>;
  overBudget: boolean;
};

export type ResolvedAssignee = StepAssignee & { users: RouteUser[] };

export type RouteStepInput = StepSnapshot & { resolved: ResolvedAssignee[] };

export type UserLimit = { maxAmount: bigint | null; source: string };

export type LadderEntry = {
  role: string;
  label: string;
  maxAmount: bigint | null;
  assignee: StepAssignee;
  users: RouteUser[];
};

export type RouteContext = {
  requester: { id: string; name: string; manager: RouteUser | null };
  formLabels: Record<string, string>;
  allowOverBudget: boolean;
  ceo: RouteUser[];
  limits: { enabled: boolean; byUser: Record<string, UserLimit>; ladder: LadderEntry[] };
};

export type Route = { steps: RouteStep[]; problems: string[] };

const NO_LIMIT: UserLimit = { maxAmount: 0n, source: "" };

function uniqueUsers(users: RouteUser[]) {
  const seen = new Set<string>();
  return users.filter((u) => !seen.has(u.id) && seen.add(u.id));
}

function missingAssigneeText(assignee: ResolvedAssignee, roleLabel: (role: string) => string) {
  switch (assignee.kind) {
    case "MANAGER":
      return "người làm đơn chưa được gán quản lý trực tiếp";
    case "DEPARTMENT_HEAD":
      return "phòng ban của người làm đơn chưa có trưởng phòng";
    case "ROLE":
      return `chưa có ai đang hoạt động giữ vai trò ${roleLabel(assignee.role ?? "")}`;
    case "USER":
      return "người duyệt được chỉ định không còn hoạt động";
  }
}

function capitalize(text: string) {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export function userLimitOf(limits: RouteContext["limits"], userId: string): UserLimit {
  return limits.byUser[userId] ?? NO_LIMIT;
}

export function limitCovers(limit: bigint | null, amount: bigint) {
  return limit === null || limit >= amount;
}

function maxLimit(a: bigint | null, b: bigint | null) {
  if (a === null || b === null) return null;
  return a > b ? a : b;
}

function minLimit(a: bigint | null, b: bigint | null) {
  if (a === null) return b;
  if (b === null) return a;
  return a < b ? a : b;
}

function stepLimit(step: RouteStep, limits: RouteContext["limits"]): UserLimit {
  const entries = step.candidates.map((u) => userLimitOf(limits, u.id));
  if (entries.length === 0) return NO_LIMIT;
  const pick = step.mode === "ALL" ? maxLimit : minLimit;
  return entries.reduce((best, e) => {
    const value = pick(best.maxAmount, e.maxAmount);
    return value === e.maxAmount ? e : best;
  });
}

function limitText(limit: UserLimit) {
  return limit.maxAmount === null ? "không giới hạn" : formatVnd(limit.maxAmount);
}

export function buildRoute(
  steps: RouteStepInput[],
  facts: RouteFacts,
  context: RouteContext,
  roleLabel: (role: string) => string = (role) => role,
): Route {
  const problems: string[] = [];
  const route: RouteStep[] = [];
  let previous: RouteStep | null = null;

  for (const input of [...steps].sort((a, b) => a.stepOrder - b.stepOrder)) {
    const { resolved, ...config } = input;
    const base: RouteStep = { ...config, applies: true, reason: null, origin: "CONFIG", candidates: [] };

    if (config.condition && !evaluateCondition(config.condition, facts)) {
      const why = explainCondition(config.condition, facts, context.formLabels);
      route.push({ ...base, applies: false, reason: `Bỏ qua: ${why.text}` });
      continue;
    }
    const reasons: string[] = [];
    if (config.condition) reasons.push(`Áp dụng vì ${explainCondition(config.condition, facts, context.formLabels).text}`);

    const everyone = uniqueUsers(resolved.flatMap((a) => a.users));
    let candidates = everyone.filter((u) => u.id !== context.requester.id);
    let step: RouteStep = { ...base };

    if (everyone.length === 0) {
      const missing = resolved.map((a) => missingAssigneeText(a, roleLabel));
      problems.push(`Bước "${config.name}": ${[...new Set(missing)].join("; ")}. Vui lòng liên hệ quản trị viên.`);
    } else if (candidates.length === 0) {
      const manager = context.requester.manager?.id === context.requester.id ? null : context.requester.manager;
      const target = manager ?? context.ceo.find((u) => u.id !== context.requester.id) ?? null;
      if (!target) {
        problems.push(
          `Bước "${config.name}": người làm đơn là người duyệt duy nhất nhưng chưa có quản lý trực tiếp hay Tổng giám đốc để chuyển lên. Vui lòng liên hệ quản trị viên.`,
        );
      } else {
        candidates = [target];
        step = {
          ...step,
          mode: "ONE",
          quorum: null,
          assignees: [{ kind: "USER", role: null, userId: target.id, required: false }],
        };
        reasons.push(
          manager
            ? `Người làm đơn là người duyệt duy nhất của bước, chuyển lên quản lý trực tiếp ${target.name}`
            : `Người làm đơn là người duyệt duy nhất của bước và chưa có quản lý trực tiếp, chuyển lên Tổng giám đốc ${target.name}`,
        );
      }
    } else if (config.mode === "QUORUM" && candidates.length < (config.quorum ?? 1)) {
      problems.push(
        `Bước "${config.name}" cần ${config.quorum} phiếu đồng ý nhưng chỉ có ${candidates.length} người có thể duyệt. Vui lòng liên hệ quản trị viên.`,
      );
    }
    step = { ...step, candidates };

    if (
      previous &&
      candidates.length === 1 &&
      previous.candidates.length === 1 &&
      previous.candidates[0].id === candidates[0].id &&
      previous.mode !== "QUORUM"
    ) {
      route.push({ ...step, applies: false, reason: `Bỏ qua: ${candidates[0].name} đã duyệt ở bước trước` });
      continue;
    }

    step.reason = reasons.length ? reasons.join(". ") : null;
    route.push(step);
    previous = step;
  }

  let nextOrder = Math.max(0, ...route.map((s) => s.stepOrder)) + 1;
  const applying = () => route.filter((s) => s.applies);

  if (facts.overBudget) {
    if (!context.allowOverBudget) {
      problems.push("Đơn vượt ngân sách còn lại và loại đơn này không cho phép trình vượt ngân sách.");
    } else {
      const ceoIds = new Set(context.ceo.map((u) => u.id));
      const hasCeo = applying().some((s) => s.candidates.length > 0 && s.candidates.every((u) => ceoIds.has(u.id)));
      const ceo = context.ceo.filter((u) => u.id !== context.requester.id);
      if (!hasCeo) {
        if (ceo.length === 0) problems.push("Đơn vượt ngân sách cần Tổng giám đốc duyệt nhưng chưa có ai giữ vai trò này.");
        route.push({
          stepOrder: nextOrder++,
          name: "Tổng giám đốc duyệt vượt ngân sách",
          mode: "ANY",
          quorum: null,
          assignees: [{ kind: "ROLE", role: "ceo", userId: null, required: false }],
          condition: null,
          returnTarget: "REQUESTER",
          resumeFrom: "RETURNING_STEP",
          requiresSignature: false,
          signerTitle: "TỔNG GIÁM ĐỐC",
          slaHours: null,
          escalateAfterHours: null,
          applies: true,
          reason: "Thêm vì đơn vượt ngân sách",
          origin: "BUDGET",
          candidates: ceo,
        });
      }
    }
  }

  if (context.limits.enabled && facts.totalAmount > 0n && applying().length > 0) {
    const best = applying()
      .map((s) => stepLimit(s, context.limits))
      .reduce((x, y) => (maxLimit(x.maxAmount, y.maxAmount) === y.maxAmount ? y : x));
    const extra = escalateForLimit(best, facts.totalAmount, context.limits, context.requester.id, nextOrder);
    route.push(...extra.steps);
    nextOrder += extra.steps.length;
    if (!extra.covered) {
      problems.push(
        `Không có cấp phê duyệt nào đủ hạn mức cho số tiền ${formatVnd(facts.totalAmount)}. Vui lòng liên hệ quản trị viên.`,
      );
    }
  }

  if (route.length > 0 && applying().length === 0) {
    problems.push("Không có bước duyệt nào áp dụng cho đơn này. Vui lòng liên hệ quản trị viên.");
  }

  return { steps: route, problems: problems.map(capitalize) };
}

export function bestLimit(limits: RouteContext["limits"], userIds: string[]): UserLimit {
  return userIds
    .map((id) => userLimitOf(limits, id))
    .reduce((x, y) => (maxLimit(x.maxAmount, y.maxAmount) === y.maxAmount ? y : x), NO_LIMIT);
}

export function escalateForLimit(
  current: UserLimit,
  amount: bigint,
  limits: RouteContext["limits"],
  requesterId: string,
  firstOrder: number,
): { steps: RouteStep[]; covered: boolean } {
  if (limitCovers(current.maxAmount, amount)) return { steps: [], covered: true };
  const ladder = limits.ladder
    .filter((e) => e.maxAmount === null || (current.maxAmount !== null && e.maxAmount > current.maxAmount))
    .sort((a, b) => (a.maxAmount === null ? 1 : b.maxAmount === null ? -1 : a.maxAmount < b.maxAmount ? -1 : 1));
  const steps: RouteStep[] = [];
  let best = current;
  for (const entry of ladder) {
    const users = entry.users.filter((u) => u.id !== requesterId);
    if (users.length === 0) continue;
    const step: RouteStep = {
      stepOrder: firstOrder + steps.length,
      name: `${entry.label} duyệt (vượt hạn mức)`,
      mode: users.length === 1 && entry.assignee.kind !== "ROLE" ? "ONE" : "ANY",
      quorum: null,
      assignees: [entry.assignee],
      condition: null,
      returnTarget: "REQUESTER",
      resumeFrom: "RETURNING_STEP",
      requiresSignature: false,
      signerTitle: entry.label.toUpperCase(),
      slaHours: null,
      escalateAfterHours: null,
      applies: true,
      reason: `Thêm vì tổng tiền ${formatVnd(amount)} vượt hạn mức của ${best.source || "người duyệt"} (${limitText(best)})`,
      origin: "LIMIT",
      candidates: users,
    };
    steps.push(step);
    best = stepLimit(step, limits);
    if (limitCovers(best.maxAmount, amount)) return { steps, covered: true };
  }
  return { steps, covered: false };
}

export type Vote = { result: string; required: boolean };
export type StepOutcome = "PENDING" | "APPROVED" | "REJECTED" | "RETURNED";

export function evaluateStep(mode: StepMode, quorum: number | null, votes: Vote[]): StepOutcome {
  const active = votes.filter((v) => v.result !== "CANCELLED" && v.result !== "ESCALATED");
  if (active.some((v) => v.result === "RETURNED")) return "RETURNED";
  const approved = active.filter((v) => v.result === "APPROVED").length;
  const rejected = active.filter((v) => v.result === "REJECTED").length;
  const waiting = active.filter((v) => v.result === "WAITING").length;
  switch (mode) {
    case "ONE":
    case "ANY":
      if (approved > 0) return "APPROVED";
      return rejected > 0 ? "REJECTED" : "PENDING";
    case "ALL":
      if (rejected > 0) return "REJECTED";
      return waiting === 0 && approved > 0 ? "APPROVED" : "PENDING";
    case "QUORUM": {
      const need = quorum ?? 1;
      const required = active.filter((v) => v.required);
      if (required.some((v) => v.result === "REJECTED")) return "REJECTED";
      if (approved >= need && required.every((v) => v.result === "APPROVED")) return "APPROVED";
      return approved + waiting < need ? "REJECTED" : "PENDING";
    }
  }
}

export type ActDecision =
  | { allowed: true; onBehalfOfId: string | null }
  | { allowed: false; reason: "NOT_WAITING" | "OWN_REQUEST" | "NOT_ASSIGNED" };

export function decideAct(
  assignment: { result: string; approverId: string | null; requesterId: string },
  actorId: string,
  delegatorIds: string[],
): ActDecision {
  if (assignment.result !== "WAITING") return { allowed: false, reason: "NOT_WAITING" };
  if (assignment.requesterId === actorId) return { allowed: false, reason: "OWN_REQUEST" };
  if (assignment.approverId === actorId) return { allowed: true, onBehalfOfId: null };
  if (
    assignment.approverId &&
    assignment.approverId !== assignment.requesterId &&
    delegatorIds.includes(assignment.approverId)
  ) {
    return { allowed: true, onBehalfOfId: assignment.approverId };
  }
  return { allowed: false, reason: "NOT_ASSIGNED" };
}

export function computeDueAt(from: Date, slaHours: number, holidays: HolidaySet = new Set()) {
  return addWorkingHours(from, slaHours, holidays);
}

export function hasApproverRole(roles: string[]) {
  return roles.some((role) => APPROVER_ROLES.includes(role));
}

export function amountFromNumeric(value: string | null | undefined): bigint {
  if (value === null || value === undefined || value === "") return 0n;
  const match = /^(-?)(\d+)(?:\.(\d+))?$/.exec(value.trim());
  if (!match) throw new RangeError("Số tiền không hợp lệ");
  let whole = BigInt(match[2]);
  if ((match[3] ?? "").padEnd(1, "0")[0] >= "5") whole += 1n;
  return match[1] ? -whole : whole;
}

export function draftItemsTotal(
  items: { quantity: string | number; unitPrice: string | number; vatRate?: string | null }[],
): bigint {
  const lines = items.map((item) =>
    computeLine({ quantity: item.quantity, unitPrice: String(item.unitPrice), vatRate: isVatRate(item.vatRate) ? item.vatRate : "KCT" }),
  );
  return computeTotals(lines).totalAmount;
}

export function compareUrgency(a: Urgency, b: Urgency) {
  return URGENCY_META[a].rank - URGENCY_META[b].rank;
}

function sortKeys(value: unknown): unknown {
  if (typeof value === "bigint") return value.toString();
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) return value.map(sortKeys);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.keys(value as Record<string, unknown>)
        .sort()
        .filter((k) => (value as Record<string, unknown>)[k] !== undefined)
        .map((k) => [k, sortKeys((value as Record<string, unknown>)[k])]),
    );
  }
  return value;
}

export function canonicalJson(value: unknown) {
  return JSON.stringify(sortKeys(value));
}

export type CarryDecision = { stepOrder: number; carry: boolean };

export function planResume(
  route: RouteStep[],
  previouslyApproved: Set<number>,
  resumeAt: number | null,
): CarryDecision[] {
  const applying = route.filter((s) => s.applies);
  const firstGap = applying.find((s) => !previouslyApproved.has(s.stepOrder))?.stepOrder ?? Infinity;
  const limit = resumeAt === null ? -Infinity : Math.min(resumeAt, firstGap);
  return applying.map((s) => ({ stepOrder: s.stepOrder, carry: s.stepOrder < limit && previouslyApproved.has(s.stepOrder) }));
}
