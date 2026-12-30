import {
  useContext,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import { ArrowRight, ChevronRight, MessagesSquare, X } from "lucide-react";
import { sensitive } from "../assistant/plans";
import {
  exercises,
  recommend,
  starters,
  topics,
  type Area,
  type Exercise,
} from "./catalog";
import { LaunchContext, usePractice } from "./context";
import { notices } from "./license";
import { ElectricityTrial } from "./ElectricityTrial";
import { trialIntent } from "./trial";
import { meterIntent } from "./meterWords";
import { MeterCheck } from "./MeterCheck";
import "./practice.css";

export function Launcher() {
  const launch = useContext(LaunchContext);
  const dialog = useRef<HTMLDialogElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const [question, type] = useState("");
  const [topic, filter] = useState<Area>();
  const [error, fail] = useState("");
  const [trial, showTrial] = useState(false);
  const [meter, showMeter] = useState(false);
  const isMeter = meterIntent(question);
  const direct = isMeter || trialIntent(question);
  const results = recommend(question);
  const options = topic
    ? exercises.filter((task) => task.area === topic)
    : results.length
      ? results.map((result) => result.task)
      : starters;
  function revise(value: string) {
    filter(undefined);
    if (value.length > 240) {
      type("");
      fail("请缩短问题后重试。");
      return;
    }
    if (sensitive(value.normalize("NFKC"))) {
      type("");
      fail("请只说想核对的问题，不要填写密钥或账号。");
      return;
    }
    fail("");
    type(value);
  }
  function open() {
    if (error) return;
    if (direct) {
      dialog.current?.close();
      if (isMeter) showMeter(true);
      else showTrial(true);
      return;
    }
    dialog.current?.showModal();
    search.current?.focus();
  }
  function start(task: Exercise) {
    dialog.current?.close();
    revise("");
    launch?.(task);
  }
  // cmdk 1.1.1: keep key bindings out of CJK IME composition. Only navigate
  // suggestions. Selecting an exercise requires an explicit button action.
  function navigate(e: KeyboardEvent, inside: boolean) {
    if (e.defaultPrevented || e.nativeEvent.isComposing || e.keyCode === 229)
      return;
    if (
      (!inside || (direct && e.target === search.current)) &&
      e.key === "Enter"
    ) {
      e.preventDefault();
      open();
      return;
    }
    if (!inside || !["ArrowDown", "ArrowUp", "Enter"].includes(e.key)) return;
    const items = Array.from(list.current?.querySelectorAll("button") || []);
    const current = items.indexOf(e.target as HTMLButtonElement);
    if (e.key === "Enter" && current !== -1) return;
    e.preventDefault();
    const next = e.key === "ArrowUp" ? current - 1 : current + 1;
    if (next < 0) search.current?.focus();
    else {
      const row = items[Math.min(next, items.length - 1)];
      row?.focus({ preventScroll: true });
      row?.scrollIntoView({ block: "nearest" });
    }
  }
  if (!launch) return null;
  const field = (inside: boolean) => (
    <input
      ref={inside ? search : undefined}
      type="text"
      autoComplete="off"
      spellCheck={false}
      aria-label={inside ? "修改体验问题" : "想查什么"}
      placeholder="例如，2023年江苏用电十万度，排放是多少？"
      value={question}
      onChange={(e) => revise(e.target.value)}
      onKeyDown={(e) => navigate(e, inside)}
    />
  );
  return (
    <section aria-label="无文件体验" className="try-start">
      <div className="try-line">
        <span className="try-title">
          <MessagesSquare size={20} />
          没有文件也能试
        </span>
        {field(false)}
        <button onClick={open} aria-haspopup="dialog">
          {isMeter ? "电表核对" : direct ? "用电试算" : "帮我选个练习"}{" "}
          <ArrowRight size={16} />
        </button>
      </div>
      <div className="try-examples">
        <button onClick={() => showTrial(true)} aria-haspopup="dialog">
          按用电量试算
          <ChevronRight size={13} />
        </button>
        <button onClick={() => showMeter(true)} aria-haspopup="dialog">
          核对电表和账单 <ChevronRight size={13} />
        </button>
        {starters.map((t, i) => (
          <button key={t.area} onClick={() => start(t)}>
            {["查报告差额", "查多付款", "找不平凭证", "核对银行差额"][i]}
            <ChevronRight size={13} />
          </button>
        ))}
        {error ? (
          <small role="alert">{error}</small>
        ) : (
          <small>本机处理 · 无需文件或密钥</small>
        )}
      </div>
      {meter && (
        <MeterCheck
          initial={question}
          exit={() => {
            showMeter(false);
            revise("");
          }}
        />
      )}
      {trial && (
        <ElectricityTrial
          initial={question}
          exit={() => {
            showTrial(false);
            revise("");
          }}
          practice={() => {
            showTrial(false);
            start(starters[0]);
          }}
        />
      )}
      <dialog
        ref={dialog}
        className="try-picker"
        aria-labelledby="try-heading"
        onClose={() => filter(undefined)}
      >
        <div className="between">
          <h2 id="try-heading">想体验哪项核查？</h2>
          <button
            aria-label="关闭练习选择"
            onClick={() => dialog.current?.close()}
          >
            <X size={19} />
          </button>
        </div>
        <p>
          我会准备模拟资料。你的问题只在本机选练习，输入的数字不会作为证据，也不会带入已选文件。
        </p>
        {field(true)}
        {direct && (
          <button className="outline" onClick={open}>
            {isMeter ? "按这句话核对电表" : "按这句话试算用电排放"}
          </button>
        )}
        <div className="try-tabs">
          <button aria-pressed={!topic} onClick={() => filter(undefined)}>
            推荐
          </button>
          {(Object.keys(topics) as Area[]).map((area) => (
            <button
              key={area}
              aria-pressed={topic === area}
              onClick={() => filter(area)}
            >
              {topics[area]}
            </button>
          ))}
        </div>
        <small role="status">
          {error ||
            (topic
              ? "按工作台查看全部练习"
              : !question.trim()
                ? "可以直接点选，或说说你的问题。"
                : !results.length
                  ? "暂时没找到对应场景，可以换个说法或选下面的练习。"
                  : results.length === 1
                    ? "找到一个相关练习。也可以改选其他工作台。"
                    : "找到几种可能，请选最贴近的场景。")}
        </small>
        <div
          className="try-options"
          ref={list}
          onKeyDown={(e) => navigate(e, true)}
        >
          {options.map((task) => (
            <button key={task.area + task.index} onClick={() => start(task)}>
              <span>{topics[task.area]}</span>
              <div>
                <strong>{task.question}</strong>
                <small>{task.first}</small>
              </div>
              <span>
                开始体验 <ArrowRight size={15} />
              </span>
            </button>
          ))}
        </div>
        <details>
          <summary>如何匹配与开源许可</summary>
          <p>
            只比较内置场景词。匹配顺序不代表风险或结论。可用系统输入法听写，本页不申请麦克风权限。
          </p>
          <pre>{notices}</pre>
        </details>
      </dialog>
    </section>
  );
}

export function StartExercise({
  ready,
  run,
  busy,
}: {
  ready: boolean;
  run: (n: number) => void;
  busy?: boolean;
}) {
  const practice = usePractice()!;
  const started = useRef(false);
  useEffect(() => {
    if (!ready || started.current || busy) return;
    started.current = true;
    run(practice.task.index);
  }, [ready, run, practice, busy]);
  return (
    <main className="try-loading">
      <h1>{practice.task.question}</h1>
      <p role="status">
        {busy || !started.current
          ? "正在准备模拟资料…"
          : "本轮练习已返回起点，可重新运行。"}
      </p>
      <button
        className="outline"
        disabled={busy}
        onClick={() => (ready ? run(practice.task.index) : practice.reload())}
      >
        {ready ? "重新运行练习" : "重新加载配置"}
      </button>
      <button onClick={practice.exit}>返回原工作台</button>
    </main>
  );
}
