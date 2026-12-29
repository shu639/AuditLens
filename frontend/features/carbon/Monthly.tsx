import { useState, type ReactNode } from "react";
import { ArrowUpRight, ChevronRight, FileSearch, Rows3 } from "lucide-react";
import "./monthly.css";

type Month = {
  month: string;
  row: number | null;
  status: string;
  issues: { code: string; label: string; action: string; blocking: boolean }[];
};
type Source = {
  id: string;
  title: string;
  origin: string;
  year: string;
  yearOrigin: string;
  refs: number[];
};
type Row = {
  month: string;
  row: number;
  sheet: string;
  method: string;
  boundary: string;
  power: string;
  output: string;
  electric: string;
  factor: string;
  calc?: string;
  diff?: string;
  sourceId?: string;
  source: string;
  factorYear?: string;
  note: string;
};
type Coverage = {
  year: string;
  supplied: number;
  aligned: number;
  excluded: number;
  calculated: number;
  eligible: number;
  compared: number;
  pending: number;
  months: Month[];
  sources: Source[];
  disabled: number[];
  factorRef: number | null;
};

export function OriginalMonth({ row }: { row: Row }) {
  return (
    <section className="month-original" aria-label="台账原填信息">
      <b>
        原表填报　{row.sheet} · 第 {row.row} 行
      </b>
      <dl>
        <dt>因子来源</dt>
        <dd>{row.source || "未填"}</dd>
        <dt>因子适用年度</dt>
        <dd>{row.factorYear || "未填"}</dd>
        <dt>核算方法</dt>
        <dd>{row.method || "未填"}</dd>
        <dt>组织边界</dt>
        <dd>{row.boundary || "未填"}</dd>
        <dt>备注</dt>
        <dd>{row.note || "未填"}</dd>
      </dl>
      <small>此处仅展示台账中的字段。复算采用的计划信息见「月度核查」。</small>
    </section>
  );
}

export function CoverageLink({
  coverage: c,
  open,
}: {
  coverage: Coverage;
  open: () => void;
}) {
  return (
    <button className="month-summary" onClick={open}>
      <span>
        <b>月度证据</b>
        <small>
          {c.year} 年 · 台账 {c.supplied}/12
        </small>
      </span>
      <span className="month-meter" aria-hidden="true">
        {c.months.map((m) => (
          <i
            key={m.month}
            className={m.status === "可复算" ? "available" : ""}
          />
        ))}
      </span>
      <span>
        {c.disabled.includes(10) ? "已排除复算" : c.eligible + "/12 可复算"}
      </span>
      <ChevronRight size={16} />
    </button>
  );
}

function number(value?: string) {
  if (value === undefined || value === "") return "—";
  // Preserve the representation from the Decimal calculation for review.
  const [whole, fractional] = value.split(".");
  if (/e/i.test(value)) return value;
  return (
    whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",") +
    (fractional ? "." + fractional : "")
  );
}

