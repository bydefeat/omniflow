import { eq } from "drizzle-orm";

import { getOrganization } from "@/modules/documents/documents.service";
import { renderDestructionRecordPdf } from "@/modules/records/records.pdf";
import { destructionFiles, isRecordsDirector, recordsAccess } from "@/modules/records/records.query";
import { recordDestructions } from "@/modules/records/records.schema";
import { user } from "@/modules/users/users.schema";
import { db } from "@/shared/libs/db.lib";
import { formatDateTime } from "@/shared/libs/format.lib";
import { getSession } from "@/shared/libs/session.lib";

export async function GET(_request: Request, { params }: RouteContext<"/api/records/destructions/[destructionId]/pdf">) {
  const session = await getSession();
  if (!session) return new Response("Phiên đăng nhập đã hết hạn", { status: 401 });
  const me = { id: session.user.id, role: session.user.role, departmentId: session.user.departmentId };
  if (!(await recordsAccess(me)).clerk && !isRecordsDirector(me.role)) return new Response("Không có quyền", { status: 403 });
  const { destructionId } = await params;
  const [row] = await db
    .select({ destruction: recordDestructions, destroyedBy: user.name })
    .from(recordDestructions)
    .leftJoin(user, eq(user.id, recordDestructions.destroyedById))
    .where(eq(recordDestructions.id, destructionId));
  if (!row || row.destruction.status !== "DESTROYED") return new Response("Chưa có biên bản hủy", { status: 404 });
  const d = row.destruction;
  const bytes = await renderDestructionRecordPdf({
    org: await getOrganization(db),
    code: d.code,
    decisionNumber: d.decisionNumber!,
    decisionDate: d.decisionDate!,
    destroyedOn: d.destroyedOn!,
    method: d.method!,
    destroyedBy: row.destroyedBy ?? "",
    files: await destructionFiles(d.id),
    printedText: `In từ OmniFlow lúc ${formatDateTime(new Date())} bởi ${session.user.name}`,
  });
  return new Response(new Uint8Array(bytes), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename*=UTF-8''${encodeURIComponent(`bien-ban-huy-${d.code}.pdf`)}`,
      "Cache-Control": "private, no-store",
    },
  });
}
