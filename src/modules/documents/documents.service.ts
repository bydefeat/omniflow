import { createHash, randomInt } from "node:crypto";

import { and, asc, eq, gt, inArray, isNull, lte, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";

import { approvals, stepInstances } from "@/modules/approvals/approvals.schema";
import { leaveRecords } from "@/modules/leave/leave.schema";
import { signerProfiles, signingAuthorizations } from "@/modules/signatures/signatures.schema";
import { departments } from "@/modules/departments/departments.schema";
import { requestTypes } from "@/modules/request-types/request-types.schema";
import { attachments, requestItems, requests } from "@/modules/requests/requests.schema";
import { user } from "@/modules/users/users.schema";
import type { db } from "@/shared/libs/db.lib";
import { formatDate, formatDateTime } from "@/shared/libs/format.lib";
import { parseVnd, readVnd, sumVnd, type Vnd } from "@/shared/libs/money.lib";
import { formatPlaceDate } from "@/shared/libs/pdf.lib";
import { parseRoles } from "@/shared/libs/role.lib";

import {
  DOCUMENT_KIND_META,
  type DocumentKind,
  type IncomingStatus,
  ROLE_TITLES,
  SIGN_MODE_META,
} from "./documents.constant";
import {
  type DocumentContent,
  type DocumentItem,
  documentEvents,
  documentRegisters,
  documentVersions,
  organizationSettings,
  outgoingDocuments,
} from "./documents.schema";
import { type OrgInfo, type OutgoingRenderInput, renderOutgoing } from "./documents.template";

export type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
type SignMode = keyof typeof SIGN_MODE_META;

export const padNumber = (value: number) => String(value).padStart(2, "0");

export function unitAbbreviation(departmentCode: string) {
  return departmentCode.replace(/^PB[_-]/i, "").toUpperCase();
}

export function symbolSuffix(kind: DocumentKind, orgAbbreviation: string, unitAbbr: string) {
  const abbreviation = DOCUMENT_KIND_META[kind].abbreviation;
  return abbreviation ? `${abbreviation}-${orgAbbreviation}` : `${orgAbbreviation}-${unitAbbr}`;
}

export function formatSymbol(number: number, kind: DocumentKind, orgAbbreviation: string, unitAbbr: string) {
  if (!Number.isInteger(number) || number < 1) throw new RangeError("Số văn bản phải là số nguyên dương");
  return `${padNumber(number)}/${symbolSuffix(kind, orgAbbreviation, unitAbbr)}`;
}

export function numberLine(symbol: string | null, suffix: string) {
  return symbol ? `Số: ${symbol}` : `Số:        /${suffix}`;
}

export function signerLines(mode: SignMode, authorityTitle: string | null, signerTitle: string) {
  const prefix = SIGN_MODE_META[mode].prefix;
  if (!prefix || !authorityTitle) return [signerTitle.toUpperCase()];
  return [`${prefix} ${authorityTitle.toUpperCase()}`, signerTitle.toUpperCase()];
}

export function initialsOf(name: string) {
  return name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/gi, "D")
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => part[0].toUpperCase())
    .join("");
}

export function drafterMark(name: string, copies: number) {
  return `${initialsOf(name)}.${padNumber(copies)}`;
}

const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export function generateVerifyCode(year: number) {
  let suffix = "";
  for (let i = 0; i < 8; i++) suffix += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
  return `OF-${year}-${suffix}`;
}

export function vietnamToday(now = new Date()) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Ho_Chi_Minh" }).format(now);
}

export function vietnamYear(now = new Date()) {
  return Number(vietnamToday(now).slice(0, 4));
}

export type Situation = "ON_TIME" | "LATE" | "OVERDUE" | "IN_PROGRESS" | "NO_DEADLINE" | "CANCELLED";

export function incomingSituation(
  input: { status: IncomingStatus; deadline: string | null; completedAt: Date | null },
  today: string,
): Situation {
  if (input.status === "RECALLED") return "CANCELLED";
  if (input.status === "DONE") {
    if (!input.deadline || !input.completedAt) return "ON_TIME";
    return vietnamToday(input.completedAt) <= input.deadline ? "ON_TIME" : "LATE";
  }
  if (!input.deadline) return "NO_DEADLINE";
  return today > input.deadline ? "OVERDUE" : "IN_PROGRESS";
}

