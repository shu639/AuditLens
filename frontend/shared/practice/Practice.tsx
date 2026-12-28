import { Suspense, useEffect, useRef, useState, type ReactNode } from "react";
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  LocateFixed,
  X,
} from "lucide-react";
import { topics, type Exercise } from "./catalog";
import { LaunchContext, PracticeContext, scoped, usePractice } from "./context";

export function PracticeHost({
  children,
  render,
}: {
  children: ReactNode;
  render: (t: Exercise) => ReactNode;
}) {
  const [attempt, retry] = useState(0);
  const [task, select] = useState<Exercise>();
  const [closing, wait] = useState(false);
  const [warning, warn] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  const focus = useRef<HTMLElement | null>(null);
  const caseId = useRef("");
  function start(t: Exercise) {
    focus.current = document.activeElement as HTMLElement;
    caseId.current = "";
    warn("");
    select(t);
    window.scrollTo(0, 0);
  }
  async function leave() {
    if (!task || closing) return;
    wait(true);
    if (caseId.current && !warning) {
      try {
        const response = await fetch(
          scoped(
            task.area === "carbon" ? "/api/carbon/current" : "/api/current",
            true,
          ),
          {
            method: "DELETE",
            headers: { "x-audit": "1", "x-case": caseId.current },
            signal: AbortSignal.timeout(8000),
          },
        );
        if (!response.ok) throw Error();
      } catch {
        warn(
          "未能确认清理本次模拟会话。可先返回，未清理的会话会按原期限失效。",
        );
        wait(false);
        return;
      }
    }
    caseId.current = "";
    wait(false);
    dialog.current?.close();
    select(undefined);
    requestAnimationFrame(() => focus.current?.focus({ preventScroll: true }));
  }
  return (
    <>
      <div hidden={!!task} inert={!!task}>
        <LaunchContext.Provider value={start}>
          {children}
        </LaunchContext.Provider>
      </div>
      {task && (
        <div className="try-active">
          <PracticeContext.Provider
            key={attempt}
            value={{
              task,
              exit: () => dialog.current?.showModal(),
              reload: () => retry((n) => n + 1),
              markCase: (id) => {
                caseId.current = id;
              },
            }}
          >
            <Suspense
              fallback={
                <p className="try-loading" role="status">
                  正在打开练习…
                </p>
              }
            >
              {render(task)}
            </Suspense>
          </PracticeContext.Provider>
          <dialog
            className="try-exit"
            aria-label="结束练习"
            ref={dialog}
            onCancel={(event) => {
              if (closing) event.preventDefault();
            }}
          >
            <h2>结束这次练习？</h2>
            <p>原工作台的文件和进度仍在。未导出的练习备注不会带回正式项目。</p>
            {warning && <p role="alert">{warning}</p>}
            <div className="actions">
              <button
                className="outline"
                disabled={closing}
                onClick={() => dialog.current?.close()}
              >
                继续练习
              </button>
              <button className="primary" disabled={closing} onClick={leave}>
                {closing ? "正在退出…" : warning ? "先返回" : "结束并返回"}
              </button>
            </div>
          </dialog>
        </div>
      )}
    </>
  );
}

export function PracticeBar({
  help,
  knowledge,
}: {
  help: () => void;
  knowledge: () => void;
}) {
  const practice = usePractice()!;
  const { task } = practice;
  const [step, go] = useState(0);
  const [tip, tell] = useState("");
  const answer = useRef<HTMLDialogElement>(null);
  const nav = useRef<HTMLElement>(null);
  useEffect(() => {
    nav.current?.focus({ preventScroll: true });
  }, []);
  const normalPayment = task.area === "payment" && task.index === 2;
  const steps = [
    task.first,
    task.area === "payment"
      ? normalPayment
        ? "点「付款流水」对照验收款，判断是否还需补证。"
        : "查看关联流水，试填一条复核意见。"
      : "点「审迹助手」核对证据，试着预览并修改建议。",
    "点击「导出底稿」，按来源和行号复查。",
  ];
  function locate() {
    const scope = nav.current
      ?.closest(".try-active")
      ?.querySelector(".workspace");
    const candidates = Array.from(
      scope?.querySelectorAll<HTMLElement>(
        "button:not(:disabled), article input[placeholder*='复核意见']",
      ) || [],
    ).filter((el) => el.offsetWidth);
    const target =
      step === 0
        ? candidates.find((el) =>
            task.target
              ? el.textContent?.includes(task.target)
              : el.matches(".finding, .rc-row, .jr-row"),
          )
        : candidates.find((el) =>
            step === 2
              ? el.textContent?.includes("导出底稿")
              : task.area === "payment"
                ? normalPayment
                  ? el.textContent?.includes("付款流水")
                  : el.matches("input") &&
                    (!task.target ||
                      el.closest("article")?.textContent?.includes(task.target))
                : el.matches(".assist-trigger"),
          );
    if (!target) {
      tell(
        step === 2
          ? "请先完成核查，返回结果页即可导出。"
          : "请先从结果列表点开一条明细，再查看证据和复核操作。",
      );
      return;
    }
    tell("");
    target.scrollIntoView({ block: "nearest" });
    target.focus({ preventScroll: true });
    target.classList.add("try-target");
    target.addEventListener(
      "blur",
      () => target.classList.remove("try-target"),
      { once: true },
    );
  }
  function change(next: number) {
    tell("");
    go(next);
  }
  return (
    <header>
      <nav className="try-nav" ref={nav} tabIndex={-1} aria-label="练习导航">
        <b>模拟体验 · {topics[task.area]}</b>
        <div className="try-progress">
          <button
            disabled={!step}
            onClick={() => change(step - 1)}
            aria-label="上一步"
          >
            <ArrowLeft size={16} />
          </button>
          <span role="status">
            {step + 1} / 3　{tip || steps[step]}
          </span>
          <button
            aria-label="定位操作"
            title="只定位，不执行操作"
            onClick={locate}
          >
            <LocateFixed size={17} />
          </button>
          {step < 2 ? (
            <button onClick={() => change(step + 1)}>
              下一步 <ArrowRight size={15} />
            </button>
          ) : (
            <button onClick={() => change(0)}>
              <Check size={15} />
              从头看
            </button>
          )}
        </div>
        <button onClick={() => answer.current?.showModal()}>
          <BookOpen size={16} />
          练习提示
        </button>
        <button className="outline" onClick={practice.exit}>
          退出体验
        </button>
      </nav>
      <dialog ref={answer} className="try-hint" aria-label="练习提示">
        <div className="between">
          <h2>{task.question}</h2>
          <button
            aria-label="关闭练习提示"
            onClick={() => answer.current?.close()}
          >
            <X size={18} />
          </button>
        </div>
        <p>{task.hint}</p>
        <ol>
          {steps.map((s, i) => (
            <li key={s}>
              <button
                onClick={() => {
                  change(i);
                  answer.current?.close();
                }}
              >
                {i + 1}　{s}
              </button>
            </li>
          ))}
        </ol>
        <small>只使用内置模拟资料。练习结果不能作为实际项目的审计结论。</small>
        <div className="actions">
          <button
            className="outline"
            onClick={() => {
              answer.current?.close();
              knowledge();
            }}
          >
            风险知识库
          </button>
          <button
            className="outline"
            onClick={() => {
              answer.current?.close();
              help();
            }}
          >
            使用指南
          </button>
        </div>
      </dialog>
    </header>
  );
}
