import { canViewIncoming, getIncomingDetail } from "@/modules/documents/documents.query";
import { getOrganization, padNumber } from "@/modules/documents/documents.service";
import { renderIncomingSlip } from "@/modules/documents/documents.template";
import { db } from "@/shared/libs/db.lib";
import { formatDate, formatDateTime } from "@/shared/libs/format.lib";
import { getSession } from "@/shared/libs/session.lib";

export async function GET(_request: Request, { params }: RouteContext<"/api/documents/incoming/[incomingId]/slip">) {
  const session = await getSession();
  if (!session) return new Response("Phiên đăng nhập đã hết hạn", { status: 401 });
  const { incomingId } = await params;
  const detail = (await canViewIncoming(incomingId, session.user)) ? await getIncomingDetail(incomingId) : null;
  if (!detail) return new Response("Không tìm thấy văn bản đến", { status: 404 });
  const { doc } = detail;
  const active = detail.assignments.filter((a) => a.active);
  const names = (role: string) => active.filter((a) => a.role === role).map((a) => a.departmentName ?? a.userName ?? "");
  const line = (e: (typeof detail.events)[number]) => `${formatDateTime(e.createdAt)} – ${e.actorName}: ${e.comment ?? ""}`;
  const bytes = await renderIncomingSlip({
    org: await getOrganization(db),
    arrivalNumber: padNumber(doc.arrivalNumber),
    receivedAt: formatDate(doc.receivedAt),
    documentLine: `${doc.kindName} số ${doc.originalSymbol} ngày ${formatDate(doc.originalDate)} của ${doc.senderName}`,
    subject: doc.subject,
    urgency: doc.urgency,
    leaderName: detail.leaderName,
    directive: doc.directive,
    directedAt: doc.directedAt ? formatDateTime(doc.directedAt) : null,
    lead: names("LEAD")[0] ?? null,
    coordinators: names("COORDINATE"),
    informed: names("INFORM"),
    deadline: doc.deadline ? formatDate(doc.deadline) : null,
    unitOpinions: detail.events.filter((e) => e.action === "FORWARDED" || e.action === "RETURNED_TO_LEADER").map(line),
    handlerOpinions: detail.events.filter((e) => e.action === "OPINION").map(line),
    result: doc.result,
    printedText: `In từ OmniFlow lúc ${formatDateTime(new Date())} bởi ${session.user.name}`,
  });
  return new Response(new Uint8Array(bytes), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename*=UTF-8''${encodeURIComponent(`phieu-giai-quyet-so-den-${padNumber(doc.arrivalNumber)}.pdf`)}`,
      "Cache-Control": "private, no-store",
    },
  });
}
