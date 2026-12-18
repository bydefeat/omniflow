"use client";

import { PaperClipOutlined, SendOutlined } from "@ant-design/icons";
import { App, Button, Card, Input, Select, Tag } from "antd";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { ATTACHMENT_ACCEPT, formatFileSize } from "@/modules/requests/requests.service";
import { formatDateTime } from "@/shared/libs/format.lib";

import { addComment, answerConsultation, setFollowers } from "../approvals.action";
import type { RequestDiscussion as DiscussionData, listMyOpenConsultations } from "../approvals.query";

type UserOption = { id: string; name: string; employeeCode: string };

type Props = {
  requestId: string;
  discussion: DiscussionData;
  openConsultations?: Awaited<ReturnType<typeof listMyOpenConsultations>>;
  users?: UserOption[];
  canEditFollowers?: boolean;
  canComment?: boolean;
};

function ConsultAnswer({ consultation }: { consultation: { id: string; question: string; createdAt: Date } }) {
  const router = useRouter();
  const { message } = App.useApp();
  const [answer, setAnswer] = useState("");
  const [loading, setLoading] = useState(false);

  async function send() {
    setLoading(true);
    const [, error] = await answerConsultation({ consultationId: consultation.id, answer });
    setLoading(false);
    if (error) return message.error(error.message);
    message.success("Đã gửi ý kiến");
    router.refresh();
  }

  return (
    <div className="space-y-2 rounded-md border border-blue-200 bg-blue-50 p-3">
      <div className="text-sm font-medium">Bạn được xin ý kiến · {formatDateTime(consultation.createdAt)}</div>
      <div className="text-sm">{consultation.question}</div>
      <Input.TextArea rows={3} maxLength={2000} value={answer} onChange={(e) => setAnswer(e.target.value)} />
      <Button type="primary" loading={loading} disabled={!answer.trim()} onClick={send}>
        Gửi ý kiến
      </Button>
    </div>
  );
}

export function RequestDiscussion({ requestId, discussion, openConsultations = [], users = [], canEditFollowers, canComment = true }: Props) {
  const router = useRouter();
  const { message } = App.useApp();
  const [body, setBody] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [sending, setSending] = useState(false);
  const [followerIds, setFollowerIds] = useState(discussion.followers.map((f) => f.id));
  const [savingFollowers, setSavingFollowers] = useState(false);

  async function send() {
    const form = new FormData();
    form.set("requestId", requestId);
    form.set("body", body);
    if (file) form.set("file", file);
    setSending(true);
    const [, error] = await addComment(form);
    setSending(false);
    if (error) return message.error(error.message);
    setBody("");
    setFile(null);
    router.refresh();
  }

  async function saveFollowers() {
    setSavingFollowers(true);
    const [, error] = await setFollowers({ requestId, userIds: followerIds });
    setSavingFollowers(false);
    if (error) return message.error(error.message);
    message.success("Đã cập nhật người theo dõi");
    router.refresh();
  }

  return (
    <Card title="Trao đổi">
      <div className="space-y-4">
        {openConsultations.map((c) => (
          <ConsultAnswer key={c.id} consultation={c} />
        ))}
        <div>
          <div className="mb-1 text-xs text-black/45">Người theo dõi</div>
          {canEditFollowers ? (
            <div className="flex gap-2">
              <Select
                mode="multiple"
                className="flex-1"
                maxCount={20}
                optionFilterProp="label"
                value={followerIds}
                onChange={setFollowerIds}
                options={users.map((u) => ({ value: u.id, label: `${u.name} (${u.employeeCode})` }))}
              />
              <Button loading={savingFollowers} onClick={saveFollowers}>
                Lưu
              </Button>
            </div>
          ) : discussion.followers.length > 0 ? (
            discussion.followers.map((f) => <Tag key={f.id}>{f.name}</Tag>)
          ) : (
            <span className="text-sm text-black/45">Chưa có</span>
          )}
        </div>
        {discussion.comments.length === 0 && <p className="text-sm text-black/45">Chưa có trao đổi nào.</p>}
        {discussion.comments.map((c) => (
          <div key={c.id} className="text-sm">
            <div>
              <span className="font-medium">{c.authorName}</span>
              <span className="text-xs text-black/45"> · {formatDateTime(c.createdAt)}</span>
            </div>
            <div className="whitespace-pre-line">{c.body}</div>
            {c.files.map((f) => (
              <a key={f.id} href={`/api/files/${f.id}`} target="_blank" rel="noreferrer" className="block text-xs">
                <PaperClipOutlined /> {f.fileName} ({formatFileSize(f.sizeBytes)})
              </a>
            ))}
          </div>
        ))}
        {canComment && (
          <div className="space-y-2" data-print-hidden>
            <Input.TextArea
              rows={2}
              maxLength={2000}
              placeholder="Nhập trao đổi, bổ sung thông tin…"
              value={body}
              onChange={(e) => setBody(e.target.value)}
            />
            <div className="flex items-center justify-between gap-2">
              <label className="cursor-pointer text-xs text-black/60">
                <PaperClipOutlined /> {file ? file.name : "Đính kèm tệp"}
                <input
                  type="file"
                  className="hidden"
                  accept={ATTACHMENT_ACCEPT}
                  onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                />
              </label>
              <Button type="primary" icon={<SendOutlined />} loading={sending} disabled={!body.trim()} onClick={send}>
                Gửi
              </Button>
            </div>
          </div>
        )}
      </div>
    </Card>
  );
}
