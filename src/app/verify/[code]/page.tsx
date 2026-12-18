import type { Metadata } from "next";
import { Alert, Card, Descriptions, Tag } from "antd";
import { notFound } from "next/navigation";

import { VerifyUpload, VerifyVersions } from "@/modules/documents/components/verify-upload";
import { DOCUMENT_KIND_META, OUTGOING_STATUS_META } from "@/modules/documents/documents.constant";
import { getVerifyInfo } from "@/modules/documents/documents.query";
import { getOrganization } from "@/modules/documents/documents.service";
import { verifyPdf } from "@/modules/signatures/signatures.service";
import { db } from "@/shared/libs/db.lib";
import { readStoredFile } from "@/shared/libs/storage.lib";

export const metadata: Metadata = { title: "Tra cứu văn bản", robots: { index: false } };

const time = (d: Date | null) => (d ? d.toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" }) : "—");

export default async function VerifyPage({ params }: PageProps<"/verify/[code]">) {
  const { code } = await params;
  const info = await getVerifyInfo(code);
  if (!info) notFound();
  const org = await getOrganization(db);
  const latest = info.versions[0];
  const verification = latest ? await verifyPdf(new Uint8Array(await readStoredFile(latest.storageKey))) : null;
  const issued = info.status === "ISSUED";
  return (
    <main className="mx-auto max-w-4xl space-y-4 p-4 md:p-8">
      <h1 className="text-xl font-semibold">Tra cứu văn bản {org.name}</h1>
      {info.status === "RECALLED" ? (
        <Alert type="error" showIcon title="Văn bản đã bị thu hồi" description={info.recallReason} />
      ) : issued ? (
        <Alert type="success" showIcon title="Văn bản đã được ban hành và đăng ký trên hệ thống" />
      ) : (
        <Alert type="warning" showIcon title={`Văn bản chưa ban hành (${OUTGOING_STATUS_META[info.status].label})`} />
      )}
      <Card>
        <Descriptions column={1} size="small" bordered>
          <Descriptions.Item label="Mã tra cứu">{code}</Descriptions.Item>
          <Descriptions.Item label="Loại văn bản">{DOCUMENT_KIND_META[info.kind].label}</Descriptions.Item>
          <Descriptions.Item label="Số, ký hiệu">{info.symbol ?? "Chưa cấp số"}</Descriptions.Item>
          <Descriptions.Item label="Trích yếu">{info.subject}</Descriptions.Item>
          <Descriptions.Item label="Người ký">
            {info.signerName} – {info.signerTitle}
          </Descriptions.Item>
          <Descriptions.Item label="Ngày ban hành">{time(info.issuedAt)}</Descriptions.Item>
          {info.recalledAt && <Descriptions.Item label="Ngày thu hồi">{time(info.recalledAt)}</Descriptions.Item>}
          {verification && (
            <Descriptions.Item label="Chữ ký số (bản mới nhất)">
              {verification.valid ? <Tag color="green">Hợp lệ</Tag> : <Tag color="orange">Chưa xác thực</Tag>}
              {verification.signatures.map((s, i) => (
                <div key={i}>
                  {s.signerName} {s.signedAt ? `– ${time(s.signedAt)}` : ""}: {s.integrityValid && s.chainValid && !s.revoked ? "hợp lệ" : "không hợp lệ"}
                </div>
              ))}
              {verification.problems.map((p) => (
                <div key={p} className="text-orange-600">
                  {p}
                </div>
              ))}
            </Descriptions.Item>
          )}
        </Descriptions>
      </Card>
      <Card title="Các phiên bản đã đăng ký (dấu vân tay SHA-256)">
        <VerifyVersions versions={info.versions.map((v) => ({ version: v.version, label: v.label, signed: v.signed, sha256: v.sha256 }))} />
      </Card>
      <Card title="Đối chiếu tệp bạn đang có">
        <VerifyUpload code={code} />
      </Card>
    </main>
  );
}
