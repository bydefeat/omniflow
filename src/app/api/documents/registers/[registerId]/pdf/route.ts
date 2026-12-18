import { DOCUMENT_KIND_META, URGENCY_META } from "@/modules/documents/documents.constant";
import { getRegisterEntries, isClerk } from "@/modules/documents/documents.query";
import { getOrganization, padNumber, unitAbbreviation } from "@/modules/documents/documents.service";
import { renderRegister } from "@/modules/documents/documents.template";
import { db } from "@/shared/libs/db.lib";
import { formatDate, formatDateTime } from "@/shared/libs/format.lib";
import { getSession } from "@/shared/libs/session.lib";

const ROLE_TEXT = { LEAD: "chủ trì", COORDINATE: "phối hợp", INFORM: "để biết" } as const;

export async function GET(_request: Request, { params }: RouteContext<"/api/documents/registers/[registerId]/pdf">) {
  const session = await getSession();
  if (!session) return new Response("Phiên đăng nhập đã hết hạn", { status: 401 });
  if (!isClerk(session.user.role)) return new Response("Không có quyền", { status: 403 });
  const { registerId } = await params;
  const data = await getRegisterEntries(registerId);
  if (!data) return new Response("Không tìm thấy sổ", { status: 404 });
  const { register } = data;

  const rows =
    register.direction === "OUT"
      ? data.outgoing.map((d) => [
          d.symbol ?? "",
          formatDate(d.issuedAt),
          `${DOCUMENT_KIND_META[d.kind].label} ${d.kind === "CONG_VAN" ? "V/v " : ""}${d.subject}`,
          d.signerName,
          d.receivers.map((r) => r.replace(/[;.\s]+$/, "")).join("; "),
          `VT, ${unitAbbreviation(d.departmentCode)}`,
          padNumber(d.copies),
          formatDate(d.issuedAt),
          "",
          [d.status === "RECALLED" ? "Đã thu hồi" : "", URGENCY_META[d.urgency].stamp ? URGENCY_META[d.urgency].label : ""].filter(Boolean).join("; "),
        ])
      : data.incoming.map((d) => [
          formatDate(d.receivedAt),
          padNumber(d.arrivalNumber),
          d.senderName,
          d.originalSymbol,
          formatDate(d.originalDate),
          `${d.kindName}: ${d.subject}`,
          d.recipients.map((r) => `${r.name} (${ROLE_TEXT[r.role]})`).join("; "),
          formatDate(d.directedAt),
          "",
          [d.deadline ? `Hạn ${formatDate(d.deadline)}` : "", d.status === "RECALLED" ? "Đã hủy do thu hồi" : ""].filter(Boolean).join("; "),
        ]);
  const numbers = register.direction === "OUT" ? data.outgoing.map((d) => d.number ?? 0) : data.incoming.map((d) => d.arrivalNumber);
  const dates = register.direction === "OUT" ? data.outgoing.map((d) => d.issuedAt) : data.incoming.map((d) => d.receivedAt);
  const rangeText = numbers.length
    ? `Từ số ${padNumber(Math.min(...numbers))} đến số ${padNumber(Math.max(...numbers))}; từ ngày ${formatDate(dates[0])} đến ngày ${formatDate(dates[dates.length - 1])}`
    : "Sổ chưa có văn bản";
  const bytes = await renderRegister({
    direction: register.direction,
    org: await getOrganization(db),
    year: register.year,
    registerName: register.name,
    registerCode: register.code,
    rows,
    rangeText,
    printedText: `In từ OmniFlow lúc ${formatDateTime(new Date())} bởi ${session.user.name}`,
  });
  return new Response(new Uint8Array(bytes), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename*=UTF-8''${encodeURIComponent(`so-${register.code}-${register.year}.pdf`)}`,
      "Cache-Control": "private, no-store",
    },
  });
}
