"use client";
import { useEffect, useRef, useState } from "react";
export default function Plot({ r, focus }: { r: any; focus: any }) {
  const [n, set] = useState(0),
    ref = useRef<HTMLDivElement>(null);
  const valid = r.metrics.filter((x: any) => x.enabled);
  const years = [...new Set(valid.map((x: any) => x.year))].sort();
  const names = ["排放趋势", "排放结构", "电量与产量", "复算差异"];
  useEffect(() => {
    let stop = false,
      chart: any;
    const observer = new ResizeObserver(() => chart?.resize());
    import("echarts").then((e) => {
      if (stop) return;
      chart = e.init(ref.current!);
      observer.observe(ref.current!);
      const monthly = n >= 2;
      const months = r.coverage.months;
      const cats = monthly
        ? months.map((m: { month: string }) => m.month)
        : years;
      const points = new Map<number, any>(
        r.rows.map((row: any) => [row.row, row]),
      );
      const abnormal = new Set(
        r.items.filter((x: any) => x.program >= 11).flatMap((x: any) => x.rows),
      );
      const keys = [
        ["total"],
        ["s1", "s2", "s3"],
        ["power", "output"],
        ["diff"],
      ][n];
      const names: any = {
        total: "总量 tCO₂e",
        s1: "范围一",
        s2: "范围二",
        s3: "范围三",
        power: "电量 kWh",
        output: "产量 t",
        diff: "差异 tCO₂e",
      };
      const point = (key: string, i: number) =>
        monthly
          ? points.get(months[i].row)
          : valid.find((x: any) => x.key === key && x.year === years[i]);
      const visible = (i: number) =>
        !months[i].issues.some((x: { code: string }) =>
          ["scope", "boundary", "method"].includes(x.code),
        );
      if (
        !cats.length ||
        (monthly &&
          !months.some(
            (_: unknown, i: number) =>
              visible(i) && keys.some((k) => point(k, i)?.[k]),
          ))
      ) {
        chart.setOption({
          title: {
            text: "请补充可比数据",
            left: "center",
            top: "center",
            textStyle: { fontSize: 14 },
          },
        });
        return;
      }
      chart.setOption({
        color: ["#393939", "#808080", "#b8b8b8"],
        tooltip: { trigger: "axis", confine: true },
        legend: { bottom: 0 },
        grid: { left: 12, right: 16, bottom: 40, top: 15, containLabel: true },
        xAxis: { type: "category", data: cats },
        yAxis:
          n === 2 ? [{ type: "value" }, { type: "value" }] : { type: "value" },
        series: keys.map((k, j) => ({
          name: names[k],
          type: n === 2 && j ? "line" : "bar",
          barMaxWidth: 48,
          yAxisIndex: n === 2 ? j : 0,
          data: cats.map((_: any, i: number) => {
            const x = point(k, i);
            if (!x || (monthly && (!visible(i) || !x[k]))) return null;
            return {
              value: +(monthly ? x[k] : x.value),
              itemStyle: {
                borderRadius: [4, 4, 0, 0],
                color: monthly && abnormal.has(x.row) ? "#d46b42" : undefined,
              },
            };
          }),
        })),
      });
      chart.on("click", (x: any) => {
        const v = point(keys[x.seriesIndex], x.dataIndex);
        if (v) focus(monthly ? { rows: [v.row] } : { refs: [v.ref] });
      });
    });
    return () => {
      stop = true;
      chart?.dispose();
      observer.disconnect();
    };
  }, [n, r, focus]);
  return (
    <>
      <div className="chips">
        {names.map((x, i) => (
          <button
            key={i}
            className={n === i ? "on" : ""}
            onClick={() => set(i)}
          >
            {x}
          </button>
        ))}
      </div>
      <div ref={ref} style={{ height: "clamp(165px,25vh,340px)" }} />
      <small>点击图形定位证据 · 橙红色标注异常月份 · 未提供的数值留空</small>
    </>
  );
}
