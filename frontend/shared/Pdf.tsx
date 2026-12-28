"use client";
import { scoped } from "./practice/context";
import { useEffect, useRef, useState } from "react";
import type {
  PDFDocumentProxy,
  PDFDocumentLoadingTask,
  RenderTask,
} from "pdfjs-dist";
import { Minus, Plus } from "lucide-react";

export function Pdf({
  workspace,
  data,
  index,
  jump,
}: {
  workspace: "carbon" | "payment";
  data: any;
  index: number;
  jump: number;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [doc, loaded] = useState<PDFDocumentProxy>();
  const [error, fail] = useState(false);
  const [page, go] = useState(1);
  const [zoom, setZoom] = useState(100);
  const [target, setTarget] = useState("");
  const c = data.chunks[index];
  const url = scoped(
    (workspace === "carbon" ? "/api/carbon/original?id=" : "/api/pdf?id=") +
      encodeURIComponent(data.id),
    data.practice,
  );
  const pages = doc?.numPages || 0;
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    let task: PDFDocumentLoadingTask | undefined;

    async function release() {
      const handle = task;
      task = undefined;
      try {
        await handle?.destroy();
      } catch {
        // No document or URL in the console, including on teardown failure.
        console.warn("PDF 预览资源未能正常释放");
      }
    }

    async function load() {
      // Both APIs send a bounded whole PDF. Cancelling a PDF.js URL load
      // during worker startup races the worker's own network setup (#26).
      const pdf = await import("pdfjs-dist");
      if (signal.aborted) return;
      const response = await fetch(url, {
        signal,
        cache: "no-store",
        mode: "same-origin",
      });
      if (
        !response.ok ||
        response.headers.get("content-type")?.split(";")[0] !==
          "application/pdf"
      )
        throw Error("原件不可用");
      const bytes = new Uint8Array(await response.arrayBuffer());
      if (signal.aborted) return;
      pdf.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
      task = pdf.getDocument({
        data: bytes,
        cMapUrl: "/cmaps/",
        cMapPacked: true,
        isEvalSupported: false,
      });
      const document = await task.promise;
      if (!signal.aborted) loaded(document);
    }
    const settled = load().catch(() => {
      if (!signal.aborted) fail(true);
      return release();
    });
    return () => {
      controller.abort();
      // If parsing has begun, let it settle before terminating the worker.
      // The render effect cancels its task synchronously during unmount.
      void settled.then(release);
    };
  }, [url]);

  useEffect(() => {
    go(c?.page || 1);
  }, [c, index, jump]);
  useEffect(() => {
    setTarget(String(page));
  }, [page]);
  useEffect(() => {
    if (!doc) return;
    let stop = false,
      task: RenderTask | undefined;
    async function paint(document: PDFDocumentProxy) {
      fail(false);
      const pdfPage = await document.getPage(page);
      if (stop) return;
      const el = canvas.current!;
      const area = el.parentElement!;
      const base = pdfPage.getViewport({ scale: 1 });
      const scale = Math.min(3, Math.sqrt(12e6 / (base.width * base.height)));
      const viewport = pdfPage.getViewport({ scale });
      el.width = viewport.width;
      el.height = viewport.height;
      const ctx = el.getContext("2d")!;
      task = pdfPage.render({ canvas: el, canvasContext: ctx, viewport });
      await task.promise;
      if (stop) return;
      area.scrollTo(0, 0);
      if (c?.page === page && c.box) {
        const [x, y, r, b] = c.box;
        ctx.fillStyle = "#ffbf2255";
        ctx.fillRect(x * scale, y * scale, (r - x) * scale, (b - y) * scale);
        const ratio = el.clientWidth / base.width;
        area.scrollTo(Math.max(0, x * ratio - 36), Math.max(0, y * ratio - 70));
      }
    }
    paint(doc).catch(() => {
      if (!stop) fail(true);
    });
    return () => {
      stop = true;
      task?.cancel();
    };
  }, [doc, page, c, jump]);

  function navigate() {
    const n = Number(target);
    const next = Number.isInteger(n) && n > 0 && n <= pages ? n : page;
    go(next);
    setTarget(String(next));
  }
  function zoomTo(n: number) {
    const el = canvas.current!;
    const area = el.parentElement!;
    const x = (area.scrollLeft + area.clientWidth / 2) / el.clientWidth;
    const y = (area.scrollTop + area.clientHeight / 2) / el.clientWidth;
    setZoom(n);
    requestAnimationFrame(() => {
      area.scrollTo(
        x * el.clientWidth - area.clientWidth / 2,
        y * el.clientWidth - area.clientHeight / 2,
      );
    });
  }
  return (
    <>
      <div className="pager">
        <button disabled={page <= 1} onClick={() => go(page - 1)}>
          上一页
        </button>
        <input
          aria-label="跳转到页"
          inputMode="numeric"
          value={target}
          onChange={(e) => setTarget(e.target.value)}
          onFocus={(e) => e.target.select()}
          onBlur={navigate}
          onKeyDown={(e) => {
            if (e.key === "Enter") e.currentTarget.blur();
          }}
        />
        <span>/ {pages || "…"}</span>
        <button disabled={page >= pages} onClick={() => go(page + 1)}>
          下一页
        </button>
        <button
          aria-label="缩小"
          disabled={!pages || zoom <= 75}
          onClick={() => zoomTo(zoom - 25)}
        >
          <Minus size={14} />
        </button>
        <button
          onClick={() => zoomTo(100)}
          title="恢复适合宽度"
          disabled={!pages}
        >
          {zoom}%
        </button>
        <button
          aria-label="放大"
          disabled={!pages || zoom >= 250}
          onClick={() => zoomTo(zoom + 25)}
        >
          <Plus size={14} />
        </button>
      </div>
      <div className="paper">
        {error ? (
          <p role="alert">预览失败，请下载原件查看。</p>
        ) : (
          !pages && <small>正在加载原文…</small>
        )}
        <canvas
          ref={canvas}
          hidden={error || !pages}
          style={{ width: zoom + "%" }}
        />
      </div>
      {c && (
        <p className="quote">
          {c.page !== page ? (
            <button onClick={() => go(c.page)}>
              返回证据 · 第 {c.page} 页
            </button>
          ) : (
            "第 " + c.page + " 页 · "
          )}
          {c.text}
        </p>
      )}
    </>
  );
}
