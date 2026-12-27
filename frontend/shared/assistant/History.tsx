import { Download, Undo2 } from "lucide-react";
import type { Subject, View, Action } from "./plans";
import type { Source } from "./transport";

export type Event = {
  sequence: number;
  when: string;
  subject: string;
  guard: string;
  intent: Action;
  source: Source;
  refs: string[];
  field: "layout" | "note";
  before: string;
  after: string;
  fromView?: View;
  toView?: View;
  undoOf?: number;
  record?: number;
};
export function current(entry: Event, subject: Subject, view: View) {
  if (entry.field === "layout")
    return (
      view.style === entry.toView.style && view.width === entry.toView.width
    );
  return (
    entry.subject === subject.id &&
    subject.guard === entry.guard &&
    entry.after === subject.before
  );
}

export function History({
  events,
  subject,
  view,
  undo,
}: {
  events: Event[];
  subject: Subject;
  view: View;
  undo: (e: Event) => void;
}) {
  const undone = new Set(events.map((e) => e.undoOf));
  function download() {
    const content = JSON.stringify(
      {
        format: "AuditLens.review/1",
        workspace: subject.workspace,
        revision: subject.revision,
        events: events.map(({ guard, ...event }) => event),
      },
      null,
      2,
    );
    const link = document.createElement("a");
    link.href = URL.createObjectURL(
      new Blob([content], { type: "application/json" }),
    );
    link.download = "审迹_协作记录_" + subject.revision.slice(0, 8) + ".json";
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }
  return (
    <>
      <div className="between">
        <strong>本次核查 · {events.length} 条操作</strong>
        <button
          className="outline"
          disabled={!events.length}
          onClick={download}
        >
          <Download size={15} />
          下载协作记录
        </button>
      </div>
      <p>
        记录包含已确认的改前改后内容和来源，不含对话原文。本窗口只列出当前操作。请妥善保管下载件。
      </p>
      {!events.length && <p>还没有保存或撤销的建议。</p>}
      {[...events].reverse().map((e) => {
        const changed = !current(e, subject, view);
        return (
          <section className="assist-event" key={e.sequence}>
            <div className="between">
              <b>
                #{e.sequence}　
                {e.undoOf
                  ? "撤销 #" + e.undoOf
                  : e.field === "layout"
                    ? "视图调整"
                    : subject.field}{" "}
                · {e.subject}
              </b>
              {!e.undoOf &&
                (undone.has(e.sequence) ? (
                  <small>已撤销</small>
                ) : (
                  <button
                    className="outline"
                    disabled={changed}
                    onClick={() => undo(e)}
                    aria-label={"撤销操作 " + e.sequence}
                  >
                    <Undo2 size={14} />
                    撤销
                  </button>
                ))}
            </div>
            <small>
              {new Date(e.when).toLocaleString("zh-CN")} · {e.source.model} ·{" "}
              {e.refs.join(" / ")}
            </small>
            <p>原　{e.before || "空白"}</p>
            <p>现　{e.after || "空白"}</p>
            {changed && !e.undoOf && !undone.has(e.sequence) && (
              <small>
                {e.field === "note" && subject.id !== e.subject
                  ? "回到对应原行后可以复核此操作。"
                  : "当前内容或证据已改变，无法用旧记录覆盖。"}
              </small>
            )}
          </section>
        );
      })}
    </>
  );
}
