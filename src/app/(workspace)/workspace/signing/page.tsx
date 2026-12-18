import type { Metadata } from "next";
import { Alert } from "antd";
import Link from "next/link";

import { searchOutgoing } from "@/modules/documents/documents.query";
import { EnvelopeList } from "@/modules/signing/components/envelope-list";
import { listEnvelopes } from "@/modules/signing/signing.query";
import { requireSession } from "@/shared/libs/session.lib";

export const metadata: Metadata = { title: "Trình ký" };

export default async function SigningPage() {
  const { user } = await requireSession();
  const [rows, outgoing] = await Promise.all([listEnvelopes(user.id), searchOutgoing(user, { scope: "todo", page: 1 })]);
  return (
    <>
      {outgoing.total > 0 && (
        <Alert
          className="!mb-4"
          showIcon
          type="warning"
          data-testid="outgoing-todo-link"
          title={
            <span>
              Bạn còn {outgoing.total} văn bản đi đang chờ xử lý (ký nháy, ký ban hành, kiểm tra thể thức hoặc cấp số).{" "}
              <Link href="/workspace/documents/outgoing">Mở Văn bản đi</Link>
            </span>
          }
        />
      )}
      <EnvelopeList rows={rows} />
    </>
  );
}
