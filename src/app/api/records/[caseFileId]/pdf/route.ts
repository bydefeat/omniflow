import { getOrganization } from "@/modules/documents/documents.service";
import { renderDocumentIndex } from "@/modules/records/records.pdf";
import { canManageFile, getCaseFile, recordsAccess } from "@/modules/records/records.query";
import { sheetRanges } from "@/modules/records/records.service";
import { db } from "@/shared/libs/db.lib";
import { formatDate, formatDateTime } from "@/shared/libs/format.lib";
import { getSession } from "@/shared/libs/session.lib";

export async function GET(_request: Request, { params }: RouteContext<"/api/records/[caseFileId]/pdf">) {
  const session = await getSession();
  if (!session) return new Response("Phiên đăng nhập đã hết hạn", { status: 401 });
  const { caseFileId } = await params;
  const detail = await getCaseFile(caseFileId);
  if (!detail) return new Response("Không tìm thấy hồ sơ", { status: 404 });
  const me = { id: session.user.id, role: session.user.role, departmentId: session.user.departmentId };
  if (!canManageFile(me, await recordsAccess(me), detail.file)) return new Response("Không có quyền", { status: 403 });
  const org = await getOrganization(db);
  const sheets = sheetRanges(detail.items.map((i) => i.pages));
  const bytes = await renderDocumentIndex({
    org,
    file: {
      code: detail.file.code,
      year: detail.file.year,
      title: detail.file.title,
      retention: detail.file.retention,
      department: detail.departmentName,
      keeper: detail.keeperName,
    },
    rows: detail.items.map((item, i) => [
      String(i + 1),
      item.symbol,
      formatDate(item.date),
      item.author ?? org.name,
      item.summary,
      sheets[i],
      "",
    ]),
    printedText: `In từ OmniFlow lúc ${formatDateTime(new Date())} bởi ${session.user.name}`,
  });
  return new Response(new Uint8Array(bytes), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename*=UTF-8''${encodeURIComponent(`muc-luc-ho-so-${detail.file.code}-${detail.file.year}.pdf`)}`,
      "Cache-Control": "private, no-store",
    },
  });
}
