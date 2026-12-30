import { useEffect, useRef, useState } from "react";
import { ArrowRight, Check, Download, Gauge, Undo2, X } from "lucide-react";
import { sensitive } from "../assistant/plans";
import {
  checkMeter,
  meterExample,
  meterWarning,
  meterRows,
  periodError,
  followUp,
  boundary,
  type MeterEntry,
} from "./meter";
import { blankMeter, readMeter, type MeterInput } from "./meterWords";
import { meterLicense } from "./meterLicense";
import { parseQuantity } from "./quantity";
import { practiceCsv } from "./trial";
import { activeRecords, saveCsv } from "./records";
import "./trial.css";
import "./meter.css";

const exceptions = {
  period: "账期不同，不能核对。请取得同期抄表记录与账单。",
  boundary: "表号或计量边界不同，先核对表号、分表归属与结算计量点。",
  reset: "换表、倒转或回卷需先取得交接表底，分段核实。",
  scale: "请查倍率记录和账单口径，避免重复折算。",
};

export function MeterCheck({
  initial,
  exit,
}: {
  initial: string;
  exit: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [prompt, type] = useState("");
  const [last, setLast] = useState(initial);
  const [{ draft, error }, set] = useState(() => readMeter(initial));
  const [basis, choose] = useState("");
  const [history, log] = useState<MeterEntry[]>([]);
  const [note, tell] = useState("");
  useEffect(() => {
    const el = dialog.current!;
    const trigger = document.activeElement;
    el.showModal();
    el.querySelector("input")?.focus();
    return () => {
      el.close();
      if (trigger instanceof HTMLElement) trigger.focus();
    };
  }, []);
  const stack = activeRecords(history);
  const verified = history.at(-1)?.value;
  const pending = !!prompt.trim();
  const invalidPeriod = !!periodError(draft);
  const checked = checkMeter(draft, basis === "ok", parseQuantity);
  const exception = exceptions[basis as keyof typeof exceptions];
  const issue = pending
    ? "请先应用这句话，或清空输入框后点选。"
    : error || exception || checked.error;
  const value = issue ? null : checked.value;
  const same =
    !!value &&
    !!verified &&
    (Object.keys(blankMeter) as (keyof MeterInput)[]).every(
      (k) => value.input[k] === verified.input[k],
    );
  function reset(text: string, prior: MeterInput = blankMeter) {
    set(readMeter(text, prior));
    choose("");
    type("");
    setLast(text);
    tell("");
  }
  function safe(text: string, max: number) {
    const tooLong = text.length > max;
    if (!tooLong && !sensitive(text.normalize("NFKC"))) return true;
    reset("");
    set({
      draft: blankMeter,
      error: tooLong
        ? "输入过长，请缩短后重试。"
        : "请勿填写账号、密钥或个人信息。",
    });
    return false;
  }
  function field(key: keyof MeterInput, label: string, example: string) {
    return (
      <label>
        {label}
        <input
          type="text"
          autoComplete="off"
          spellCheck={false}
          aria-label={label}
          placeholder={example}
          value={draft[key]}
          onChange={(e) => {
            const s = e.target.value;
            if (!safe(s, 80)) return;
            set({ draft: { ...draft, [key]: s }, error: "" });
            choose("");
            tell("");
            setLast("");
          }}
        />
      </label>
    );
  }
  function confirm() {
    if (!value || same) return;
    log([...history, { action: "确认", target: 0, value }]);
    tell("已记录本次模拟核对，可修改、撤销或导出。");
  }
  function undo() {
    const target = stack.at(-1)?.id;
    if (!target || pending) return;
    const previous = stack.at(-2)?.value ?? null;
    log([...history, { action: "撤销", target, value: previous }]);
    set({ draft: previous?.input ?? blankMeter, error: "" });
    choose(previous ? "ok" : "");
    setLast("");
    type("");
    tell(previous ? "已撤销，恢复上一版。" : "已撤销首次确认。");
  }
  function save() {
    if (!same) return;
    saveCsv("模拟核对_抄表与账单.csv", practiceCsv(meterRows(history)));
    tell("已导出操作记录和核对依据，不含提问原文。");
  }
  return (
    <dialog
      className="power-dialog meter-dialog"
      aria-labelledby="meter-title"
      ref={dialog}
      onCancel={exit}
    >
      <header>
        <div>
          <Gauge size={20} />
          <h2 id="meter-title">电表与账单核对</h2>
          <small>仅在本机 · 关闭即清空</small>
        </div>
        <button aria-label="关闭电表核对" onClick={exit}>
          <X size={19} />
        </button>
      </header>
      <div className="power-prompt">
        <input
          type="text"
          aria-label="描述或修改抄表数据"
          value={prompt}
          autoComplete="off"
          spellCheck={false}
          placeholder={verified ? "例如，账单改成100 MWh" : meterExample}
          onChange={(e) => {
            if (safe(e.target.value, 240)) {
              type(e.target.value);
              tell("");
            }
          }}
          onKeyDown={(e) => {
            if (
              e.key === "Enter" &&
              !e.nativeEvent.isComposing &&
              e.keyCode !== 229
            ) {
              e.preventDefault();
              if (pending) reset(prompt, draft);
            }
          }}
        />
        <button disabled={!pending} onClick={() => reset(prompt, draft)}>
          更新预览 <ArrowRight size={16} />
        </button>
      </div>
      <div className="power-shortcuts">
        <button onClick={() => reset(meterExample)}>填入抄表示例</button>
        <button onClick={() => reset("")}>清空输入</button>
        {last && <span title={last}>刚才输入　{last}</span>}
      </div>
      <div className="power-grid">
        <fieldset disabled={pending}>
          <legend>核对读数与期间</legend>
          <div className="meter-inputs">
            {field("start", "起始表底 kWh", "如 1000")}
            {field("end", "截止表底 kWh", "如 2250")}
            {field("multiplier", "倍率", "直读表请明确填 1")}
            {field("bill", "账单电量与单位", "如 98 MWh")}
          </div>
          <p>按用电起止日对照，非开票日。可全部留空后人工确认。</p>
          <div className="meter-inputs">
            {field("meterFrom", "计量开始", "YYYY-MM-DD")}
            {field("meterTo", "计量结束", "YYYY-MM-DD")}
            {field("billFrom", "账期开始", "YYYY-MM-DD")}
            {field("billTo", "账期结束", "YYYY-MM-DD")}
          </div>
        </fieldset>
        <section
          className="power-preview"
          aria-label="电量复算预览"
          aria-live="polite"
        >
          <small>
            {same ? "已确认" : "预览"}　·　{meterWarning}
          </small>
          {value ? (
            <div className="meter-result">
              <div className="power-result">
                <strong>
                  {value.direction === "多"
                    ? "+"
                    : value.direction === "少"
                      ? "−"
                      : ""}
                  {value.difference}
                </strong>{" "}
                kWh
              </div>
              <b>
                {value.direction === "相等"
                  ? "可比条件下电量一致"
                  : "复算比账单" +
                    value.direction +
                    " " +
                    value.difference +
                    " kWh"}
              </b>
              <p>
                复算　({value.input.end} − {value.input.start}) ×{" "}
                {value.input.multiplier} = {value.measured} kWh
              </p>
              <p>
                账单　{value.input.bill} = {value.billed} kWh
              </p>
              <small>{value.period} · 差额为复算减账单</small>
            </div>
          ) : (
            <div className="power-help">
              <b>
                {error || exception || checked.error.includes("账期不同")
                  ? "需核实后再比较"
                  : "还需补充"}
              </b>
              <p>{issue}</p>
            </div>
          )}
          <div className="meter-basis">
            <label htmlFor="meter-basis">人工核对前提</label>
            <p>{boundary}</p>
            <select
              disabled={pending || !!error || invalidPeriod}
              value={basis}
              id="meter-basis"
              onChange={(e) => {
                choose(e.target.value);
                tell("");
              }}
            >
              <option value="">
                {invalidPeriod ? "请先核实两边起止日" : "请核实以上条件"}
              </option>
              <option value="ok">已核实，满足全部条件</option>
              <option value="period">账期不同</option>
              <option value="boundary">不同表或边界不一致</option>
              <option value="reset">换表、倒转或回卷</option>
              <option value="scale">倍率不明或疑似重复折算</option>
            </select>
            <small>{followUp}</small>
          </div>
        </section>
      </div>
      <div className="power-actions">
        <span role="status">
          {note ||
            (verified && !same
              ? "修改未确认，当前不可导出。"
              : "差额仅供追查，不代入排放或正式项目。")}
        </span>
        <button
          className="outline"
          disabled={pending || !stack.length}
          onClick={undo}
        >
          <Undo2 size={15} />
          撤销确认
        </button>
        <button className="outline" disabled={!same} onClick={save}>
          <Download size={15} />
          导出核对单
        </button>
        <button className="primary" disabled={!value || same} onClick={confirm}>
          <Check size={16} />
          {same ? "已确认" : verified ? "确认修改" : "确认核对"}
        </button>
      </div>
      {history.length > 0 && (
        <details className="power-log">
          <summary>操作记录 · {history.length} 条</summary>
          <ol>
            {history.map(({ value: v, target, action }, i) => (
              <li key={i}>
                {i + 1}. {action}
                {target ? "第 " + target + " 条，恢复到" : ""}　
                {v
                  ? v.measured +
                    " kWh 对 " +
                    v.input.bill +
                    " · " +
                    (v.direction === "相等"
                      ? "相等"
                      : v.direction + " " + v.difference + " kWh") +
                    " · " +
                    v.period
                  : "无已确认值"}
              </li>
            ))}
          </ol>
        </details>
      )}
      <footer>
        <details>
          <summary>适用范围与开源许可</summary>
          <p>
            单表单期间。起止表底与倍率须使用普通数字，小数最多 6
            位。账单请带电量单位，金额不能替代电量。计量位置不同或存在损耗分摊时，先查合同及计费依据。手动输入日期不会证明证据真实。
          </p>
          <a
            href="https://zfxxgk.ndrc.gov.cn/web/iteminfo.jsp?id=20347"
            target="_blank"
            rel="noopener noreferrer"
          >
            《供电营业规则》第 77、83–85 条 · 另核适用期间
          </a>
          <pre>{meterLicense}</pre>
        </details>
      </footer>
    </dialog>
  );
}
