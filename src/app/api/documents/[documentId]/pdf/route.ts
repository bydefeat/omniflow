import { canViewOutgoing, getSourceFile, getVersionFile } from "@/modules/documents/documents.query";
import { formatDateTime } from "@/shared/libs/format.lib";
import { stampPrintMark } from "@/shared/libs/pdf.lib";
import { getSession } from "@/shared/libs/session.lib";
import { readStoredFile } from "@/shared/libs/storage.lib";

const notFound = () => new Response("Không tìm thấy văn bản", { status: 404 });

export async function GET(request: Request, { params }: RouteContext<"/api/documents/[documentId]/pdf">) {
  const session = await getSession();
  if (!session) return new Response("Phiên đăng nhập đã hết hạn", { status: 401 });
  const { documentId } = await params;
  if (!(await canViewOutgoing(documentId, session.user))) return notFound();

  const url = new URL(request.url);
  const versionParam = Number(url.searchParams.get("version"));
  const version = Number.isInteger(versionParam) && versionParam > 0 ? versionParam : undefined;
  const file = await getVersionFile(documentId, version);
  if (!file) return notFound();

  if (url.searchParams.get("source") === "1") {
    const source = await getSourceFile(documentId, file.version);
    if (!source) return notFound();
    const data = await readStoredFile(source.storageKey).catch(() => null);
    if (!data) return notFound();
    return new Response(new Uint8Array(data), {
      headers: {
        "Content-Type": source.mimeType ?? "application/octet-stream",
        "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(source.fileName ?? "tep-goc")}`,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  }

  const stored = await readStoredFile(file.storageKey).catch(() => null);
  if (!stored) return notFound();
  const print = url.searchParams.get("print") === "1";
  const body = print
    ? await stampPrintMark(new Uint8Array(stored), `In từ OmniFlow lúc ${formatDateTime(new Date())} bởi ${session.user.name} – bản in, không thay thế bản điện tử`)
    : new Uint8Array(stored);
  const name = `${(file.symbol ?? file.verifyCode).replace(/\//g, "-")}-v${file.version}${print ? "-ban-in" : ""}.pdf`;
  return new Response(new Uint8Array(body), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `${url.searchParams.get("download") === "1" ? "attachment" : "inline"}; filename*=UTF-8''${encodeURIComponent(name)}`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "X-Document-Sha256": file.sha256,
    },
  });
}
