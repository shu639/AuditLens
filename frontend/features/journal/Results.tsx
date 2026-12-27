import { useState, useMemo, useRef, useEffect } from "react";
import {
  ArrowLeft,
  Download,
  Search,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import { ReviewAssistant } from "../../shared/assistant/Assistant";
import { initialView, looks } from "../../shared/assistant/plans";
import { journalSubject, type Trail } from "./assistant";
import { Split } from "../../shared/Desk";
import {
  type Info,
  type Entry,
  type Result,
  type Reviews,
  label,
  yuan,
  describe,
  statuses,
  controls,
  controlKeys,
} from "./data";

export function Scope({ result: r }: { result: Result }) {
  const t = r.totals;
  return (
    <>
      <h3>源账控制数核对</h3>
      <table>
        <thead>
          <tr>
            <th>项目</th>
            <th>导入</th>
            <th>源账</th>
            <th>差额</th>
          </tr>
        </thead>
        <tbody>
          {controlKeys.map((k) => {
            const n = r.controls[k],
              fmt = k === "rows" ? String : yuan;
            return (
              <tr key={k}>
                <td>{controls[k]}</td>
                <td>{fmt(t[k])}</td>
                <td>{n == null ? "未提供" : fmt(n)}</td>
                <td className={n != null && n !== t[k] ? "hot" : ""}>
                  {n == null ? "—" : fmt(t[k] - n)}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p>
        差额按导入减源账计算。两边一致仍可能整张漏导，须另查导出条件及期间。
      </p>
      <h3>检查范围</h3>
      <p>
        首表「{r.sheet}」共 {t.rows} 行，按账簿、记账年月、凭证字和凭证号合并为{" "}
        {t.vouchers} 张凭证。制审标识可比 {t.compared} / {t.rows} 行。大额门槛
        {r.threshold === null ? "未启用" : "为 " + yuan(r.threshold) + " 元"}。
      </p>
      {!r.columns.book && <p>未提供账簿列，按单一账簿处理。</p>}
      {!r.columns.kind && (
        <p>未提供凭证字列，请确认凭证号在同一账簿、同月内唯一。</p>
      )}
      {!r.columns.account && <p>未提供科目编码，重复检查按科目名称比较。</p>}
      {!r.columns.currency && (
        <p>未提供币种列，按人民币元处理。请勿混入外币。</p>
      )}
      <p>已识别列　{Object.values(r.columns).join("、")}</p>
      <small>规则版本 {r.version}　原件 SHA-256</small>
      <p className="jr-digest">{r.digest}</p>
    </>
  );
}

function Evidence({
  entry: v,
  note,
  focus,
  info,
  result: r,
  reviews,
  edit,
  jump,
}: {
  entry: Entry;
  note?: string;
  focus?: { voucher: string; row: number };
  info: Info;
  result: Result;
  reviews: Reviews;
  edit: (id: string) => void;
  jump: (id: string) => void;
}) {
  const record = reviews[v.id];
  const peers = v.group ? r.groups[v.group] : [];
  const others = peers.filter((x) => x !== v.id);
  const evidence = useRef<HTMLDivElement>(null);
  useEffect(() => {
    evidence.current?.scrollTo(0, 0);
  }, [v.id]);
  useEffect(() => {
    if (focus?.voucher !== v.id) return;
    const line = evidence.current?.querySelector<HTMLTableRowElement>(
      'tr[data-row="' + focus.row + '"]',
    );
    line?.scrollIntoView({ block: "center" });
    line?.focus({ preventScroll: true });
  }, [v.id, focus]);
  return (
    <section className="pane card jr-evidence" aria-label="凭证证据">
      <div className="between jr-title">
        <div>
          <h2>{label(v)}</h2>
          <small>
            {v.book || "单一账簿"} · {v.date} · {v.id}
          </small>
        </div>
        <button className="outline" onClick={() => edit(v.id)}>
          {record ? "编辑复核" : "复核凭证"}
        </button>
      </div>
      <div className="pad" ref={evidence}>
        {record && (
          <p className="quote">
            <b>{record.status}</b>　{record.note}
          </p>
        )}
        {note && (
          <section className="jr-supplement" aria-label="当前补证清单">
            <b>补证清单</b>
            <small>独立于人工复核意见</small>
            <p>{note}</p>
          </section>
        )}
        <div className="between jr-sub">
          <h3>原表分录</h3>
          <small>
            {r.sheet} · {v.lines.length} 行 · 人民币元
          </small>
        </div>
        <div className="jr-table" key={v.id}>
          <table>
            <thead>
              <tr>
                <th>行号</th>
                <th>科目与摘要</th>
                <th>借方</th>
                <th>贷方</th>
                <th>制单 / 审核</th>
              </tr>
            </thead>
            <tbody>
              {v.lines.map((x) => (
                <tr
                  key={x.row}
                  data-row={x.row}
                  tabIndex={-1}
                  className={
                    focus?.voucher === v.id && focus?.row === x.row
                      ? "jr-anchor"
                      : undefined
                  }
                >
                  <td>{x.row}</td>
                  <td>
                    {x.account} {x.accountName}
                    <small>{x.memo || "—"}</small>
                  </td>
                  <td>{x.debit ? yuan(x.debit) : "—"}</td>
                  <td>{x.credit ? yuan(x.credit) : "—"}</td>
                  <td className={x.maker && x.maker === x.checker ? "hot" : ""}>
                    {x.maker || "—"} / {x.checker || "—"}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td colSpan={2}>合计</td>
                <td>{yuan(v.debit)}</td>
                <td>{yuan(v.credit)}</td>
                <td className={v.difference ? "hot" : ""}>
                  差 {yuan(v.difference)}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
        <h3>线索与后续程序</h3>
        {!v.flags.length && (
          <p>已执行的检查未命中。仍需结合原件核对真实性与授权。</p>
        )}
        {v.flags.map((code) => (
          <article key={code}>
            <b>{info.rules[code].name}</b>　{describe(v, code, r)}
            <small>{info.rules[code].next}</small>
            {code === "duplicate" && (
              <div className="jr-peers">
                <span>{v.group} · 对照凭证</span>
                {others.length <= 5 ? (
                  others.map((id) => (
                    <button
                      key={id}
                      className="outline"
                      onClick={() => jump(id)}
                    >
                      {id}
                      <ChevronRight size={14} />
                    </button>
                  ))
                ) : (
                  <select
                    aria-label="查看同组凭证"
                    value=""
                    onChange={(e) => jump(e.target.value)}
                  >
                    <option disabled value="">
                      选择索引
                    </option>
                    {others.map((id) => (
                      <option key={id}>{id}</option>
                    ))}
                  </select>
                )}
              </div>
            )}
          </article>
        ))}
        {v.compared < v.lines.length && (
          <p>
            有 {v.lines.length - v.compared}{" "}
            行缺制单或审核标识，无法进行制审比对。
          </p>
        )}
      </div>
    </section>
  );
}

const PER_PAGE = 30;
export function Results({
  info,
  result: r,
  reviews,
  edit,
  show,
  back,
  exportBook,
  trail,
  write,
  busy,
}: {
  info: Info;
  result: Result;
  reviews: Reviews;
  edit: (id: string) => void;
  show: (name: string) => void;
  back: () => void;
  exportBook: () => void;
  trail: Trail;
  write: (value: Trail) => void;
  busy: boolean;
}) {
  const t = r.totals;
  const [focus, setFocus] = useState<{ voucher: string; row: number }>();
  const [view, changeView] = useState(initialView);
  const [rule, filter] = useState("");
  const [status, byStatus] = useState("");
  const [query, search] = useState("");
  const [id, select] = useState("");
  const [page, go] = useState(0);
  const list = useRef<HTMLDivElement>(null);
  const all = useMemo(
    () =>
      [...r.entries].sort(
        (a, b) => Number(!!b.flags.length) - Number(!!a.flags.length),
      ),
    [r],
  );
  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return all.filter((v) => {
      if (
        rule === "flagged" ? !v.flags.length : rule && !v.flags.includes(rule)
      )
        return false;
      if (status && (reviews[v.id]?.status || "待复核") !== status)
        return false;
      if (!q) return true;
      return [
        v.id,
        v.book,
        v.kind,
        v.number,
        v.date,
        v.group,
        ...v.lines.flatMap((x) => [
          x.account,
          x.accountName,
          x.memo,
          x.maker,
          x.checker,
        ]),
      ]
        .join(" ")
        .toLowerCase()
        .includes(q);
    });
  }, [all, rule, query, reviews, status]);
  const pages = Math.max(1, Math.ceil(rows.length / PER_PAGE));
  const current = Math.min(page, pages - 1);
  const visible = rows.slice(current * PER_PAGE, (current + 1) * PER_PAGE);
  const chosen = visible.find((x) => x.id === id) || visible[0];
  const subject = journalSubject(
    r,
    chosen,
    info,
    trail,
    (row) => setFocus({ voucher: chosen!.id, row }),
    write,
  );
  function reset(n = 0) {
    setFocus(undefined);
    go(n);
    select("");
    list.current?.scrollTo(0, 0);
  }
  function clear() {
    filter("");
    search("");
    byStatus("");
    reset();
  }
  function jump(next: string) {
    if (!rows.some((x) => x.id === next)) {
      clear();
      go(Math.floor(all.findIndex((x) => x.id === next) / PER_PAGE));
    } else go(Math.floor(rows.findIndex((x) => x.id === next) / PER_PAGE));
    setFocus(undefined);
    select(next);
    requestAnimationFrame(() =>
      list.current
        ?.querySelector("[aria-pressed=true]")
        ?.scrollIntoView({ block: "nearest" }),
    );
  }
  const checked = controlKeys.filter((k) => r.controls[k] != null);
  const mismatch = checked.filter((k) => t[k] !== r.controls[k]);
  const summary = mismatch.length
    ? mismatch.map((k) => controls[k]).join("、") + "有差异"
    : checked.length
      ? checked.length + " 项控制数一致"
      : "未填源账控制数";
  return (
    <main
      className="workspace jr-results"
      data-density={looks[view.style].density}
    >
      <div className="between heading">
        <div>
          <button onClick={back}>
            <ArrowLeft size={16} />
            返回
          </button>
          <h2 title={r.name}>{r.name}</h2>
        </div>
        <div className="actions">
          <ReviewAssistant
            key={r.revision}
            subject={subject}
            view={view}
            change={changeView}
            disabled={busy}
          />
          <button className="outline" onClick={() => show("核对范围")}>
            <span className={mismatch.length ? "hot" : ""}>{summary}</span> ·
            核对范围
          </button>
          <button className="primary" disabled={busy} onClick={exportBook}>
            <Download size={16} />
            导出底稿
          </button>
        </div>
      </div>
      <div className="card stats">
        <div>
          <small>凭证 / 分录行</small>
          <b>
            {t.vouchers} / {t.rows}
          </b>
        </div>
        <div>
          <small>借方合计 · 元</small>
          <b>{yuan(t.debit)}</b>
        </div>
        <div>
          <small>贷方合计 · 元</small>
          <b>{yuan(t.credit)}</b>
        </div>
        <div>
          <small>命中凭证 / 重复组</small>
          <b>
            {t.flagged} / {Object.keys(r.groups).length}
          </b>
        </div>
        <div>
          <small>已填意见 / 全部凭证</small>
          <b>
            {Object.keys(reviews).length} / {t.vouchers}
          </b>
        </div>
      </div>
      <Split
        control={{
          width: view.width,
          setWidth: (width) => changeView({ ...view, width }),
        }}
      >
        <section className="card pane jr-list" aria-label="凭证清单">
          <div className="between jr-title">
            <h2>
              凭证清单{" "}
              <small>
                {rows.length} / {t.vouchers}
              </small>
            </h2>
            <button onClick={() => show("核对范围")}>
              制审可比 {t.compared} / {t.rows} 行 <ChevronRight size={14} />
            </button>
          </div>
          <div className="jr-tools">
            <label>
              <Search size={15} />
              <input
                type="search"
                aria-label="搜索凭证"
                placeholder="编号、科目或摘要"
                value={query}
                onChange={(e) => {
                  reset();
                  search(e.target.value);
                }}
              />
            </label>
            <select
              aria-label="筛选规则"
              value={rule}
              onChange={(e) => {
                reset();
                filter(e.target.value);
              }}
            >
              <option value="">全部凭证</option>
              <option value="flagged">有线索 · {t.flagged}</option>
              {Object.entries(info.rules).map(([k, x]) => {
                const unavailable =
                  k === "large" && r.threshold === null
                    ? "未启用"
                    : k === "sameUser" && !t.compared
                      ? "缺标识"
                      : "";
                return (
                  <option key={k} value={k} disabled={!!unavailable}>
                    {x.name} · {unavailable || r.counts[k]}
                  </option>
                );
              })}
            </select>
            <select
              aria-label="筛选复核状态"
              value={status}
              onChange={(e) => {
                reset();
                byStatus(e.target.value);
              }}
            >
              <option value="">全部状态</option>
              {["待复核", ...statuses].map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </div>
          <div className="scroll" ref={list}>
            {visible.map((v) => (
              <button
                key={v.id}
                className="jr-row"
                aria-pressed={chosen === v}
                onClick={() => {
                  setFocus(undefined);
                  select(v.id);
                }}
              >
                <span className="between">
                  <b>{label(v)}</b>
                  <span>
                    {v.difference
                      ? "差额 " + yuan(v.difference)
                      : "借方 " + yuan(v.debit)}
                  </span>
                </span>
                <small>
                  {v.id} · {v.date}
                  {v.book ? " · " + v.book : ""} · {v.lines.length} 行 ·{" "}
                  {v.lines[0].memo || v.lines[0].account}
                </small>
                <span className="between">
                  <span>
                    {v.flags.map((k) => info.rules[k].name).join(" · ") ||
                      "未命中"}
                  </span>
                  <small>
                    {trail.notes[v.id] && "有清单 · "}
                    {reviews[v.id]?.status || "待复核"}
                  </small>
                </span>
              </button>
            ))}
            {!visible.length && (
              <div className="between pad">
                <p>没有符合条件的凭证</p>
                <button onClick={clear}>清空筛选</button>
              </div>
            )}
          </div>
          {pages > 1 && (
            <div className="jr-pages">
              <button
                aria-label="上一页"
                disabled={!current}
                onClick={() => reset(current - 1)}
              >
                <ChevronLeft size={16} />
              </button>
              {current + 1} / {pages}
              <button
                aria-label="下一页"
                disabled={current + 1 >= pages}
                onClick={() => reset(current + 1)}
              >
                <ChevronRight size={16} />
              </button>
            </div>
          )}
        </section>
        {chosen ? (
          <Evidence
            entry={chosen}
            focus={focus}
            note={trail.notes[chosen.id]}
            info={info}
            result={r}
            reviews={reviews}
            edit={edit}
            jump={jump}
          />
        ) : (
          <section className="card pad">请选择凭证查看原表分录</section>
        )}
      </Split>
    </main>
  );
}
