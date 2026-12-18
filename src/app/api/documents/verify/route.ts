import { createHash } from "node:crypto";

import { and, eq } from "drizzle-orm";

import { documentVersions, outgoingDocuments } from "@/modules/documents/documents.schema";
import { verifyPdf } from "@/modules/signatures/signatures.service";
import { db } from "@/shared/libs/db.lib";

const MAX_BYTES = 20 * 1024 * 1024;

export async function POST(request: Request) {
  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  const code = form?.get("code");
  if (!(file instanceof File) || file.size === 0) return Response.json({ error: "Vui lòng chọn tệp PDF" }, { status: 400 });
  if (file.size > MAX_BYTES) return Response.json({ error: "Tệp tối đa 20 MB" }, { status: 413 });
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (Buffer.from(bytes.subarray(0, 5)).toString("latin1") !== "%PDF-") {
    return Response.json({ error: "Tệp không phải PDF" }, { status: 400 });
  }
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  const matches = await db
    .select({
      version: documentVersions.version,
      label: documentVersions.label,
      verifyCode: outgoingDocuments.verifyCode,
      symbol: outgoingDocuments.symbol,
      currentVersion: outgoingDocuments.currentVersion,
    })
    .from(documentVersions)
    .innerJoin(outgoingDocuments, eq(outgoingDocuments.id, documentVersions.documentId))
    .where(
      and(
        eq(documentVersions.sha256, sha256),
        typeof code === "string" && code ? eq(outgoingDocuments.verifyCode, code) : undefined,
      ),
    )
    .limit(5);
  const signatures = await verifyPdf(bytes);
  return Response.json({
    sha256,
    matches: matches.map((m) => ({ ...m, latest: m.version === m.currentVersion })),
    verification: signatures,
  });
}
