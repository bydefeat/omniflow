import { pemToDer } from "@/modules/signatures/signatures.crypto";
import { getCertificateForDownload } from "@/modules/signatures/signatures.query";
import { ROLES } from "@/shared/constants/role.constant";
import { hasRole } from "@/shared/libs/role.lib";
import { getSession } from "@/shared/libs/session.lib";

export async function GET(_request: Request, { params }: RouteContext<"/api/signatures/certificates/[certificateId]">) {
  const session = await getSession();
  if (!session) return new Response("Phiên đăng nhập đã hết hạn", { status: 401 });
  const { certificateId } = await params;
  const certificate = await getCertificateForDownload(certificateId);
  const allowed =
    certificate && (certificate.userId === session.user.id || certificate.userId === null || hasRole(session.user.role, ROLES.ADMIN));
  if (!allowed) return new Response("Không tìm thấy chứng thư", { status: 404 });
  return new Response(new Uint8Array(pemToDer(certificate.pem)), {
    headers: {
      "Content-Type": "application/pkix-cert",
      "Content-Disposition": `attachment; filename="chung-thu-${certificate.serialNumber}.cer"`,
      "Cache-Control": "private, no-store",
    },
  });
}
