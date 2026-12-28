import { usePractice } from "../practice/context";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  ArrowUp,
  BookOpen,
  History as HistoryIcon,
  MessageSquareText,
  X,
} from "lucide-react";
import { EvidencePanel, Consent } from "./EvidencePanel";
import {
  contextFor,
  makeSuggestion,
  looks,
  understand,
  sensitive,
  type View,
  type Action,
  type Subject,
  type Edit,
} from "./plans";
import { remote, type Source } from "./transport";
import { History, current, type Event } from "./History";
import "./assistant.css";

type Turn = {
  question: string;
  answer: string;
  action: Action;
  source: Source;
};
type Proposal = {
  edit: Edit;
  action: Action;
  source: Source;
  subject: string;
  guard: string;
  initial: View;
  cursor?: number;
  revision: string;
};
type Props = {
  subject?: Subject;
  view: View;
  change: (v: View) => void;
  disabled: boolean;
};
const local: Source = { model: "本机规则" };
const ideas = ["为什么是这个结果？", "帮我起草补证备注", "这一版不好看"];

export function ReviewAssistant(props: Props) {
  const [active, open] = useState(false);
  const [events, record] = useState<Event[]>([]);
  const [thread, update] = useState<{ id: string; turns: Turn[] }>({
    id: "",
    turns: [],
  });
  const subject = props.subject;
  return (
    <>
      <button
        className="outline assist-trigger"
        disabled={!subject || props.disabled}
        onClick={() => open(true)}
      >
        <MessageSquareText size={16} />
        审迹助手
      </button>
      {active &&
        subject &&
        createPortal(
          <Panel
            key={subject.revision + subject.id}
            {...props}
            subject={subject}
            events={events}
            add={(e) => record((old) => [...old, e])}
            turns={thread.id === subject.id ? thread.turns : []}
            setTurns={(turns) => update({ id: subject.id, turns })}
            close={() => open(false)}
          />,
          document.body,
        )}
    </>
  );
}

