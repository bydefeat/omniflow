"use client";

import { DownloadOutlined, EyeOutlined, FileTextOutlined } from "@ant-design/icons";
import { Button, Card, Descriptions, Tag } from "antd";
import Link from "next/link";

import { formatDateTime } from "@/shared/libs/format.lib";

import { DOCUMENT_KIND_META, OUTGOING_STATUS_META } from "../documents.constant";
import type { RequestOutgoing } from "../documents.query";

export function RequestDocumentCard({ document }: { document: RequestOutgoing }) {
  const status = OUTGOING_STATUS_META[document.status];
  const pdf = `/api/documents/${document.id}/pdf`;
  return (
    <Card
      size="small"
      data-testid="request-document"
      title={
        <span>
          <FileTextOutlined className="mr-2" />
          Văn bản đầu ra
        </span>
      }
      extra={<Tag color={status.color}>{status.label}</Tag>}
    >
      <Descriptions
        size="small"
        column={1}
        items={[
          { key: "kind", label: "Loại", children: DOCUMENT_KIND_META[document.kind].label },
          { key: "subject", label: "Trích yếu", children: document.subject },
          { key: "symbol", label: "Số, ký hiệu", children: document.symbol ?? "Chưa cấp số" },
          { key: "signer", label: "Người ký", children: `${document.signerName} (${document.signerTitle})` },
          ...(document.signedAt ? [{ key: "signed", label: "Ký lúc", children: formatDateTime(document.signedAt) }] : []),
          ...(document.issuedAt ? [{ key: "issued", label: "Ban hành", children: formatDateTime(document.issuedAt) }] : []),
        ]}
      />
      {document.canOpen ? (
        <div className="mt-3 flex flex-wrap gap-2" data-print-hidden>
          {document.currentVersion > 0 && (
            <>
              <a href={pdf} target="_blank" rel="noreferrer">
                <Button size="small" icon={<EyeOutlined />}>
                  Xem PDF
                </Button>
              </a>
              <a href={`${pdf}?download=1`}>
                <Button size="small" icon={<DownloadOutlined />}>
                  Tải về
                </Button>
              </a>
            </>
          )}
          <Link href={`/workspace/documents/outgoing/${document.id}`}>
            <Button size="small" type="link">
              Mở văn bản
            </Button>
          </Link>
        </div>
      ) : (
        <div className="mt-2 text-xs text-black/45">Bạn không thuộc danh sách được xem nội dung văn bản này.</div>
      )}
    </Card>
  );
}
