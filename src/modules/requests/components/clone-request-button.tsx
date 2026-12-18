"use client";

import { CopyOutlined } from "@ant-design/icons";
import { App, Button } from "antd";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { cloneRequest } from "../requests.action";

export function CloneRequestButton({ requestId }: { requestId: string }) {
  const router = useRouter();
  const { message } = App.useApp();
  const [loading, setLoading] = useState(false);

  async function clone() {
    setLoading(true);
    const [created, error] = await cloneRequest({ requestId });
    setLoading(false);
    if (error) return message.error(error.message);
    message.success("Đã tạo bản nháp mới từ đơn này");
    router.push(`/workspace/requests/${created.id}/edit`);
  }

  return (
    <Button icon={<CopyOutlined />} loading={loading} onClick={clone}>
      Nhân bản thành đơn mới
    </Button>
  );
}
