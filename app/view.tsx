"use client";
import { useEffect, useRef, useState } from "react";
export function Pdf({ data, index }: { data: any; index: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [page, setPage] = useState(1),
    [pages, count] = useState(0),
    [error, err] = useState(false);
  const c = data.chunks[index];
  useEffect(() => setPage(c?.page || 1), [index, c]);
  useEffect(() => {
    let stop = false,
      task: any;
    async function paint() {
      const pdf = await import("pdfjs-dist");
      if (stop) return;
      pdf.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
      task = pdf.getDocument({
        url:
          (data.hashes ? "/api/carbon/original?id=" : "/api/pdf?id=") + data.id,
        cMapUrl: "/cmaps/",
        cMapPacked: true,
        isEvalSupported: false,
      });
      const doc = await task.promise;
      if (stop) return;
      count(doc.numPages);
      const p = await doc.getPage(page);
      if (stop) return;
      const vp = p.getViewport({ scale: 1.8 }),
        canvas = ref.current!;
      canvas.width = vp.width;
      canvas.height = vp.height;
      const ctx = canvas.getContext("2d")!;
      await p.render({ canvas, canvasContext: ctx, viewport: vp }).promise;
      if (!stop && c?.page === page) {
        const [x, y, r, b] = c.box;
        ctx.fillStyle = "#ffbf2255";
        ctx.fillRect(x * 1.8, y * 1.8, (r - x) * 1.8, (b - y) * 1.8);
        canvas.parentElement!.scrollTop = Math.max(
          0,
          (y * canvas.clientWidth) / (vp.width / 1.8) - 110,
        );
      }
    }
    paint().catch(() => {
      if (!stop) err(true);
    });
    return () => {
      stop = true;
      task?.destroy();
    };
  }, [page, c, data.id]);
  return (
    <>
      <div className="pager">
        <button disabled={page === 1} onClick={() => setPage(page - 1)}>
          上一页
        </button>
        {page} / {pages || "…"}
        <button disabled={page >= pages} onClick={() => setPage(page + 1)}>
          下一页
        </button>
      </div>
      <div className="paper">
        {error && "预览失败，请重新打开案例"}
        <canvas ref={ref} />
      </div>
      {c && (
        <p className="quote">
          第 {c.page} 页 · {c.text}
        </p>
      )}
    </>
  );
}

export function Chart({ result }: { result: any }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let chart: any,
      stop = false;
    const resize = () => chart?.resize();
    import("echarts").then((e) => {
      if (stop) return;
      chart = e.init(ref.current!);
      const dates = result.rows
        .filter((x: any) => !x.why)
        .sort((a: any, b: any) => a.day.localeCompare(b.day));
      let sum = 0;
      chart.setOption({
        tooltip: { trigger: "axis" },
        grid: { left: 65, right: 24, top: 20, bottom: 30 },
        xAxis: { type: "category", data: dates.map((r: any) => r.day) },
        yAxis: {
          type: "value",
          axisLabel: { formatter: (v: number) => v / 10000 + "万" },
        },
        series: [
          {
            name: "累计净付款",
            type: "line",
            color: "#078575",
            areaStyle: { opacity: 0.09 },
            data: dates.map((r: any) => +(sum += Number(r.net)).toFixed(2)),
          },
          {
            name: "合同总额",
            type: "line",
            symbol: "none",
            color: "#df9237",
            lineStyle: { type: "dashed" },
            data: dates.map(() =>
              result.summary.reduce(
                (a: number, s: any) => a + Number(s.cap),
                0,
              ),
            ),
          },
        ],
      });
      window.addEventListener("resize", resize);
    });
    return () => {
      stop = true;
      window.removeEventListener("resize", resize);
      chart?.dispose();
    };
  }, [result]);
  return <div ref={ref} style={{ height: 177 }} />;
}
