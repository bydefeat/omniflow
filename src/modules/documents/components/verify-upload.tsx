"use client";

import { InboxOutlined } from "@ant-design/icons";
import { Alert, Table, Tag, Upload } from "antd";
import { useState } from "react";

type Result = {
  sha256: string;
  matches: { version: number; label: string; verifyCode: string; symbol: string | null; latest: boolean }[];
  verification: { valid: boolean; signatures: { signerName: string; signedAt: string | null; integrityValid: boolean; chainValid: boolean; revoked: boolean }[]; problems: string[] };
};

export function VerifyUpload({ code }: { code: string }) {
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function check(file: File) {
    setLoading(true);
    setError(null);
    const data = new FormData();
    data.set("file", file);
    data.set("code", code);
    const response = await fetch("/api/documents/verify", { method: "POST", body: data });
    const body = await response.json();
    setLoading(false);
    if (!response.ok) return setError(body.error ?? "Không kiểm tra được tệp");
    setResult(body);
  }

  const match = result?.matches[0];
  return (
    <div className="space-y-3">
      <Upload.Dragger accept=".pdf" showUploadList={false} disabled={loading} beforeUpload={(file) => (check(file), false)}>
        <p className="ant-upload-drag-icon">
          <InboxOutlined />
        </p>
        <p>Kéo thả hoặc chọn tệp PDF bạn nhận được để đối chiếu với bản lưu trên hệ thống</p>
      </Upload.Dragger>
      {error && <Alert type="error" showIcon title={error} />}
      {result &&
        (match ? (
          <Alert
            type={match.latest ? "success" : "warning"}
            showIcon
            title={match.latest ? "Tệp trùng khớp với bản chính thức mới nhất" : `Tệp trùng khớp phiên bản ${match.version} (${match.label}), không phải bản mới nhất`}
            description={<span className="break-all font-mono text-xs">SHA-256: {result.sha256}</span>}
          />
        ) : (
          <Alert
            type="error"
            showIcon
            title="Tệp KHÔNG trùng với bất kỳ phiên bản nào đã đăng ký của văn bản này: tệp đã bị sửa đổi hoặc không phải văn bản này"
            description={<span className="break-all font-mono text-xs">SHA-256: {result.sha256}</span>}
          />
        ))}
      {result && (
        <Alert
          type={result.verification.valid ? "success" : "warning"}
          showIcon
          title={result.verification.valid ? `Chữ ký số hợp lệ (${result.verification.signatures.length} chữ ký)` : "Kiểm tra chữ ký số trong tệp"}
          description={
            <ul className="mb-0 pl-4">
              {result.verification.signatures.map((s, i) => (
                <li key={i}>
                  {s.signerName} {s.signedAt ? `– ${new Date(s.signedAt).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })}` : ""}: {s.integrityValid && s.chainValid && !s.revoked ? "hợp lệ" : "không hợp lệ"}
                </li>
              ))}
              {result.verification.problems.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
          }
        />
      )}
    </div>
  );
}

export function VerifyVersions({ versions }: { versions: { version: number; label: string; signed: boolean; sha256: string }[] }) {
  return (
    <Table
      rowKey="version"
      size="small"
      pagination={false}
      dataSource={versions}
      columns={[
        { title: "Bản", dataIndex: "version", width: 60 },
        { title: "Nội dung", dataIndex: "label" },
        { title: "Ký số", dataIndex: "signed", width: 80, render: (s: boolean) => (s ? <Tag color="green">Có</Tag> : <Tag>Không</Tag>) },
        { title: "SHA-256", dataIndex: "sha256", render: (h: string) => <span className="break-all font-mono text-xs">{h}</span> },
      ]}
    />
  );
}
