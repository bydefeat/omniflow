import { ASSET_CLASS_META } from "@/modules/assets/assets.constant";
import { depreciationLines, isAssetManager, listDepreciationRuns } from "@/modules/assets/assets.query";
import { chargeMonths, isPeriod } from "@/modules/assets/assets.service";
import { toCsv } from "@/shared/libs/csv.lib";
import { formatDate } from "@/shared/libs/format.lib";
import { getSession } from "@/shared/libs/session.lib";

export async function GET(request: Request) {
  const session = await getSession();
  if (!session) return new Response("Phiên đăng nhập đã hết hạn", { status: 401 });
  if (!isAssetManager(session.user.role)) return new Response("Không có quyền truy cập", { status: 403 });
  const period = new URL(request.url).searchParams.get("period") ?? "";
  if (!isPeriod(period)) return new Response("Kỳ khấu hao dạng YYYY-MM", { status: 400 });
  const run = (await listDepreciationRuns()).find((r) => r.period === period);
  if (!run) return new Response("Chưa tính khấu hao kỳ này", { status: 404 });
  const rows = await depreciationLines(period);
  const csv = toCsv(
    [
      "Mã tài sản",
      "Tên tài sản",
      "Phân loại",
      "Bộ phận sử dụng",
      "Ngày đưa vào sử dụng",
      "Thời gian khấu hao/phân bổ (tháng)",
      "Nguyên giá",
      "Khấu hao/phân bổ kỳ này",
      "Lũy kế",
      "Giá trị còn lại",
    ],
    [
      ...rows.map((r) => [
        r.code,
        r.name,
        ASSET_CLASS_META[r.assetClass].short,
        r.departmentName,
        formatDate(r.purchaseDate),
        chargeMonths(r.assetClass, r.usefulLifeMonths),
        r.cost,
        r.amount,
        r.accumulated,
        r.remaining,
      ]),
      ["", `Tổng cộng kỳ ${period} (${run.status === "POSTED" ? "đã khóa sổ" : "bản nháp"})`, "", "", "", "", "", run.totalAmount, "", ""],
    ],
  );
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="bang-khau-hao-${period}.csv"`,
      "Cache-Control": "private, no-store",
    },
  });
}
