import { isPeriodMonth } from "@/modules/finance/finance.journal";
import { getFinanceAccess, getGeneralLedger } from "@/modules/finance/finance.query";
import { toCsv } from "@/shared/libs/csv.lib";
import { formatDate } from "@/shared/libs/format.lib";
import { getSession } from "@/shared/libs/session.lib";

export async function GET(request: Request) {
  const session = await getSession();
  if (!session) return new Response("Phiên đăng nhập đã hết hạn", { status: 401 });
  if (!(await getFinanceAccess(session.user.id)).canFinance) return new Response("Không có quyền truy cập", { status: 403 });
  const params = new URL(request.url).searchParams;
  const period = params.get("period") ?? "";
  const account = params.get("account") ?? "";
  if (!isPeriodMonth(period)) return new Response("Kỳ dạng YYYY-MM", { status: 400 });
  if (account && !/^\d{3,5}$/.test(account)) return new Response("Tài khoản không hợp lệ", { status: 400 });
  const data = await getGeneralLedger({ period, account: account || undefined });
  const csv = toCsv(
    ["Ngày", "Chứng từ", "Diễn giải", "Tài khoản", "Nợ", "Có"],
    [
      ["", "", `Số dư đầu kỳ ${period}${account ? ` TK ${account}` : ""} (Nợ − Có)`, account, data.opening, ""],
      ...data.lines.map((l) => [formatDate(l.date), l.code, l.description, l.account, l.side === "DEBIT" ? l.amount : "", l.side === "CREDIT" ? l.amount : ""]),
      ["", "", "Cộng phát sinh", account, data.debit, data.credit],
      ["", "", "Số dư cuối kỳ (Nợ − Có)", account, data.closing, ""],
    ],
  );
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="so-cai-${period}${account ? `-${account}` : ""}.csv"`,
      "Cache-Control": "private, no-store",
    },
  });
}
