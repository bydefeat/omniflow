import type { FormField } from "@/modules/request-types/request-types.validation";
import { formatDate, formatNumber } from "@/shared/libs/format.lib";
import { formatVnd } from "@/shared/libs/money.lib";

export type UserNames = Record<string, string>;

export function formatFieldValue(field: FormField, value: unknown, userNames: UserNames = {}) {
  if (value == null || value === "") return "—";
  switch (field.type) {
    case "user":
      return userNames[value as string] ?? "Người dùng không còn tồn tại";
    case "number":
      return formatNumber(value as number);
    case "money":
      return typeof value === "string" && /^\d{1,15}$/.test(value) ? formatVnd(value) : "—";
    case "date":
      return formatDate(value as string);
    case "dateRange": {
      const [from, to] = value as [string, string];
      return `${formatDate(from)} – ${formatDate(to)}`;
    }
    default:
      return String(value);
  }
}

export function formatRequestCode(year: number, sequence: number) {
  return `REQ-${year}-${String(sequence).padStart(4, "0")}`;
}

export function formatFileSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

const ZIP = [0x50, 0x4b, 0x03, 0x04];
const OLE = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];

const ATTACHMENT_KINDS: { mimeType: string; extensions: string[]; matches: (bytes: Uint8Array) => boolean }[] = [
  { mimeType: "application/pdf", extensions: ["pdf"], matches: (b) => contains(b.subarray(0, 1024), "%PDF-") },
  {
    mimeType: "image/png",
    extensions: ["png"],
    matches: (b) => startsWith(b, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  },
  { mimeType: "image/jpeg", extensions: ["jpg", "jpeg", "jpe", "jfif"], matches: (b) => startsWith(b, [0xff, 0xd8, 0xff]) },
  {
    mimeType: "image/webp",
    extensions: ["webp"],
    matches: (b) => startsWith(b, [0x52, 0x49, 0x46, 0x46]) && startsWith(b.subarray(8), [0x57, 0x45, 0x42, 0x50]),
  },
  {
    mimeType: "application/msword",
    extensions: ["doc"],
    matches: (b) => startsWith(b, OLE) || startsWith(skipTextPrefix(b), [...asBytes("{\\rtf")]),
  },
  {
    mimeType: "application/vnd.ms-excel",
    extensions: ["xls"],
    matches: (b) => startsWith(b, OLE) || skipTextPrefix(b)[0] === 0x3c,
  },
  {
    mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    extensions: ["docx"],
    matches: (b) => startsWith(b, ZIP) && contains(b, "word/"),
  },
  {
    mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    extensions: ["xlsx"],
    matches: (b) => startsWith(b, ZIP) && contains(b, "xl/"),
  },
];

export const ATTACHMENT_ACCEPT = ATTACHMENT_KINDS.flatMap((k) => k.extensions.map((e) => `.${e}`)).join(",");

function asBytes(text: string) {
  return [...text].map((c) => c.charCodeAt(0));
}

function startsWith(bytes: Uint8Array, prefix: number[]) {
  return prefix.every((byte, i) => bytes[i] === byte);
}

function contains(bytes: Uint8Array, text: string) {
  const needle = asBytes(text);
  for (let i = 0; i + needle.length <= bytes.length; i++) {
    if (needle.every((byte, j) => bytes[i + j] === byte)) return true;
  }
  return false;
}

function skipTextPrefix(bytes: Uint8Array) {
  let i = startsWith(bytes, [0xef, 0xbb, 0xbf]) ? 3 : 0;
  while (i < bytes.length && [0x09, 0x0a, 0x0d, 0x20].includes(bytes[i])) i++;
  return bytes.subarray(i);
}

function kindOf(fileName: string) {
  const extension = fileName.includes(".") ? fileName.split(".").pop()!.toLowerCase() : "";
  return ATTACHMENT_KINDS.find((k) => k.extensions.includes(extension));
}

export function isAllowedAttachmentName(fileName: string) {
  return Boolean(kindOf(fileName));
}

export function resolveAttachmentType(bytes: Uint8Array, fileName: string) {
  const kind = kindOf(fileName);
  return kind?.matches(bytes) ? kind.mimeType : null;
}

type RevisionLike = {
  title: string;
  reason: string;
  formData: Record<string, unknown>;
  totalAmount: string | null;
  items: Record<string, unknown>[];
  attachments: { id: string; fileName: string }[];
};

export type RevisionChange = { section: "Nội dung" | "Hạng mục" | "Tệp đính kèm"; label: string; before: string; after: string };

const ITEM_FIELDS: { key: string; label: string; format: (value: unknown) => string }[] = [
  { key: "name", label: "Tên", format: (v) => show(v) },
  { key: "unit", label: "ĐVT", format: (v) => show(v) },
  { key: "quantity", label: "Số lượng", format: (v) => (v == null || v === "" ? "—" : formatNumber(String(v))) },
  { key: "unitPrice", label: "Đơn giá", format: (v) => money(v) },
  { key: "vatRate", label: "Thuế suất", format: (v) => (v == null || v === "" ? "—" : v === "KCT" ? "Không chịu thuế" : `${v}%`) },
];

const money = (value: unknown) => (value == null || value === "" ? "—" : formatVnd(String(value)));

const show = (value: unknown) =>
  value == null || value === "" ? "—" : typeof value === "object" ? JSON.stringify(value) : String(value);

export function userFieldIds(formSchema: FormField[], ...forms: Record<string, unknown>[]) {
  const keys = formSchema.filter((f) => f.type === "user").map((f) => f.key);
  return [...new Set(forms.flatMap((form) => keys.map((k) => form[k]).filter((v): v is string => typeof v === "string" && v !== "")))];
}

export function diffRevisions(
  prev: RevisionLike,
  next: RevisionLike,
  formSchema: FormField[],
  userNames: UserNames = {},
): RevisionChange[] {
  const changes: RevisionChange[] = [];
  const push = (section: RevisionChange["section"], label: string, before: string, after: string) => {
    if (before !== after) changes.push({ section, label, before, after });
  };
  push("Nội dung", "Tiêu đề", prev.title, next.title);
  push("Nội dung", "Lý do / giải trình", prev.reason, next.reason);
  for (const field of formSchema) {
    push(
      "Nội dung",
      field.label,
      formatFieldValue(field, prev.formData[field.key], userNames),
      formatFieldValue(field, next.formData[field.key], userNames),
    );
  }
  push("Nội dung", "Tổng tiền", money(prev.totalAmount), money(next.totalAmount));
  const rows = Math.max(prev.items.length, next.items.length);
  for (let i = 0; i < rows; i++) {
    const before = prev.items[i];
    const after = next.items[i];
    if (!before || !after) {
      push("Hạng mục", `Dòng ${i + 1}`, before ? show(before.name) : "—", after ? show(after.name) : "—");
      continue;
    }
    for (const field of ITEM_FIELDS) {
      push("Hạng mục", `Dòng ${i + 1} · ${field.label}`, field.format(before[field.key]), field.format(after[field.key]));
    }
  }
  const beforeFiles = new Map(prev.attachments.map((a) => [a.id, a.fileName]));
  const afterFiles = new Map(next.attachments.map((a) => [a.id, a.fileName]));
  for (const [id, name] of beforeFiles) if (!afterFiles.has(id)) push("Tệp đính kèm", name, name, "Đã gỡ");
  for (const [id, name] of afterFiles) if (!beforeFiles.has(id)) push("Tệp đính kèm", name, "—", "Thêm mới");
  return changes;
}
