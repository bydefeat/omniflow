import { canAccessEnvelope, getEnvelopeFile } from "@/modules/signing/signing.query";
import { getSession } from "@/shared/libs/session.lib";
import { readStoredFile } from "@/shared/libs/storage.lib";

export async function GET(request: Request, { params }: RouteContext<"/api/signing/[envelopeId]">) {
  const session = await getSession();
  if (!session) return new Response("Phiên đăng nhập đã hết hạn", { status: 401 });
  const { envelopeId } = await params;
  if (!(await canAccessEnvelope(envelopeId, session.user))) return new Response("Không tìm thấy tệp", { status: 404 });
  const search = new URL(request.url).searchParams;
  const kind = search.get("kind") === "source" ? "source" : search.get("kind") === "audit" ? "audit" : "version";
  const version = Number(search.get("version")) || undefined;
  const file = await getEnvelopeFile(envelopeId, kind, version);
  const data = file && (await readStoredFile(file.key).catch(() => null));
  if (!file || !data) return new Response("Không tìm thấy tệp", { status: 404 });
  const pdf = file.mimeType === "application/pdf";
  return new Response(new Uint8Array(data), {
    headers: {
      "Content-Type": file.mimeType,
      "Content-Disposition": `${pdf && search.get("download") !== "1" ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(file.fileName)}`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
