"use client";

import { Input } from "antd";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

export function GlobalSearchBox() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const current = pathname === "/workspace/search" ? (params.get("q") ?? "") : "";

  return (
    <Input.Search
      key={current}
      allowClear
      defaultValue={current}
      placeholder="Tìm đơn, văn bản, phiếu chi…"
      aria-label="Tìm kiếm toàn hệ thống"
      maxLength={100}
      onSearch={(value) => {
        const q = value.trim();
        if (q) router.push(`/workspace/search?q=${encodeURIComponent(q)}`);
      }}
    />
  );
}
