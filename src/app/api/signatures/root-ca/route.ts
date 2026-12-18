import { rootCaDer } from "@/modules/signatures/signatures.ca";

export async function GET() {
  const der = await rootCaDer().catch(() => null);
  if (!der) return new Response("Hệ thống chưa khởi tạo Root CA", { status: 404 });
  return new Response(new Uint8Array(der), {
    headers: {
      "Content-Type": "application/pkix-cert",
      "Content-Disposition": 'attachment; filename="OmniFlow-Root-CA.cer"',
      "Cache-Control": "public, max-age=3600",
    },
  });
}
