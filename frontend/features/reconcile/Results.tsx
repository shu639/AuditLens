import { useMemo, useRef, useState } from "react";
import { ArrowLeft, Download, Search } from "lucide-react";
import { Split } from "../../shared/Desk";
import { ReviewAssistant } from "../../shared/assistant/Assistant";
import { initialView, looks } from "../../shared/assistant/plans";
import { bankSubject } from "./assistant";
import { Pages } from "./Pages";
import { Picker } from "./Picker";
import { Evidence } from "./Evidence";
import { Review, type Action } from "./Review";
import {
  amount,
  members,
  type Find,
  type SinglePair,
  both,
  matches,
  showAmount,
  sideOf,
  sides,
  totals,
  type Decisions,
  type Info,
  type Line,
  type Pair,
  type Result,
  type Side,
} from "./data";

const PER_PAGE = 30;
export function Results({
  result: r,
  info,
  decisions,
  save,
  back,
  find,
  exportBook,
  busy,
  dirty,
}: {
  result: Result;
  info: Info;
  decisions: Decisions;
  save: (next: Decisions) => void;
  back: () => void;
  find: Find;
  exportBook: () => void;
  busy: boolean;
  dirty: boolean;
}) {
  const [view, setView] = useState(initialView);
  const [anchor, locate] = useState<Line>();
  const [side, choose] = useState<Side>("bank");
  const [filter, limit] = useState("");
  const [q, search] = useState("");
  const [page, go] = useState(0);
  const [id, select] = useState("");
  const [task, open] = useState<Action>();
  const list = useRef<HTMLDivElement>(null);
  const rows = useMemo(
    () => new Map([...r.bank, ...r.book].map((x) => [x.id, x])),
    [r],
  );
  const taken = useMemo(() => {
    const map = new Map<string, Pair>();
    for (const pair of decisions.pairs) {
      for (const key of members(pair)) map.set(key, pair);
    }
    return map;
  }, [decisions.pairs]);
  const ctx = { rows, result: r, info, decisions, taken };
  const totalsBySide = {
    bank: totals(r.bank, taken),
    book: totals(r.book, taken),
  };
  const filtered = useMemo(
    () =>
      r[side].filter((x) => {
        const used = taken.has(x.id);
        if ((filter === "confirmed" && !used) || (filter === "pending" && used))
          return false;
        if (filter === "notes" && !decisions.notes[x.id]) return false;
        if (info.kinds[filter] && (used || x.kind !== filter)) return false;
        return !q || matches(x, q);
      }),
    [q, filter, side, taken, r, info, decisions.notes],
  );

  const pending = useMemo(() => {
    const pairs: SinglePair[] = [];
    for (const x of filtered) {
      if (
        x.kind !== "exact" ||
        taken.has(x.id) ||
        !x.party ||
        decisions.notes[x.id]
      )
        continue;
      const y = rows.get(x.preview[0].id)!;
      if (
        x.date !== y.date ||
        x.party !== y.party ||
        taken.has(y.id) ||
        decisions.notes[y.id]
      )
        continue;
      pairs.push(
        side === "bank"
          ? { bank: x.id, book: y.id, note: "" }
          : { bank: y.id, book: x.id, note: "" },
      );
    }
    return pairs;
  }, [filtered, side, taken, rows, decisions.notes]);
  const pages = Math.max(1, Math.ceil(filtered.length / PER_PAGE));
  const index = Math.min(page, pages - 1);
  const visible = filtered.slice(index * PER_PAGE, (index + 1) * PER_PAGE);
  const line = visible.find((x) => x.id === id) || visible[0];

  function reset(n = 0) {
    go(n);
    select("");
    list.current?.scrollTo(0, 0);
  }
  function switchTo(s: Side) {
    choose(s);
    limit("");
    search("");
    reset();
  }
  function jump(x: Line) {
    const to = sideOf(x);
    switchTo(to);
    go(Math.floor(r[to].indexOf(x) / PER_PAGE));
    select(x.id);
    requestAnimationFrame(() =>
      list.current
        ?.querySelector("[aria-pressed=true]")
        ?.scrollIntoView({ block: "nearest" }),
    );
  }
  return (
    <>
      <main
        className="workspace rc-results"
        data-density={looks[view.style].density}
      >
        <div className="between heading">
          <div>
            <button onClick={back}>
              <ArrowLeft size={16} />
              返回
            </button>
            <h2>
              银行对账
              <small>
                相差 ≤ {r.days} 天{dirty ? " · 尚未导出" : ""}
              </small>
            </h2>
          </div>
          <div className="actions">
            <ReviewAssistant
              view={view}
              change={setView}
              disabled={busy}
              subject={line ? bankSubject(ctx, line, jump, save) : undefined}
            />
            <button
              className="outline"
              onClick={() => open({ type: "核对范围" })}
            >
              核对范围
            </button>
            <button
              className="outline"
              disabled={!pending.length || busy}
              onClick={() => open({ type: "批量复核", pairs: pending })}
            >
              批量复核 · {pending.length}
            </button>
            <button className="primary" onClick={exportBook} disabled={busy}>
              <Download size={16} />
              导出底稿
            </button>
          </div>
        </div>
        <div className="card stats">
          <div>
            <small>已确认配对</small>
            <b>{decisions.pairs.length} 组</b>
          </div>
          {both.map((s) => (
            <div key={s}>
              <small>{sides[s]} · 未确认 / 全部</small>
              <b>
                {totalsBySide[s].unpaired} / {r[s].length}
              </b>
            </div>
          ))}
          <div>
            <small>{side === "bank" ? "银行" : "账面"}未确认收入 · 元</small>
            <b>{amount(totalsBySide[side].openIncome)}</b>
          </div>
          <div>
            <small>{side === "bank" ? "银行" : "账面"}未确认支出 · 元</small>
            <b>{amount(totalsBySide[side].openExpense)}</b>
          </div>
        </div>
        <Split
          control={{
            width: view.width,
            setWidth: (width) => setView({ ...view, width }),
          }}
        >
          <section className="card pane rc-list" aria-label="原始明细">
            <div className="tabs">
              {both.map((s) => (
                <button
                  key={s}
                  className={side === s ? "selected" : ""}
                  aria-pressed={side === s}
                  onClick={() => switchTo(s)}
                >
                  {sides[s]}
                </button>
              ))}
              <small>
                {filtered.length} / {r[side].length} 笔
              </small>
            </div>
            <div className="rc-tools">
              <label>
                <Search size={15} />
                <input
                  aria-label="搜索原行"
                  type="search"
                  placeholder="索引、账号、流水号、户名或摘要"
                  value={q}
                  onChange={(e) => {
                    reset();
                    search(e.target.value);
                  }}
                />
              </label>
              <select
                aria-label="筛选对账状态"
                value={filter}
                onChange={(e) => {
                  reset();
                  limit(e.target.value);
                }}
              >
                <option value="">全部状态</option>
                <option value="pending">所有未确认</option>
                <option value="confirmed">已确认</option>
                <option value="notes">有备注</option>
                <optgroup label="未确认线索">
                  {Object.entries(info.kinds).map(([key, value]) => (
                    <option key={key} value={key}>
                      {value}
                    </option>
                  ))}
                </optgroup>
              </select>
            </div>
            <div className="scroll" ref={list}>
              {visible.map((x) => (
                <button
                  key={x.id}
                  className="rc-row"
                  aria-pressed={line === x}
                  onClick={() => select(x.id)}
                >
                  <span className="between">
                    <b>{x.party || "未列户名"}</b>
                    <b>{showAmount(x.amount)}</b>
                  </span>
                  <small>
                    {x.id} · {x.date} · {x.account} ·{" "}
                    {x.reference || "无流水号"}
                    {x.voucher && " · " + x.voucher}
                  </small>
                  <span className="between">
                    <span
                      className={
                        !taken.has(x.id) && x.kind === "conflict" ? "hot" : ""
                      }
                    >
                      {taken.has(x.id) ? "已确认" : info.kinds[x.kind]}
                      {decisions.notes[x.id] ? " · 有备注" : ""}
                    </span>
                    <small>{x.memo || "—"}</small>
                  </span>
                </button>
              ))}
              {!visible.length && (
                <div className="between pad">
                  <p>没有符合条件的原行</p>
                  <button onClick={() => switchTo(side)}>清空筛选</button>
                </div>
              )}
            </div>
            <Pages index={index} count={pages} go={reset} />
          </section>
          {line ? (
            <Evidence
              key={line.id}
              ctx={ctx}
              x={line}
              open={open}
              find={() => locate(line)}
              jump={jump}
            />
          ) : (
            <section className="card pad">请选择原行查看证据</section>
          )}
        </Split>
      </main>
      {anchor && (
        <Picker
          ctx={ctx}
          anchor={anchor}
          find={find}
          close={() => locate(undefined)}
          choose={(p) => {
            locate(undefined);
            open({ type: "确认配对", pairs: [p] });
          }}
        />
      )}
      {task && (
        <Review
          ctx={ctx}
          task={task}
          close={() => open(undefined)}
          save={save}
        />
      )}
    </>
  );
}
