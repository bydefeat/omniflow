import { getOrganization } from "@/modules/documents/documents.service";
import { CASE_FILE_STATUS_META } from "@/modules/records/records.constant";
import { renderFileList } from "@/modules/records/records.pdf";
import { listCaseFiles, recordsAccess } from "@/modules/records/records.query";
import { db } from "@/shared/libs/db.lib";
import { formatDate, formatDateTime } from "@/shared/libs/format.lib";
import { getSession } from "@/shared/libs/session.lib";

export async function GET(request: Request) {
  const session = await getSession();
  if (!session) return new Response("Phiên đăng nhập đã hết hạn", { status: 401 });
  const year = Number(new URL(request.url).searchParams.get("year"));
  if (!Number.isInteger(year) || year < 2000 || year > 2100) return new Response("Năm không hợp lệ", { status: 400 });
  const me = { id: session.user.id, role: session.user.role, departmentId: session.user.departmentId };
  const files = await listCaseFiles(me, await recordsAccess(me), year);
  const bytes = await renderFileList({
    org: await getOrganization(db),
    year,
    rows: files.map((f) => [
      f.code,
      f.title,
      f.retention,
      `${f.departmentName} - ${f.keeperName}`,
      [CASE_FILE_STATUS_META[f.status].label, f.archivedAt ? `ngày ${formatDate(f.archivedAt)}` : "", f.note ?? ""].filter(Boolean).join("; "),
    ]),
    printedText: `In từ OmniFlow lúc ${formatDateTime(new Date())} bởi ${session.user.name}`,
  });
  return new Response(new Uint8Array(bytes), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename*=UTF-8''${encodeURIComponent(`danh-muc-ho-so-${year}.pdf`)}`,
      "Cache-Control": "private, no-store",
    },
  });
}
