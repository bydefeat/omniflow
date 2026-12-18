"use client";

import { Alert, Button, Select, Space, Spin, Typography } from "antd";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { type PointerEvent as ReactPointerEvent, useEffect, useRef, useState } from "react";

export type Placement = { page: number; rect: [number, number, number, number] };

type Props = {
  fileUrl: string;
  expectedSha256: string;
  boxSize: { width: number; height: number };
  onChange: (placement: Placement | null) => void;
  onVerified: (sha256: string | null) => void;
};

type PageInfo = { width: number; height: number };

const PREVIEW_WIDTH = 720;
const EDGE = 36;

async function sha256Hex(data: ArrayBuffer) {
  const digest = await crypto.subtle.digest("SHA-256", data);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export function PdfPlacement({ fileUrl, expectedSha256, boxSize, onChange, onVerified }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pageIndex, setPageIndex] = useState(0);
  const [page, setPage] = useState<PageInfo | null>(null);
  const [box, setBox] = useState<{ x: number; y: number; width: number; height: number } | null>(null);
  const drag = useRef<{ mode: "move" | "resize"; startX: number; startY: number; origin: NonNullable<typeof box> } | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const response = await fetch(fileUrl, { cache: "no-store" });
        if (!response.ok) throw new Error("Không tải được tệp PDF");
        const bytes = await response.arrayBuffer();
        const hash = await sha256Hex(bytes);
        if (cancelled) return;
        onVerified(hash === expectedSha256 ? hash : null);
        if (hash !== expectedSha256) {
          setError("Tệp tải về không khớp mã SHA-256 của phiên bản hiện tại. Vui lòng tải lại trang.");
          return;
        }
        const pdfjs = await import("pdfjs-dist");
        pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
        const loaded = await pdfjs.getDocument({ data: new Uint8Array(bytes) }).promise;
        if (cancelled) return;
        setDoc(loaded);
        setPageIndex(loaded.numPages - 1);
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : "Không hiển thị được tệp PDF");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [fileUrl, expectedSha256, onVerified]);

  useEffect(() => {
    if (!doc || !canvasRef.current) return;
    let cancelled = false;
    let task: { cancel: () => void; promise: Promise<void> } | undefined;
    (async () => {
      const pdfPage = await doc.getPage(pageIndex + 1);
      const base = pdfPage.getViewport({ scale: 1 });
      const scale = PREVIEW_WIDTH / base.width;
      const viewport = pdfPage.getViewport({ scale: scale * window.devicePixelRatio });
      const canvas = canvasRef.current!;
      canvas.width = viewport.width;
      canvas.height = viewport.height;
      canvas.style.width = `${PREVIEW_WIDTH}px`;
      canvas.style.height = `${base.height * scale}px`;
      task = pdfPage.render({ canvas, viewport });
      await task.promise.catch(() => undefined);
      if (!cancelled) setPage({ width: base.width, height: base.height });
    })();
    return () => {
      cancelled = true;
      task?.cancel();
    };
  }, [doc, pageIndex]);

  const scale = page ? PREVIEW_WIDTH / page.width : 1;

  useEffect(() => {
    if (!page || !box) return onChange(null);
    onChange({
      page: pageIndex,
      rect: [
        Math.round(box.x * 100) / 100,
        Math.round((page.height - box.y - box.height) * 100) / 100,
        Math.round(box.width * 100) / 100,
        Math.round(box.height * 100) / 100,
      ],
    });
  }, [box, page, pageIndex, onChange]);

  function preset(kind: "last-right" | "last-left" | "first-top-right") {
    if (!doc) return;
    const target = kind === "first-top-right" ? 0 : doc.numPages - 1;
    setPageIndex(target);
    const width = page?.width ?? 595.28;
    const height = page?.height ?? 841.89;
    const x = kind === "last-left" ? EDGE + 20 : width - EDGE - boxSize.width;
    const y = kind === "first-top-right" ? EDGE : height - EDGE - boxSize.height - 40;
    setBox({ x, y, ...boxSize });
  }

  function clamp(next: NonNullable<typeof box>) {
    if (!page) return next;
    const width = Math.min(Math.max(next.width, 80), page.width);
    const height = Math.min(Math.max(next.height, 40), page.height);
    return {
      width,
      height,
      x: Math.min(Math.max(next.x, 0), page.width - width),
      y: Math.min(Math.max(next.y, 0), page.height - height),
    };
  }

  function startDrag(mode: "move" | "resize", event: ReactPointerEvent) {
    if (!box) return;
    event.stopPropagation();
    (event.target as HTMLElement).setPointerCapture(event.pointerId);
    drag.current = { mode, startX: event.clientX, startY: event.clientY, origin: box };
  }

  function moveDrag(event: ReactPointerEvent) {
    const state = drag.current;
    if (!state) return;
    const dx = (event.clientX - state.startX) / scale;
    const dy = (event.clientY - state.startY) / scale;
    setBox(
      clamp(
        state.mode === "move"
          ? { ...state.origin, x: state.origin.x + dx, y: state.origin.y + dy }
          : { ...state.origin, width: state.origin.width + dx, height: state.origin.height + dy },
      ),
    );
  }

  function placeAt(event: ReactPointerEvent<HTMLDivElement>) {
    if (!page || drag.current) return;
    const bounds = event.currentTarget.getBoundingClientRect();
    const x = (event.clientX - bounds.left) / scale - boxSize.width / 2;
    const y = (event.clientY - bounds.top) / scale - boxSize.height / 2;
    setBox(clamp({ x, y, ...boxSize }));
  }

  if (error) return <Alert type="error" showIcon message={error} />;

  return (
    <Space orientation="vertical" className="w-full">
      <Space wrap>
        <Select
          value={pageIndex}
          style={{ width: 140 }}
          disabled={!doc}
          onChange={(value) => {
            setPageIndex(value);
            setBox(null);
          }}
          options={Array.from({ length: doc?.numPages ?? 0 }, (_, i) => ({ value: i, label: `Trang ${i + 1}` }))}
        />
        <Button onClick={() => preset("last-right")} disabled={!doc}>
          Cuối trang cuối, bên phải
        </Button>
        <Button onClick={() => preset("last-left")} disabled={!doc}>
          Cuối trang cuối, bên trái
        </Button>
        <Button onClick={() => preset("first-top-right")} disabled={!doc}>
          Góc trên phải trang đầu
        </Button>
      </Space>
      <Typography.Text type="secondary" className="text-xs">
        Bấm vào trang để đặt ô chữ ký, kéo để di chuyển, kéo góc dưới phải để đổi kích thước.
      </Typography.Text>
      <div className="max-w-full overflow-auto rounded border border-gray-200 bg-gray-100 p-2">
        <div
          className="relative cursor-crosshair select-none"
          style={{ width: PREVIEW_WIDTH }}
          onPointerDown={placeAt}
          onPointerMove={moveDrag}
          onPointerUp={() => (drag.current = null)}
        >
          {!page && (
            <div className="flex h-96 items-center justify-center">
              <Spin />
            </div>
          )}
          <canvas ref={canvasRef} className="block bg-white shadow" />
          {box && page && (
            <div
              className="absolute cursor-move border-2 border-blue-600 bg-blue-500/15"
              style={{ left: box.x * scale, top: box.y * scale, width: box.width * scale, height: box.height * scale }}
              onPointerDown={(e) => startDrag("move", e)}
            >
              <span className="absolute left-1 top-0.5 text-xs font-medium text-blue-800">Chữ ký</span>
              <span
                className="absolute -bottom-1.5 -right-1.5 h-3 w-3 cursor-nwse-resize rounded-sm bg-blue-600"
                onPointerDown={(e) => startDrag("resize", e)}
              />
            </div>
          )}
        </div>
      </div>
    </Space>
  );
}