export function shiftDate(isoDate: string, days: number) {
  const date = new Date(`${isoDate}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function incomingReminderStage(deadline: string | null, today: string, soonDays: number): "OVERDUE" | "DUE_SOON" | null {
  if (!deadline) return null;
  if (today > deadline) return "OVERDUE";
  return deadline <= shiftDate(today, soonDays) ? "DUE_SOON" : null;
}

export function titleForRoles(role: string | null | undefined) {
  const roles = parseRoles(role);
  for (const key of ["ceo", "cfo", "chief_accountant", "approver", "clerk", "accountant", "hr"]) {
    if (roles.includes(key)) return ROLE_TITLES[key];
  }
  return "Nhân viên";
}

export function numericToVnd(value: string | number | bigint | null | undefined): Vnd {
  if (value == null) return 0n;
  if (typeof value !== "string") return parseVnd(value);
  const match = /^(-?\d+)(?:\.(\d+))?$/.exec(value.trim());
  if (!match) return parseVnd(value);
  const fraction = match[2] ?? "";
  const roundUp = fraction.length > 0 && Number(fraction[0]) >= 5;
  const whole = BigInt(match[1]);
  return roundUp ? whole + (whole < 0n ? -1n : 1n) : whole;
}

export const sha256Hex = (data: Uint8Array) => createHash("sha256").update(data).digest("hex");

export const DEFAULT_ORGANIZATION: OrgInfo = {
  parentName: null,
  name: "Công ty Cổ phần OmniFlow",
  abbreviation: "OMF",
  place: "Hà Nội",
  address: null,
  phone: null,
  email: null,
  website: null,
};

export async function getOrganization(executor: Pick<Tx, "select">): Promise<OrgInfo> {
  const [row] = await executor.select().from(organizationSettings).where(eq(organizationSettings.id, "default"));
  return row ?? DEFAULT_ORGANIZATION;
}

export function verifyUrl(code: string) {
  return `${(process.env.DEFEAT_BETTER_AUTH_PUBLIC_APPLICATION_BASE_URL ?? "").replace(/\/$/, "")}/verify/${code}`;
}

export async function ensureRegister(tx: Tx, year: number, direction: "OUT" | "IN") {
  const [existing] = await tx
    .select()
    .from(documentRegisters)
    .where(and(eq(documentRegisters.year, year), eq(documentRegisters.direction, direction)))
    .orderBy(asc(documentRegisters.createdAt))
    .limit(1);
  if (existing) return existing;
  const [created] = await tx
    .insert(documentRegisters)
    .values({
      year,
      direction,
      code: direction === "OUT" ? "VBDI" : "VBDEN",
      name: direction === "OUT" ? "Sổ văn bản đi" : "Sổ văn bản đến",
    })
    .onConflictDoNothing()
    .returning();
  if (created) return created;
  return ensureRegister(tx, year, direction);
}

export async function takeNextNumber(tx: Tx, registerId: string) {
  const [row] = await tx
    .update(documentRegisters)
    .set({ lastNumber: sql`${documentRegisters.lastNumber} + 1` })
    .where(eq(documentRegisters.id, registerId))
    .returning({ number: documentRegisters.lastNumber, year: documentRegisters.year, direction: documentRegisters.direction });
  if (!row) throw new Error("Không tìm thấy sổ văn bản");
  return row;
}

export async function recordEvent(
  tx: Tx,
  input: { outgoingId?: string; incomingId?: string; actorId: string; action: string; comment?: string | null; version?: number },
) {
  await tx.insert(documentEvents).values({
    outgoingId: input.outgoingId ?? null,
    incomingId: input.incomingId ?? null,
    actorId: input.actorId,
    action: input.action,
    comment: input.comment ?? null,
    version: input.version ?? null,
  });
}

export async function storeVersion(
  tx: Tx,
  input: {
    documentId: string;
    bytes: Uint8Array;
    label: string;
    actorId: string;
    slots: { name: string; page: number; rect: [number, number, number, number] }[];
    signed?: boolean;
    certificateId?: string | null;
    snapshot?: Record<string, unknown> | null;
    source?: { fileName: string; storageKey: string; mimeType: string; sha256: string } | null;
  },
) {
  const [doc] = await tx
    .update(outgoingDocuments)
    .set({ currentVersion: sql`${outgoingDocuments.currentVersion} + 1` })
    .where(eq(outgoingDocuments.id, input.documentId))
    .returning({ version: outgoingDocuments.currentVersion });
  const { saveFile } = await import("@/shared/libs/storage.lib");
  const storageKey = await saveFile(input.bytes);
  const sha256 = sha256Hex(input.bytes);
  await tx.insert(documentVersions).values({
    documentId: input.documentId,
    version: doc.version,
    label: input.label,
    storageKey,
    sha256,
    sizeBytes: input.bytes.length,
    signed: input.signed ?? false,
    certificateId: input.certificateId ?? null,
    slots: input.slots,
    snapshot: input.snapshot ?? null,
    sourceFileName: input.source?.fileName ?? null,
    sourceStorageKey: input.source?.storageKey ?? null,
    sourceMimeType: input.source?.mimeType ?? null,
    sourceSha256: input.source?.sha256 ?? null,
    createdById: input.actorId,
  });
  return { version: doc.version, sha256, storageKey };
}

const drafter = alias(user, "drafter");
const signer = alias(user, "signer");

export async function buildRenderInput(tx: Tx, documentId: string, options: { draft: boolean }): Promise<OutgoingRenderInput> {
  const [row] = await tx
    .select({
      doc: outgoingDocuments,
      departmentCode: departments.code,
      departmentName: departments.name,
      drafterName: drafter.name,
      signerName: signer.name,
    })
    .from(outgoingDocuments)
    .innerJoin(departments, eq(departments.id, outgoingDocuments.departmentId))
    .innerJoin(drafter, eq(drafter.id, outgoingDocuments.drafterId))
    .innerJoin(signer, eq(signer.id, outgoingDocuments.signerId))
    .where(eq(outgoingDocuments.id, documentId));
  if (!row) throw new Error("Không tìm thấy văn bản");
  const org = await getOrganization(tx);
  const { doc } = row;
  const unit = unitAbbreviation(row.departmentCode);
  return {
    kind: doc.kind,
    org,
    subject: doc.subject,
    urgency: doc.urgency,
    recipients: doc.recipients,
    content: doc.content,
    receivers: doc.receivers,
    archiveLine: `Lưu: VT, ${unit}`,
    drafterMark: drafterMark(row.drafterName, doc.copies),
    signerLines: signerLines(doc.signMode, doc.authorityTitle, doc.signerTitle),
    signerName: row.signerName,
    numberText: numberLine(doc.symbol, symbolSuffix(doc.kind, org.abbreviation, unit)),
    placeDate: formatPlaceDate(org.place, doc.issuedAt),
    verify: { code: doc.verifyCode, url: verifyUrl(doc.verifyCode) },
    draft: options.draft,
  };
}

export function snapshotOf(doc: typeof outgoingDocuments.$inferSelect) {
  return {
    kind: doc.kind,
    subject: doc.subject,
    urgency: doc.urgency,
    recipients: doc.recipients,
    content: doc.content,
    receivers: doc.receivers,
    copies: doc.copies,
    signerId: doc.signerId,
    signMode: doc.signMode,
    authorityTitle: doc.authorityTitle,
    signerTitle: doc.signerTitle,
  };
}

export async function renderVersion(tx: Tx, documentId: string, input: { label: string; actorId: string; draft: boolean }) {
  const render = await buildRenderInput(tx, documentId, { draft: input.draft });
  const { bytes, slots } = await renderOutgoing(render);
  const [doc] = await tx.select().from(outgoingDocuments).where(eq(outgoingDocuments.id, documentId));
  return storeVersion(tx, {
    documentId,
    bytes,
    label: input.label,
    actorId: input.actorId,
    slots,
    snapshot: snapshotOf(doc),
  });
}

type ApprovalRow = {
  stepOrder: number;
  stepName: string;
  actedById: string | null;
  actedByName: string | null;
  actedByRole: string | null;
  onBehalfOfId?: string | null;
  onBehalfOfName: string | null;
  onBehalfOfRole: string | null;
  decidedAt: Date | null;
  comment: string | null;
};

export function latestApprovals(rows: ApprovalRow[]) {
  const byStep = new Map<number, ApprovalRow>();
  for (const row of rows) {
    const current = byStep.get(row.stepOrder);
    if (!current || (row.decidedAt && current.decidedAt && row.decidedAt > current.decidedAt)) byStep.set(row.stepOrder, row);
  }
  return [...byStep.values()].sort((a, b) => a.stepOrder - b.stepOrder);
}

export function inferKindForRequest(input: { formData: Record<string, unknown>; hasItems: boolean; hasAmount: boolean }): DocumentKind {
  if ("leaveDates" in input.formData || "leaveKind" in input.formData) return "GIAY_NGHI_PHEP";
  if (input.hasItems || input.hasAmount) return "GIAY_DE_NGHI_THANH_TOAN";
  return "TO_TRINH";
}

function formValue(value: unknown): string {
  if (value == null || value === "") return "—";
  if (Array.isArray(value)) return value.map(formValue).join(" – ");
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}/.test(value)) return formatDate(value.slice(0, 10));
  return String(value);
}

export type CreateFromRequestOptions = {
  kind?: DocumentKind;
  actorId?: string;
  pdf?: { bytes: Uint8Array; slots: { name: string; page: number; rect: [number, number, number, number] }[] };
};

const actedBy = alias(user, "acted_by");
const onBehalfOf = alias(user, "on_behalf_of");
const requester = alias(user, "requester");

export async function createDocumentFromRequest(tx: Tx, requestId: string, options: CreateFromRequestOptions = {}) {
  const [existing] = await tx
    .select({ id: outgoingDocuments.id })
    .from(outgoingDocuments)
    .where(eq(outgoingDocuments.requestId, requestId));
  if (existing) return existing;

  const [row] = await tx
    .select({
      request: requests,
      typeName: requestTypes.name,
      requesterName: requester.name,
      requesterRole: requester.role,
      requesterDepartmentId: requester.departmentId,
      departmentName: departments.name,
    })
    .from(requests)
    .innerJoin(requestTypes, eq(requestTypes.id, requests.requestTypeId))
    .innerJoin(requester, eq(requester.id, requests.requesterId))
    .innerJoin(departments, eq(departments.id, requester.departmentId))
    .where(eq(requests.id, requestId));
  if (!row) throw new Error("Không tìm thấy đơn");
  const { request } = row;

  const instances = await tx
    .select({ id: stepInstances.id, stepOrder: stepInstances.stepOrder, status: stepInstances.status, carriedFromId: stepInstances.carriedFromId })
    .from(stepInstances)
    .where(and(eq(stepInstances.requestId, requestId), eq(stepInstances.round, request.round)))
    .orderBy(asc(stepInstances.stepOrder), asc(stepInstances.id));
  const liveByStep = new Map<number, (typeof instances)[number]>();
  for (const instance of instances) liveByStep.set(instance.stepOrder, instance);
  const effectiveIds = [...liveByStep.values()].filter((i) => i.status === "APPROVED").map((i) => i.carriedFromId ?? i.id);

  const [itemRows, approvalRows, fileRows, org] = await Promise.all([
    tx.select().from(requestItems).where(eq(requestItems.requestId, requestId)).orderBy(asc(requestItems.sortOrder)),
    tx
      .select({
        stepOrder: approvals.stepOrder,
        stepName: approvals.stepName,
        actedById: approvals.actedById,
        actedByName: actedBy.name,
        actedByRole: actedBy.role,
        onBehalfOfId: approvals.onBehalfOfId,
        onBehalfOfName: onBehalfOf.name,
        onBehalfOfRole: onBehalfOf.role,
        decidedAt: approvals.decidedAt,
        comment: approvals.comment,
      })
      .from(approvals)
      .leftJoin(actedBy, eq(actedBy.id, approvals.actedById))
      .leftJoin(onBehalfOf, eq(onBehalfOf.id, approvals.onBehalfOfId))
      .where(
        and(
          eq(approvals.requestId, requestId),
          eq(approvals.result, "APPROVED"),
          effectiveIds.length > 0 ? inArray(approvals.stepInstanceId, effectiveIds) : undefined,
        ),
      ),
    tx
      .select({ fileName: attachments.fileName })
      .from(attachments)
      .where(and(eq(attachments.requestId, requestId), isNull(attachments.removedAt))),
    getOrganization(tx),
  ]);

  const steps = latestApprovals(approvalRows);
  const finalStep = steps[steps.length - 1];
  if (!finalStep?.actedById) throw new Error("Đơn chưa được duyệt bước cuối");
  const kind =
    options.kind ??
    inferKindForRequest({ formData: request.formData, hasItems: itemRows.length > 0, hasAmount: request.totalAmount != null });

  const items: DocumentItem[] = itemRows.map((item) => ({
    name: item.name,
    unit: item.unit,
    quantity: item.approvedQuantity ?? item.quantity,
    unitPrice: numericToVnd(item.approvedUnitPrice ?? item.unitPrice).toString(),
    amount: numericToVnd(item.approvedAmount ?? item.amount).toString(),
    vatRate: item.vatRate,
    vatAmount: numericToVnd(item.approvedTaxAmount ?? item.taxAmount).toString(),
  }));
  const subtotal = items.length > 0 ? sumVnd(items.map((i) => BigInt(i.amount))) : numericToVnd(request.approvedAmount ?? request.totalAmount);
  const vatTotal = sumVnd(items.map((i) => (i.vatAmount ? BigInt(i.vatAmount) : 0n)));
  const total = subtotal + vatTotal;

  const principalId = finalStep.onBehalfOfId ?? null;
  let signMode: SignMode = "DIRECT";
  if (principalId) {
    const now = new Date();
    const [authorization] = await tx
      .select({ id: signingAuthorizations.id })
      .from(signingAuthorizations)
      .where(
        and(
          eq(signingAuthorizations.granteeId, finalStep.actedById),
          eq(signingAuthorizations.grantorId, principalId),
          eq(signingAuthorizations.scope, "SIGN_ON_BEHALF"),
          eq(signingAuthorizations.status, "ACTIVE"),
          lte(signingAuthorizations.validFrom, now),
          gt(signingAuthorizations.validTo, now),
        ),
      )
      .limit(1);
    if (authorization) signMode = "TUQ";
    else {
      const [profile] = await tx.select({ isDeputy: signerProfiles.isDeputy }).from(signerProfiles).where(eq(signerProfiles.userId, finalStep.actedById));
      if (profile?.isDeputy) signMode = "KT";
    }
  }
  const authorityTitle = signMode === "DIRECT" ? null : titleForRoles(finalStep.onBehalfOfRole);
  const signerTitle = titleForRoles(finalStep.actedByRole);
  const amountText = `${total.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".")} đồng`;
  const history = steps.map(
    (s) =>
      `${s.stepName}: ${s.actedByName ?? "—"}${s.onBehalfOfName ? ` (duyệt thay ${s.onBehalfOfName})` : ""} đồng ý ngày ${formatDateTime(s.decidedAt)}${s.comment ? `, ý kiến: ${s.comment}` : ""}`,
  );
  const labels = new Map((request.snapshot?.formSchema ?? []).map((field) => [field.key, field.label]));
  const formInfo = Object.entries(request.formData).map(([key, value]) => [labels.get(key) ?? key, formValue(value)] as [string, string]);
  const formLines = formInfo.map(([label, value]) => `${label}: ${value}`);

  let content: DocumentContent;
  let subject: string;
  let recipients: string[] = [];
  if (kind === "GIAY_NGHI_PHEP") {
    const dates = request.formData.leaveDates;
    const [from, to] = Array.isArray(dates) ? dates : [dates, dates];
    const handoverId = request.formData.handover;
    const [[record], [handover]] = await Promise.all([
      tx.select({ days: leaveRecords.days }).from(leaveRecords).where(eq(leaveRecords.requestId, requestId)),
      typeof handoverId === "string" && handoverId
        ? tx.select({ name: user.name }).from(user).where(eq(user.id, handoverId))
        : [],
    ]);
    subject = `Cấp giấy nghỉ phép cho ông (bà) ${row.requesterName}`;
    content = {
      leave: {
        applicantName: row.requesterName,
        position: titleForRoles(row.requesterRole),
        department: row.departmentName,
        leaveKind: formValue(request.formData.leaveKind),
        place: String(request.formData.leavePlace ?? request.formData.place ?? "").trim(),
        from: formValue(from),
        to: formValue(to),
        days: record?.days ?? null,
        handover: handover?.name ?? (typeof handoverId === "string" && handoverId ? formValue(handoverId) : null),
        requestCode: request.code,
        requestDate: request.submittedAt ? formatDate(request.submittedAt) : null,
      },
    };
  } else if (kind === "GIAY_DE_NGHI_THANH_TOAN") {
    subject = request.title;
    recipients = [`${titleForRoles(finalStep.onBehalfOfRole ?? finalStep.actedByRole)} ${org.name}`];
    content = {
      payment: {
        requesterName: row.requesterName,
        department: row.departmentName,
        requestCode: request.code,
        purpose: request.reason.trim() && request.reason.trim() !== request.title.trim() ? `${request.title}. ${request.reason}` : request.title,
        info: formInfo,
        items,
        subtotal: subtotal.toString(),
        vatTotal: vatTotal.toString(),
        total: total.toString(),
        attachments: fileRows.map((f) => f.fileName),
        approvals: steps.map((s, i) => ({
          slotName: i === steps.length - 1 ? "signer" : `step-${s.stepOrder}`,
          title: s.onBehalfOfName ? `TUQ. ${s.stepName}` : s.stepName,
          name: s.actedByName ?? "",
          decidedAt: s.decidedAt ? formatDateTime(s.decidedAt) : null,
          note: s.onBehalfOfName ? `Duyệt thay ${s.onBehalfOfName}` : s.comment,
        })),
      },
    };
  } else if (kind === "QUYET_DINH") {
    subject = `Về việc phê duyệt ${request.title.charAt(0).toLowerCase()}${request.title.slice(1)}`;
    content = {
      authority: `${authorityTitle ?? signerTitle} ${org.name}`,
      bases: [
        `Căn cứ Điều lệ tổ chức và hoạt động của ${org.name}`,
        `Căn cứ Quy chế phân cấp phê duyệt nội bộ của ${org.name}`,
        `Xét đề nghị số ${request.code ?? ""} của ông (bà) ${row.requesterName}, ${row.departmentName} và kết quả phê duyệt trên hệ thống OmniFlow`,
      ],
      articles: [
        `Phê duyệt ${request.title.charAt(0).toLowerCase()}${request.title.slice(1)} với tổng giá trị ${amountText} (${readVnd(total)}). Lý do: ${request.reason}`,
        `${row.departmentName} chủ trì, phối hợp với Phòng Kế toán tổ chức thực hiện theo đúng quy định về mua sắm và thanh toán của Công ty.`,
        `Quyết định này có hiệu lực kể từ ngày ký. ${row.departmentName}, Phòng Kế toán và các cá nhân có liên quan chịu trách nhiệm thi hành Quyết định này.`,
      ],
    };
  } else {
    subject = `Về việc ${request.title.charAt(0).toLowerCase()}${request.title.slice(1)}`;
    recipients = [`${titleForRoles(finalStep.onBehalfOfRole ?? finalStep.actedByRole)} ${org.name}`];
    content = {
      paragraphs: [
        `${row.departmentName} kính trình ${request.title.charAt(0).toLowerCase()}${request.title.slice(1)} (đơn ${request.code ?? ""}) do ông (bà) ${row.requesterName} đề nghị với lý do: ${request.reason}`,
        ...(formLines.length ? [`Thông tin chi tiết: ${formLines.join("; ")}.`] : []),
        ...(request.totalAmount != null ? [`Tổng kinh phí đề nghị: ${amountText} (${readVnd(total)}).`] : []),
        `Đề nghị đã được duyệt qua các bước: ${history.join("; ")}.`,
      ],
    };
  }

  const [created] = await tx
    .insert(outgoingDocuments)
    .values({
      verifyCode: generateVerifyCode(vietnamYear()),
      kind,
      status: "SIGNING",
      subject: subject.slice(0, 500),
      recipients,
      content,
      receivers: ["Như trên", `${row.departmentName}`, "Phòng Kế toán"].filter((v, i, all) => all.indexOf(v) === i),
      departmentId: row.requesterDepartmentId,
      drafterId: request.requesterId,
      signerId: finalStep.actedById,
      signMode,
      principalId: signMode === "DIRECT" ? null : principalId,
      authorityTitle,
      signerTitle,
      requestId,
    })
    .returning();

  const actorId = options.actorId ?? finalStep.actedById;
  const version = options.pdf
    ? await storeVersion(tx, {
        documentId: created.id,
        bytes: options.pdf.bytes,
        label: "Phiếu đề nghị đã ký theo các bước duyệt",
        actorId,
        slots: options.pdf.slots,
        signed: true,
        snapshot: snapshotOf(created),
      })
    : await renderVersion(tx, created.id, { label: "Bản trình ký sinh từ đơn đã duyệt", actorId, draft: false });
  await recordEvent(tx, {
    outgoingId: created.id,
    actorId,
    action: "GENERATED",
    comment: `Sinh từ đơn ${request.code ?? request.id} (${row.typeName})`,
    version: version.version,
  });
  return { id: created.id, signerId: created.signerId, subject: created.subject };
}
