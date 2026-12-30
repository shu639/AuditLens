import { useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  Check,
  Download,
  Undo2,
  X,
  Zap,
} from "lucide-react";
import { sensitive } from "../assistant/plans";
import { kilograms, parseQuantity, tonnes } from "./quantity";
import { quantityLicense } from "./quantityLicense";
import {
  empty,
  example,
  factors,
  interpret,
  levels,
  missing,
  problem,
  purpose,
  reference,
  trialCsv,
  warning,
  type Assumptions,
  type Entry,
  type Estimate,
} from "./trial";
import "./trial.css";

function parameters(value: Estimate | null): Assumptions {
  return value
    ? {
        amount: value.expression,
        region: value.region,
        year: reference.year,
        method: purpose,
      }
    : empty;
}

function Source({ estimate }: { estimate: Estimate }) {
  return (
    <div className="power-source">
      <b>
        {estimate.region} · {levels[estimate.table - 1]}电力平均二氧化碳排放因子
      </b>
      <p>
        {reference.year} 年数据　{estimate.factor} {reference.unit}
      </p>
      <p>
        {reference.title} · {reference.date} 印发
      </p>
      <div>
        <a
          href={reference.pdf + "#page=" + estimate.page}
          target="_blank"
          rel="noreferrer noopener"
        >
          原表 {estimate.table} · PDF 第 {estimate.page} 页（印刷页{" "}
          {estimate.page + 2}）<ArrowUpRight size={14} />
        </a>
        <a href={reference.guidance} target="_blank" rel="noreferrer noopener">
          适用说明 <ArrowUpRight size={14} />
        </a>
      </div>
    </div>
  );
}

