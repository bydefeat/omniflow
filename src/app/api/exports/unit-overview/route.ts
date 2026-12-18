import { withWhereabouts } from "@/modules/approvals/approvals.tracking";
import { vietnamYear } from "@/modules/documents/documents.service";
import { getUnitScope, listUnitRequests, resolveUnitDepartments, UNIT_EXPORT_LIMIT } from "@/modules/insights/insights.query";
import { REQUEST_STATUS_META } from "@/modules/requests/requests.constant";
import { toCsv } from "@/shared/libs/csv.lib";
import { formatDateTime, formatDuration } from "@/shared/libs/format.lib";
import { getSession } from "@/shared/libs/session.lib";

export async function GET(request: Request) {
  const session = await getSession();
  if (!session) return new Response("Phiên đăng nhập đã hết hạn", { status: 401 });
  const scope = await getUnitScope(session.user.id);
  if (!scope) return new Response("Không có quyền truy cập", { status: 403 });

  const params = new URL(request.url).searchParams;
  const current = vietnamYear();
  const yearParam = Number(params.get("year"));
  const year = Number.isInteger(yearParam) && yearParam >= current - 5 && yearParam <= current ? yearParam : current;
  const departmentIds = resolveUnitDepartments(scope, params.get("departmentId") ?? undefined);
  const rows = await listUnitRequests(departmentIds, year);
  if (rows.length > UNIT_EXPORT_LIMIT) {
    return new Response(`Quá ${UNIT_EXPORT_LIMIT.toLocaleString("vi-VN")} đơn, hãy chọn một đơn vị rồi xuất lại.`, {
      status: 422,
      headers: { "Content-Type": "text/plain; charset=utf-8" },
    });
  }
  const tracked = await withWhereabouts(rows);
  const csv = toCsv(
    ["Mã đơn", "Tiêu đề", "Loại đơn", "Người đề xuất", "Đơn vị", "Trạng thái", "Tổng tiền", "Ngày gửi", "Hoàn tất", "Đang ở bước", "Người đang giữ", "Thời gian chờ", "Quá hạn"],
    tracked.map((r) => [
      r.code,
      r.title,
      r.typeName,
      r.requesterName,
      r.departmentName,
      REQUEST_STATUS_META[r.status].label,
      r.totalAmount,
      formatDateTime(r.submittedAt),
      r.completedAt ? formatDateTime(r.completedAt) : "",
      r.where?.stage ?? "",
      r.where?.holders.join("; ") ?? "",
      r.where?.waitingSeconds != null ? formatDuration(r.where.waitingSeconds) : "",
      r.where?.overdue ? "Có" : "",
    ]),
  );
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="tong-quan-don-vi-${year}.csv"`,
      "Cache-Control": "private, no-store",
    },
  });
}
