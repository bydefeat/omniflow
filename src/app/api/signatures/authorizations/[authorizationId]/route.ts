import { getAuthorizationFile } from "@/modules/signatures/signatures.query";
import { ROLES } from "@/shared/constants/role.constant";
import { hasRole } from "@/shared/libs/role.lib";
import { getSession } from "@/shared/libs/session.lib";
import { readStoredFile } from "@/shared/libs/storage.lib";

export async function GET(_request: Request, { params }: RouteContext<"/api/signatures/authorizations/[authorizationId]">) {
  const session = await getSession();
  if (!session) return new Response("Phiên đăng nhập đã hết hạn", { status: 401 });
  const { authorizationId } = await params;
  const row = await getAuthorizationFile(authorizationId);
  const allowed =
    row?.key &&
    (hasRole(session.user.role, ROLES.ADMIN) || row.grantorId === session.user.id || row.granteeId === session.user.id);
  if (!allowed) return new Response("Không tìm thấy tệp", { status: 404 });
  const data = await readStoredFile(row.key!).catch(() => null);
  if (!data) return new Response("Không tìm thấy tệp", { status: 404 });
  return new Response(new Uint8Array(data), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename*=UTF-8''${encodeURIComponent(row.fileName ?? "uy-quyen.pdf")}`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