function Panel({
  subject: s,
  view,
  change,
  events,
  add,
  turns,
  setTurns,
  close,
  disabled,
}: Props & {
  subject: Subject;
  events: Event[];
  add: (e: Event) => void;
  turns: Turn[];
  setTurns: (t: Turn[]) => void;
  close: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null),
    feed = useRef<HTMLDivElement>(null);
  const text = useRef<HTMLTextAreaElement>(null);
  const request = useRef<AbortController | null>(null);
  const [question, write] = useState("");
  const practice = usePractice();
  const [cloud, choose] = useState(false);
  const [status, setStatus] = useState<{
    local: boolean;
    configured: boolean;
  }>();
  const [preview, check] = useState(false);
  const [include, attach] = useState(false);
  const [approved, consent] = useState(false);
  const [waiting, wait] = useState(false);
  const [error, fail] = useState("");
  const [hint, notify] = useState("");
  const [history, show] = useState(false);
  const [pending, propose] = useState<Proposal>();
  const [draft, edit] = useState("");
  const [justSaved, last] = useState<number>();
  const previous = turns.at(-1)?.action;
  const context = contextFor(s, question.trim(), include, previous);
  const [saving, persist] = useState(false);
  const locked = waiting || disabled || saving;
  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    text.current?.focus({ preventScroll: true });
    return () => {
      request.current?.abort();
      request.current = null;
      el.close();
    };
  }, []);
  useEffect(() => {
    if (!cloud) return;
    const controller = new AbortController();
    fetch("/api/assistant/status", {
      signal: controller.signal,
      cache: "no-store",
      redirect: "error",
    })
      .then((response) => (response.ok ? response.json() : Promise.reject()))
      .then((data) => {
        if (!controller.signal.aborted) setStatus(data);
      })
      .catch(() => {
        if (!controller.signal.aborted)
          setStatus({ local: false, configured: false });
      });
    return () => controller.abort();
  }, [cloud]);
  useEffect(() => {
    if (feed.current)
      feed.current.scrollTop = history ? 0 : feed.current.scrollHeight;
  }, [turns, history, preview, pending, waiting, hint, error]);
  function reset() {
    fail("");
    notify("");
    last(undefined);
    check(false);
    consent(false);
    attach(false);
  }
  function stop() {
    request.current?.abort();
    request.current = null;
    wait(false);
    check(false);
    consent(false);
    notify("已停止等待，未应用变更。已发出的请求可能计费。");
  }
  function proposeFor(q: string, action: Action, source: Source) {
    reset();
    const proposal = makeSuggestion(s, action, view, previous);
    setTurns([
      ...turns.slice(-7),
      { question: q, action, answer: proposal.text, source },
    ]);
    propose(
      proposal.edit
        ? {
            edit: proposal.edit,
            action,
            source,
            initial: view,
            subject: s.id,
            guard: s.guard,
            cursor: s.cursor,
            revision: s.revision,
          }
        : undefined,
    );
    edit(proposal.edit?.after ?? "");
    write("");
  }
  function ask(q: string) {
    q = q.trim();
    if (!q || locked || preview || request.current) return;
    if (sensitive(q)) {
      write("");
      fail("已拦截可能的密钥或长编号，请换成不含敏感信息的反馈。");
      return;
    }
    reset();
    if (cloud) {
      if (!status?.configured) return;
      write(q);
      propose(undefined);
      check(true);
    } else proposeFor(q, understand(q, previous, s.workspace), local);
  }
  async function send() {
    if (
      !preview ||
      !approved ||
      !status?.configured ||
      request.current ||
      !question.trim()
    )
      return;
    const controller = new AbortController();
    request.current = controller;
    wait(true);
    fail("");
    consent(false);
    const timer = window.setTimeout(() => controller.abort(), 25000);
    try {
      const result = await remote(context, controller.signal);
      if (request.current === controller)
        proposeFor(context.question, result.action, result.source);
    } catch (e) {
      if (request.current !== controller) return;
      check(false);
      attach(false);
      fail(
        controller.signal.aborted
          ? "已超时，未重试。可改用本机建议。"
          : e instanceof Error && e.name === "Error"
            ? e.message
            : "连接未完成，未重试。可改用本机建议。",
      );
    } finally {
      clearTimeout(timer);
      if (request.current === controller) {
        request.current = null;
        wait(false);
      }
    }
  }
  async function saveNote(value: string, entry: Event, undo?: number) {
    persist(true);
    fail("");
    notify("");
    try {
      const id = await s.save(value, entry.source.model, entry.intent, undo);
      if (typeof id === "number") entry.record = id;
      return true;
    } catch (e) {
      fail(
        e instanceof Error
          ? e.message
          : "保存失败，请先查阅最新复核记录再决定是否重试。",
      );
      return false;
    } finally {
      persist(false);
    }
  }
  async function apply() {
    if (!pending || locked) return;
    const { edit: e, action, source } = pending;
    if (
      s.id !== pending.subject ||
      s.revision !== pending.revision ||
      s.guard !== pending.guard ||
      s.cursor !== pending.cursor ||
      (e.field === "note"
        ? s.before !== e.before
        : pending.initial.style !== view.style ||
          pending.initial.width !== view.width)
    ) {
      propose(undefined);
      fail("原行或视图已变化，请重新生成建议。");
      return;
    }
    const value = draft.trim();
    if (
      e.field === "note" &&
      (!value ||
        value === s.before ||
        value.length > s.maxLength ||
        sensitive(value))
    )
      return;
    const entry: Event = {
      sequence: events.length + 1,
      when: new Date().toISOString(),
      subject: s.id,
      guard: s.guard,
      intent: action,
      source,
      field: e.field,
      before: e.before,
      after: value,
      refs: s.evidence.map((x) => x.id),
      ...(e.field === "layout" ? { fromView: view, toView: e.view } : {}),
    };
    if (e.field === "layout") change(e.view);
    else if (!(await saveNote(value, entry))) return;
    add(entry);
    reset();
    last(entry.sequence);
    propose(undefined);
    notify(
      e.field === "layout"
        ? "已应用视图，原始资料与复核结果不变。"
        : "已保存" + s.field + "，请在离开前导出底稿。",
    );
  }
  async function undo(e: Event) {
    if (
      locked ||
      !current(e, s, view) ||
      events.some((x) => x.undoOf === e.sequence)
    )
      return;
    const reverse: Event = {
      ...e,
      sequence: events.length + 1,
      when: new Date().toISOString(),
      before: e.after,
      after: e.before,
      fromView: e.toView,
      toView: e.fromView,
      undoOf: e.sequence,
    };
    if (e.field === "layout") change(e.fromView);
    else if (!(await saveNote(e.before, reverse, e.record))) return;
    add(reverse);
    reset();
    propose(undefined);
    notify("已撤销操作 " + e.sequence + "，恢复原先内容。");
  }
  const canAsk = (!cloud || !!status?.configured) && !preview && !locked;
  const lastEvent = events.find((e) => e.sequence === justSaved);
  return (
    <dialog
      className="assist"
      ref={dialog}
      aria-label="审迹助手"
      onCancel={(e) => {
        e.preventDefault();
        if (!saving) close();
      }}
    >
      <div className="assist-top between">
        <div className="inline">
          <MessageSquareText size={19} />
          <h2>审迹助手</h2>
          <small>{s.heading}</small>
        </div>
        <div className="inline">
          <button
            className="assist-link"
            disabled={waiting || saving}
            onClick={() => {
              show(!history);
              reset();
            }}
          >
            {history ? (
              <MessageSquareText size={15} />
            ) : (
              <HistoryIcon size={15} />
            )}
            {history ? "返回对话" : "协作记录 · " + events.length}
          </button>
          <button aria-label="关闭审迹助手" disabled={saving} onClick={close}>
            <X size={19} />
          </button>
        </div>
      </div>
      <div className="assist-body">
        <EvidencePanel s={s} waiting={waiting || saving} close={close} />
        <div className="assist-main">
          {!history && (
            <div className="assist-mode between">
              <div className="inline">
                {(practice ? ["本机建议"] : ["本机建议", "DeepSeek"]).map(
                  (name, i) => (
                    <button
                      key={name}
                      disabled={locked}
                      aria-pressed={cloud === !!i}
                      onClick={() => {
                        choose(!!i);
                        reset();
                        propose(undefined);
                      }}
                    >
                      {name}
                    </button>
                  ),
                )}
              </div>
              <small>
                {cloud
                  ? status?.configured
                    ? "每次发送前均需确认"
                    : "本机密钥设置"
                  : "不外发资料"}
              </small>
            </div>
          )}
          <div ref={feed} className="assist-feed">
            {history ? (
              <History events={events} subject={s} view={view} undo={undo} />
            ) : (
              <>
                {!turns.length && !preview && (
                  <div className="assist-intro">
                    <h3>这条结果，哪里需要再看一下？</h3>
                    <p>{s.fact}</p>
                    <div>
                      {(s.ideas ?? ideas).map((idea) => (
                        <button
                          key={idea}
                          disabled={!canAsk}
                          onClick={() => ask(idea)}
                        >
                          {idea}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
                {turns.map((turn, i) => (
                  <div className="assist-turn" key={i}>
                    <div className="assist-user">{turn.question}</div>
                    <small>
                      {turn.source.model}
                      {turn.source.tokens != null
                        ? " · " + turn.source.tokens + " tokens"
                        : ""}{" "}
                      · {s.id}
                    </small>
                    <p>{turn.answer}</p>
                  </div>
                ))}
                {cloud && !status?.configured && (
                  <section className="assist-box">
                    <b>
                      {!status
                        ? "正在检查本机配置…"
                        : status.local
                          ? "在电脑上填写自己的密钥"
                          : "仅支持本机启动的审迹"}
                    </b>
                    <p>
                      先保存底稿并关闭原服务。双击项目中的「一键启动协作.cmd」，在启动窗口隐藏输入
                      DeepSeek API Key。回车跳过可继续本机使用。
                    </p>
                    <small>密钥只在本次服务中生效，请勿粘贴到对话框。</small>
                  </section>
                )}
                {preview && (
                  <Consent
                    s={s}
                    context={context}
                    waiting={waiting}
                    approved={approved}
                    include={include}
                    attach={attach}
                    consent={consent}
                    reset={reset}
                    stop={stop}
                    send={send}
                  />
                )}
                {pending && (
                  <section className="assist-box">
                    <b>
                      修改预览 ·{" "}
                      {pending.edit.field === "layout" ? "当前视图" : s.field}
                    </b>
                    <small>改前　{pending.edit.before || "暂无备注"}</small>
                    {pending.edit.field === "layout" ? (
                      <>
                        <p>改后　{draft}</p>
                        <div
                          className="assist-sample"
                          style={{
                            direction: s.evidenceFirst ? "rtl" : "ltr",
                            gridTemplateColumns:
                              pending.edit.view.width +
                              "fr " +
                              (100 - pending.edit.view.width) +
                              "fr",
                          }}
                        >
                          <span>{s.evidenceFirst ? "核查事项" : "明细"}</span>
                          <span>
                            证据 · {looks[pending.edit.view.style].name}
                          </span>
                        </div>
                      </>
                    ) : (
                      <>
                        <label htmlFor="assist-draft">改后 · 可编辑</label>
                        <textarea
                          aria-label="建议备注"
                          disabled={locked}
                          id="assist-draft"
                          rows={3}
                          value={draft}
                          onChange={(e) => {
                            if (sensitive(e.target.value)) {
                              fail("请勿输入密钥或长编号。");
                              return;
                            }
                            fail("");
                            edit(e.target.value);
                          }}
                        />
                        <small>
                          {draft.trim().length} / {s.maxLength} 字
                          {draft.trim().length > s.maxLength
                            ? "，请精简后保存"
                            : ""}
                        </small>
                      </>
                    )}
                    <div className="between">
                      <button
                        className="outline"
                        disabled={locked}
                        onClick={() => {
                          propose(undefined);
                          notify("已放弃本次建议，工作台没有变化。");
                        }}
                      >
                        放弃建议
                      </button>
                      <button
                        className="primary"
                        onClick={apply}
                        disabled={
                          locked ||
                          !draft.trim() ||
                          draft.trim() === pending.edit.before ||
                          draft.trim().length > s.maxLength ||
                          sensitive(draft)
                        }
                      >
                        {pending.edit.field === "layout"
                          ? "确认应用视图"
                          : saving
                            ? "正在保存…"
                            : s.workspace === "carbon"
                              ? "确认保存意见"
                              : s.workspace === "journal"
                                ? "确认保存清单"
                                : "确认保存备注"}
                      </button>
                    </div>
                  </section>
                )}
              </>
            )}
            {hint && (
              <div className="between assist-status" role="status">
                <span>{hint}</span>
                {lastEvent && current(lastEvent, s, view) && (
                  <button disabled={locked} onClick={() => undo(lastEvent)}>
                    撤销
                  </button>
                )}
              </div>
            )}
            {error && (
              <p className="hot" role="alert">
                {error}
              </p>
            )}
          </div>
          {!history && !preview && (
            <div className="assist-compose">
              <div className="assist-ask">
                <textarea
                  ref={text}
                  spellCheck={false}
                  autoComplete="off"
                  rows={2}
                  aria-label="给审迹助手的反馈"
                  maxLength={240}
                  placeholder={
                    pending
                      ? "继续说明要求，生成新建议后会替换当前草稿"
                      : "说说你想核实或调整的地方…"
                  }
                  value={question}
                  onChange={(e) => {
                    if (sensitive(e.target.value)) {
                      write("");
                      fail("已拦截可能的密钥或长编号，请勿在对话框填写。");
                      return;
                    }
                    fail("");
                    write(e.target.value);
                  }}
                  onKeyDown={(e) => {
                    if (
                      e.key === "Enter" &&
                      !e.nativeEvent.isComposing &&
                      !e.shiftKey
                    ) {
                      e.preventDefault();
                      ask(question);
                    }
                  }}
                />
                <button
                  className="primary"
                  disabled={!canAsk || !question.trim()}
                  onClick={() => ask(question)}
                >
                  {cloud ? "预览发送" : "获取建议"}
                  <ArrowUp size={15} />
                </button>
              </div>
              <small>
                <BookOpen size={13} /> Enter 提交 · Shift + Enter 换行 ·
                不要输入密钥或敏感资料
              </small>
            </div>
          )}
        </div>
      </div>
    </dialog>
  );
}
