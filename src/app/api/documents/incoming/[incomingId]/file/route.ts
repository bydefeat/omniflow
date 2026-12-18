import { canViewIncoming, getIncomingDetail } from "@/modules/documents/documents.query";
import { getSession } from "@/shared/libs/session.lib";
import { readStoredFile } from "@/shared/libs/storage.lib";

export async function GET(_request: Request, { params }: RouteContext<"/api/documents/incoming/[incomingId]/file">) {
  const session = await getSession();
  if (!session) return new Response("Phiên đăng nhập đã hết hạn", { status: 401 });
  const { incomingId } = await params;
  const detail = (await canViewIncoming(incomingId, session.user)) ? await getIncomingDetail(incomingId) : null;
  if (!detail?.doc.storageKey) return new Response("Không tìm thấy tệp", { status: 404 });
  const data = await readStoredFile(detail.doc.storageKey).catch(() => null);
  if (!data) return new Response("Không tìm thấy tệp", { status: 404 });
  const pdf = detail.doc.mimeType === "application/pdf";
  return new Response(new Uint8Array(data), {
    headers: {
      "Content-Type": pdf ? "application/pdf" : "application/octet-stream",
      "Content-Disposition": `${pdf ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(detail.doc.fileName ?? "van-ban-den")}`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