export function ElectricityTrial({
  initial,
  exit,
  practice,
}: {
  initial: string;
  exit: () => void;
  practice: () => void;
}) {
  const modal = useRef<HTMLDialogElement>(null);
  const [message, write] = useState("");
  const [last, said] = useState(initial);
  const [{ draft, error }, update] = useState(() => interpret(initial));
  const [history, record] = useState<Entry[]>([]);
  const [status, tell] = useState("");
  const quantity = parseQuantity(draft.amount);
  const issue = error || problem(draft, !!quantity);
  const factor = factors.find((f) => f.region === draft.region);
  const pending = !!message.trim();
  const estimate: Estimate | null =
    !pending && !issue && quantity && factor
      ? { ...factor, ...quantity, result: tonnes(quantity.kwh, factor.factor) }
      : null;
  const current = history.at(-1)?.value;
  const same =
    !!estimate &&
    current?.region === estimate.region &&
    current.expression === estimate.expression;
  const undoIds = new Set(
    history.filter((e) => e.action === "撤销").map((e) => e.target),
  );
  const stack = history
    .map((e, i) => ({ ...e, id: i + 1 }))
    .filter((e) => e.action === "确认" && !undoIds.has(e.id));
  useEffect(() => {
    const el = modal.current!;
    const trigger = document.activeElement;
    el.showModal();
    el.querySelector("input")?.focus();
    return () => {
      el.close();
      if (trigger instanceof HTMLElement) trigger.focus();
    };
  }, []);
  function change(patch: Partial<Assumptions>) {
    update({ draft: { ...draft, ...patch }, error: "" });
    tell("");
  }
  function revise(text: string) {
    if (text.length > 240) {
      write("");
      update({ draft: empty, error: "请缩短问题后重试。" });
      tell("");
      return;
    }
    if (sensitive(text.normalize("NFKC"))) {
      write("");
      update({ draft: empty, error: "请勿填写账号、密钥或个人信息。" });
      tell("");
      return;
    }
    write(text);
    tell("");
  }
  function say(text: string, prior = draft) {
    if (!text.trim()) return;
    update(interpret(text, prior));
    said(text);
    write("");
    tell("");
  }
  function clear() {
    update({ draft: empty, error: "" });
    said("");
    write("");
    tell("");
  }
  function confirm() {
    if (!estimate || same) return;
    record([...history, { action: "确认", target: 0, value: estimate }]);
    tell("已确认本次假设，可继续修改、撤销或导出。");
  }
  function undo() {
    const previous = stack.at(-2)?.value ?? null;
    const target = stack.at(-1)?.id;
    if (!target) return;
    record([...history, { action: "撤销", target, value: previous }]);
    update({ draft: parameters(previous), error: "" });
    said("");
    write("");
    tell(
      previous
        ? "已撤销上次确认，恢复到上一版。"
        : "已撤销首次确认，可重新填写。",
    );
  }
  function save() {
    if (!same) return;
    const url = URL.createObjectURL(
      new Blob([trialCsv(history)], { type: "text/csv;charset=utf-8" }),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = "模拟试算_用电排放_2023.csv";
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 30000);
    tell("已生成本机 CSV，包含确认和撤销记录，未导出对话原文。");
  }
  return (
    <dialog
      className="power-dialog"
      ref={modal}
      aria-labelledby="trial-title"
      onCancel={exit}
    >
      <header>
        <div>
          <Zap size={19} />
          <h2 id="trial-title">用电排放试算</h2>
          <small>仅在本机 · 关闭即清空</small>
        </div>
        <button aria-label="关闭用电试算" onClick={exit}>
          <X size={19} />
        </button>
      </header>
      <div className="power-prompt">
        <input
          type="text"
          autoComplete="off"
          spellCheck={false}
          aria-label="描述或修改试算条件"
          value={message}
          onChange={(e) => revise(e.target.value)}
          placeholder={
            current
              ? "例如，改成十二万度，或换成浙江"
              : "例如，2023年江苏用电十万度，排放是多少？"
          }
          onKeyDown={(e) => {
            if (
              e.key === "Enter" &&
              !e.nativeEvent.isComposing &&
              e.keyCode !== 229
            ) {
              e.preventDefault();
              say(message);
            }
          }}
        />
        <button disabled={!pending} onClick={() => say(message)}>
          更新预览
          <ArrowRight size={16} />
        </button>
      </div>
      <div className="power-shortcuts">
        <button onClick={() => say(example, empty)}>填入江苏示例</button>
        <button onClick={clear}>清空输入</button>
        {last && <span title={last}>刚才输入　{last}</span>}
      </div>
      <div className="power-grid">
        <fieldset disabled={pending}>
          <legend>核对试算条件</legend>
          <label>
            用电量与原单位
            <input
              type="text"
              aria-label="用电量与原单位"
              value={draft.amount}
              autoComplete="off"
              spellCheck={false}
              placeholder="十万度 或 100 MWh"
              onChange={(e) => {
                const v = e.target.value;
                if (v.length > 80)
                  update({
                    draft: empty,
                    error: "用电量过长，请核实后重新填写。",
                  });
                else if (sensitive(v.normalize("NFKC"))) revise(v);
                else change({ amount: v });
              }}
            />
          </label>
          <div className="power-units">
            {["度", "kWh", "MWh", "GWh"].map((u) => (
              <button
                key={u}
                onClick={() =>
                  change({
                    amount:
                      draft.amount
                        .trim()
                        .replace(
                          /(?:度电?|千瓦时|兆瓦时|吉瓦时|[kKmMgG][wW][hH])$/,
                          "",
                        )
                        .trimEnd() + u,
                  })
                }
              >
                {u}
              </button>
            ))}
            {quantity && <small>{quantity.kwh} kWh</small>}
          </div>
          <label>
            因子地域
            <select
              aria-label="因子地域"
              value={draft.region}
              onChange={(e) => change({ region: e.target.value })}
            >
              <option value="">按核算指南选择地理范围</option>
              {levels.map((level, i) => (
                <optgroup key={level} label={level}>
                  {factors
                    .filter((f) => f.table === i + 1)
                    .map((f) => (
                      <option key={f.region} value={f.region}>
                        {f.region} · {f.factor}
                      </option>
                    ))}
                </optgroup>
              ))}
            </select>
          </label>
          <div className="power-pair">
            <label>
              试算用电年度
              <select
                aria-label="试算用电年度"
                value={draft.year}
                onChange={(e) => change({ year: e.target.value })}
              >
                <option value="">请选择年度</option>
                <option value="2023">2023 年</option>
                {draft.year &&
                  draft.year !== "other" &&
                  draft.year !== "2023" && (
                    <option value={draft.year}>{draft.year} 年 · 待核</option>
                  )}
                <option value="other">其他年度</option>
              </select>
            </label>
            <label>
              核算方法
              <select
                aria-label="核算方法"
                value={draft.method}
                onChange={(e) => change({ method: e.target.value })}
              >
                <option value="">请选择方法</option>
                {[purpose, "市场法", "产品碳足迹"].map((m) => (
                  <option key={m}>{m}</option>
                ))}
              </select>
            </label>
          </div>
          <small>
            按用电地点核算间接
            CO₂。须另核项目是否允许采用这一年度和地域的平均因子。
          </small>
        </fieldset>
        <section
          className="power-preview"
          aria-label="试算预览"
          aria-live="polite"
        >
          <small>
            {same ? "已确认" : "预览"}　·　{warning}
          </small>
          {estimate ? (
            <>
              <div className="power-result">
                <strong>{estimate.result}</strong> tCO₂{" "}
                <small>
                  　折合 {kilograms(estimate.kwh, estimate.factor)} kgCO₂
                </small>
              </div>
              <p className="power-math">
                {estimate.kwh} kWh × {estimate.factor} kgCO₂/kWh ÷ 1000
              </p>
              <Source estimate={estimate} />
            </>
          ) : (
            <div className="power-help">
              <b>
                {pending
                  ? "这句话还未应用"
                  : error ||
                      (draft.year && draft.year !== "2023") ||
                      (draft.method && draft.method !== purpose)
                    ? "需要人工核实"
                    : "还需补充"}
              </b>
              <p>{pending ? "按回车更新预览，或清空这句话再点选。" : issue}</p>
              {!pending && !error && !draft.method && (
                <button
                  className="outline"
                  onClick={() => change({ method: purpose })}
                >
                  选择地点法
                </button>
              )}
              {!pending && /碳足迹/.test(issue) && (
                <a
                  href={reference.product}
                  target="_blank"
                  rel="noreferrer noopener"
                >
                  2024 产品因子原表 · 0.5777 kgCO₂e/kWh{" "}
                  <ArrowUpRight size={14} />
                </a>
              )}
            </div>
          )}
          <small>{missing}</small>
        </section>
      </div>
      <div className="power-actions">
        <span role="status">
          {status ||
            (current && !same
              ? "修改尚未确认，不能导出。"
              : "不写入项目，不向模型发送内容。")}
        </span>
        <button
          className="outline"
          disabled={!stack.length || pending}
          onClick={undo}
        >
          <Undo2 size={15} />
          撤销确认
        </button>
        <button className="outline" disabled={!same} onClick={save}>
          <Download size={15} />
          导出试算单
        </button>
        <button
          className="primary"
          disabled={!estimate || same}
          onClick={confirm}
        >
          <Check size={16} />
          {same ? "已确认" : current ? "确认修改" : "确认试算"}
        </button>
      </div>
      {history.length > 0 && (
        <details className="power-log">
          <summary>操作记录 · {history.length} 条</summary>
          <ol>
            {history.map(({ action, value: v, target }, i) => (
              <li key={i}>
                {i + 1}. {action}
                {target ? "第 " + target + " 条，恢复到" : ""}　
                {v
                  ? v.region +
                    " · " +
                    v.expression +
                    " × " +
                    v.factor +
                    "（按 kWh 换算）→ " +
                    v.result +
                    " tCO₂"
                  : "无已确认值"}
              </li>
            ))}
          </ol>
        </details>
      )}
      <footer>
        <details>
          <summary>来源、限制与开源许可</summary>
          <p>
            输入法听写由系统提供。本页不采集语音。试算限单笔、非负、最多六位小数。来源链接仅在点击时访问。导出保留校验后的电量表达、单位和操作记录。
          </p>
          <a href={reference.notice} target="_blank" rel="noreferrer noopener">
            {reference.title}
            <ArrowUpRight size={14} />
          </a>
          <pre>{quantityLicense}</pre>
        </details>
        <button onClick={practice}>
          用模拟报告练习核查 <ArrowRight size={14} />
        </button>
      </footer>
    </dialog>
  );
}
