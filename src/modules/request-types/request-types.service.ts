import { formatVnd, parseVnd } from "@/shared/libs/money.lib";

import { CONDITION_OP_LABELS, URGENCY_META } from "./request-types.constant";
import type { Condition, ConditionLeaf, ConditionOp, Urgency } from "./request-types.validation";

export type ConditionFacts = {
  totalAmount: bigint;
  departmentCode: string | null;
  urgency: Urgency;
  form: Record<string, unknown>;
};

export type ConditionExplanation = { ok: boolean; text: string };

const NEGATED: Record<ConditionOp, string> = {
  "=": "≠",
  "!=": "=",
  ">": "≤",
  ">=": "<",
  "<": "≥",
  "<=": ">",
  in: "không thuộc",
};

const INTEGER = /^-?\d+$/;
const NUMERIC = /^-?\d+(\.\d+)?$/;

function compare(a: unknown, b: string): number | null {
  if (a === null || a === undefined || a === "") return null;
  const left = Array.isArray(a) ? String(a[0] ?? "") : String(a);
  if (INTEGER.test(left) && INTEGER.test(b)) {
    const x = BigInt(left);
    const y = BigInt(b);
    return x === y ? 0 : x < y ? -1 : 1;
  }
  if (NUMERIC.test(left) && NUMERIC.test(b)) return Math.sign(Number(left) - Number(b));
  return left === b ? 0 : left < b ? -1 : 1;
}

function applyOp(op: ConditionOp, order: number | null, member: boolean) {
  if (op === "in") return member;
  if (order === null) return op === "!=";
  switch (op) {
    case "=":
      return order === 0;
    case "!=":
      return order !== 0;
    case ">":
      return order > 0;
    case ">=":
      return order >= 0;
    case "<":
      return order < 0;
    case "<=":
      return order <= 0;
  }
}

function actualValue(field: string, facts: ConditionFacts): unknown {
  if (field === "totalAmount") return facts.totalAmount;
  if (field === "departmentCode") return facts.departmentCode;
  if (field === "urgency") return facts.urgency;
  return facts.form[field.slice("form.".length)];
}

function leafHolds(leaf: ConditionLeaf, facts: ConditionFacts) {
  const actual = actualValue(leaf.field, facts);
  const values = Array.isArray(leaf.value) ? leaf.value : [leaf.value];
  if (leaf.field === "totalAmount") {
    const target = parseVnd(values[0]);
    const amount = facts.totalAmount;
    return applyOp(leaf.op, amount === target ? 0 : amount < target ? -1 : 1, false);
  }
  if (leaf.field === "urgency") {
    const rank = URGENCY_META[facts.urgency].rank;
    const target = URGENCY_META[values[0] as Urgency]?.rank ?? 0;
    return applyOp(leaf.op, Math.sign(rank - target), values.includes(facts.urgency));
  }
  const member = actual !== null && actual !== undefined && values.includes(String(actual));
  return applyOp(leaf.op, compare(actual, values[0]), member);
}

export function evaluateCondition(condition: Condition | null, facts: ConditionFacts): boolean {
  if (!condition) return true;
  if ("all" in condition) return condition.all.every((c) => evaluateCondition(c, facts));
  if ("any" in condition) return condition.any.some((c) => evaluateCondition(c, facts));
  return leafHolds(condition, facts);
}

export function fieldLabel(field: string, formLabels: Record<string, string>) {
  if (field === "totalAmount") return "tổng tiền";
  if (field === "departmentCode") return "phòng ban";
  if (field === "urgency") return "độ khẩn";
  const key = field.slice("form.".length);
  return `"${formLabels[key] ?? key}"`;
}

function displayValue(field: string, value: unknown): string {
  if (value === null || value === undefined || value === "") return "(trống)";
  if (Array.isArray(value)) return value.map((v) => displayValue(field, v)).join(", ");
  if (field === "totalAmount") return formatVnd(typeof value === "bigint" ? value : parseVnd(String(value)));
  if (field === "urgency") return URGENCY_META[value as Urgency]?.label ?? String(value);
  return String(value);
}

function explainLeaf(leaf: ConditionLeaf, facts: ConditionFacts, labels: Record<string, string>): ConditionExplanation {
  const ok = leafHolds(leaf, facts);
  const op = ok ? CONDITION_OP_LABELS[leaf.op] : NEGATED[leaf.op];
  const actual = displayValue(leaf.field, actualValue(leaf.field, facts));
  return { ok, text: `${fieldLabel(leaf.field, labels)} ${actual} ${op} ${displayValue(leaf.field, leaf.value)}` };
}

export function explainCondition(
  condition: Condition,
  facts: ConditionFacts,
  labels: Record<string, string> = {},
): ConditionExplanation {
  if ("all" in condition || "any" in condition) {
    const isAll = "all" in condition;
    const parts = (isAll ? condition.all : condition.any).map((c) => explainCondition(c, facts, labels));
    const ok = isAll ? parts.every((p) => p.ok) : parts.some((p) => p.ok);
    const relevant = ok === isAll ? parts : [parts.find((p) => p.ok === ok)!];
    return { ok, text: relevant.map((p) => p.text).join(" và ") };
  }
  return explainLeaf(condition, facts, labels);
}

export function describeCondition(condition: Condition, labels: Record<string, string> = {}): string {
  if ("all" in condition) return condition.all.map((c) => wrap(c, labels)).join(" và ");
  if ("any" in condition) return condition.any.map((c) => wrap(c, labels)).join(" hoặc ");
  const label = fieldLabel(condition.field, labels);
  return `${label.charAt(0).toUpperCase()}${label.slice(1)} ${CONDITION_OP_LABELS[condition.op]} ${displayValue(condition.field, condition.value)}`;
}

function wrap(condition: Condition, labels: Record<string, string>) {
  const text = describeCondition(condition, labels);
  return "field" in condition ? text : `(${text})`;
}
