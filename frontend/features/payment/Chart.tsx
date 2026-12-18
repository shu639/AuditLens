"use client";
import { useEffect, useRef } from "react";
export function Chart({ result }: { result: any }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let chart: any,
      stop = false;
    const observer = new ResizeObserver(() => chart?.resize());
    import("echarts").then((e) => {
      if (stop) return;
      chart = e.init(ref.current!);
      observer.observe(ref.current!);
      const dates = result.rows
        .filter((x: any) => !x.why)
        .sort((a: any, b: any) => a.day.localeCompare(b.day));
      let sum = 0;
      chart.setOption({
        tooltip: { trigger: "axis", confine: true },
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
            color: "#343434",
            areaStyle: { opacity: 0.09 },
            data: dates.map((r: any) => +(sum += Number(r.net)).toFixed(2)),
          },
          {
            name: "合同总额",
            type: "line",
            symbol: "none",
            color: "#888888",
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
    });
    return () => {
      stop = true;
      observer.disconnect();
      chart?.dispose();
    };
  }, [result]);
  return <div ref={ref} style={{ height: "clamp(145px,20vh,265px)" }} />;
}