export function Monthly({
  review,
  coverage: c,
  rows,
  chunks,
  focus,
}: {
  coverage: Coverage;
  review: (month: string) => ReactNode;
  rows: Row[];
  chunks: { page: number }[];
  focus: (x: { rows?: number[]; refs?: number[] }) => void;
}) {
  const [filter, setFilter] = useState("全部月份");
  const [current, select] = useState(
    () => c.months.find((m) => m.issues.length)?.month || c.months[0].month,
  );
  function filterMonths(value: string) {
    return c.months.filter(
      (m) =>
        value === "全部月份" ||
        (value === "待补与待核" ? m.issues.length > 0 : m.status !== "可复算"),
    );
  }
  const visible = filterMonths(filter);
  const month = visible.find((m) => m.month === current) ?? visible[0];
  const row = month && rows.find((x) => x.row === month.row);
  const source = row && c.sources.find((x) => x.id === row.sourceId);
  const paused = c.disabled.includes(10);
  function choose(next: Month) {
    select(next.month);
    focus({ rows: next.row ? [next.row] : [] });
  }
  function locate(ref: number, label: string) {
    return (
      <button key={label + ref} onClick={() => focus({ refs: [ref] })}>
        {label} P{chunks[ref].page} · E{ref + 1}
        <ArrowUpRight size={13} />
      </button>
    );
  }

  return (
    <section className="monthly" aria-label="外购电力月度证据">
      <div className="between">
        <h2>{c.year} 年外购电力</h2>
        <select
          aria-label="筛选核查月份"
          value={filter}
          onChange={(e) => {
            const value = e.target.value;
            setFilter(value);
            const options = filterMonths(value);
            if (options.length && !options.some((m) => m.month === current))
              choose(options[0]);
            else if (!options.length) focus({ rows: [] });
          }}
        >
          <option value="全部月份">全部月份 · 12</option>
          <option value="待补与待核">待补与待核 · {c.pending}</option>
          <option value="不可复算">不可复算 · {12 - c.eligible}</option>
        </select>
      </div>
      <div className="month-stats">
        {[
          ["已有台账", c.supplied],
          ["边界与方法一致", c.aligned],
          ["已复算", paused ? "—" : c.calculated],
          ["逐月对比", paused ? "—" : c.compared],
        ].map(([name, n]) => (
          <div key={name}>
            <small>{name}</small>
            <b>
              {n}
              {n !== "—" && <small> / 12</small>}
            </b>
          </div>
        ))}
      </div>
      {c.disabled.length > 0 && (
        <p>
          已排除{" "}
          {c.disabled.map((i) => "CA-" + String(i).padStart(2, "0")).join("、")}
          。仍列示复算所需资料，已排除的程序不生成发现。
        </p>
      )}
      {!c.supplied ? (
        <p>
          未提供本年度台账。可单独检查报告，不能推断任何月份的实际排放为零。
        </p>
      ) : (
        !paused &&
        c.calculated < 12 && (
          <p>
            有 {12 - c.calculated}{" "}
            个月不能复算，未据此推算全年排放。报告自身复算和各项汇总单独核对。
          </p>
        )
      )}
      {c.excluded > 0 && (
        <button className="month-all" onClick={() => focus({ rows: [] })}>
          另有 {c.excluded} 行非本年度数据，查看完整台账 <Rows3 size={14} />
        </button>
      )}
      <div className="month-grid" aria-label="选择月份">
        {visible.map((m) => (
          <button
            key={m.month}
            aria-label={m.month + " · " + m.status}
            aria-pressed={m === month}
            onClick={() => choose(m)}
          >
            <b>{m.month.slice(5)} 月</b>
            <small>
              {m.issues.length && m.status === "可复算" ? "待核对" : m.status}
            </small>
          </button>
        ))}
      </div>
      {!month ? (
        <p role="status">此筛选下没有月份。可切回全部月份查看依据。</p>
      ) : (
        <div className="month-detail">
          <div className="between">
            <h3>
              {month.month}　{month.status}
            </h3>
            {row && (
              <button onClick={() => focus({ rows: [row.row] })}>
                <Rows3 size={14} />
                {row.sheet} · 原行 {row.row}
              </button>
            )}
          </div>
          {month.issues.length > 0 && review(month.month)}
          {!row && <p>没有对应原行，台账视图保留全部记录供排查。</p>}
          {month.issues.map((item) => (
            <div className="month-task" key={item.code}>
              <b>{item.label}</b>
              <span>{item.action}</span>
            </div>
          ))}
          {row && (
            <>
              <dl>
                <dt>购入电量 · kWh</dt>
                <dd>{number(row.power)}</dd>
                <dt>排放因子 · kgCO₂e/kWh</dt>
                <dd>{number(row.factor)}</dd>
                <dt>复算值 · tCO₂e</dt>
                <dd>{number(row.calc)}</dd>
                <dt>月度披露 · tCO₂e</dt>
                <dd>{number(row.electric)}</dd>
                <dt>复算减披露 · tCO₂e</dt>
                <dd>{number(row.diff)}</dd>
              </dl>
              <small>电量 × 排放因子 ÷ 1,000。横线表示缺项或未执行。</small>
              <div className="month-source">
                <b>
                  <FileSearch size={16} />
                  因子出处 {source?.id}
                </b>
                {source ? (
                  <>
                    <div>
                      {source.title}（{source.origin}）
                    </div>
                    <div>
                      适用年度　
                      {source.year
                        ? source.year + "（" + source.yearOrigin + "）"
                        : "未提供"}
                    </div>
                    <div className="month-refs">
                      {source.refs.map((ref) => locate(ref, "原文"))}
                      {c.factorRef != null && locate(c.factorRef, "报告因子")}
                    </div>
                    {!source.refs.length && (
                      <small>
                        未匹配到对应的报告来源或适用年度原文，请核对台账及计划。
                      </small>
                    )}
                  </>
                ) : (
                  <div>未提供有效的因子来源。</div>
                )}
                <small>
                  核对口径　{row.method || "方法按计划"} ·{" "}
                  {row.boundary || "边界按计划"}
                </small>
                {row.note && <small>台账备注　{row.note}</small>}
              </div>
            </>
          )}
        </div>
      )}
      <small>
        按月统计，不代表排放量覆盖率。复算仅检查数值与所列口径，仍需核实原始因子文件和凭证。导出底稿的第
        05、07、09 表可交叉回查。
      </small>
    </section>
  );
}
