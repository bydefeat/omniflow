import { recordAudit } from "@/modules/audit/audit.service";
import { renderVoucherPdf } from "@/modules/finance/finance.pdf";
import { getFinanceAccess, getVoucher } from "@/modules/finance/finance.query";
import { db } from "@/shared/libs/db.lib";
import { getSession } from "@/shared/libs/session.lib";

export async function GET(request: Request, { params }: RouteContext<"/workspace/finance/vouchers/[voucherId]/pdf">) {
  const session = await getSession();
  if (!session) return new Response("Phiên đăng nhập đã hết hạn", { status: 401 });
  const { voucherId } = await params;
  const [access, voucher] = await Promise.all([getFinanceAccess(session.user.id), getVoucher(voucherId)]);
  if (!voucher || (!access.canFinance && voucher.v.payeeUserId !== session.user.id)) return new Response("Không tìm thấy phiếu", { status: 404 });
  const showFullAccount = access.canSeeSensitive && new URL(request.url).searchParams.get("full") === "1";
  if (showFullAccount) {
    await db.transaction((tx) =>
      recordAudit(tx, { id: session.user.id, name: session.user.name, email: session.user.email }, {
        action: "SENSITIVE_DATA_VIEWED",
        targetType: "payment_voucher",
        targetId: voucherId,
        summary: `In ${voucher.v.code} kèm đầy đủ số tài khoản`,
      }),
    );
  }
  const pdf = await renderVoucherPdf(voucherId, { printedBy: session.user.name, showFullAccount });
  if (!pdf) return new Response("Không tìm thấy phiếu", { status: 404 });
  return new Response(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename*=UTF-8''${encodeURIComponent(`${voucher.v.code}.pdf`)}`,
      "Cache-Control": "private, no-store",
    },
  });
}
