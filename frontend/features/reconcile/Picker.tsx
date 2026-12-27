import { useEffect, useMemo, useState } from "react";
import { Modal } from "../../shared/Desk";
import { Pages } from "./Pages";
import { SourceLine } from "./Review";
import {
  amount,
  dayGap,
  matches,
  opposite,
  showAmount,
  sideOf,
  sides,
  type Line,
  type Pair,
  type Proposals,
  type Context,
  type Find,
} from "./data";

const PAGE = 8;
type Props = { ctx: Context; anchor: Line; choose: (pair: Pair) => void };

export function Picker({
  ctx,
  anchor,
  find,
  choose,
  close,
}: Props & { find: Find; close: () => void }) {
  const [data, show] = useState<Proposals>();
  const [error, fail] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    find(anchor.id, controller.signal)
      .then((d) => {
        if (!controller.signal.aborted) show(d);
      })
      .catch((e) => {
        if (!controller.signal.aborted)
          fail(e instanceof Error ? e.message : "查找失败，请重试");
      });
    return () => controller.abort();
  }, [anchor, find]);
  return (
    <Modal title="查找拆合" busy={false} dismiss={close}>
      <SourceLine ctx={ctx} x={anchor} />
      {error ? (
        <p role="alert" className="hot">
          {error}
        </p>
      ) : data ? (
        <Choices ctx={ctx} anchor={anchor} choose={choose} data={data} />
      ) : (
        <p role="status">正在按两份原表核对可用金额和占用情况…</p>
      )}
    </Modal>
  );
}

function Part({ line: x, anchor }: { line: Line; anchor: Line }) {
  const different = x.party && anchor.party && x.party !== anchor.party;
  return (
    <div className="rc-part">
      <div className="between">
        <b className={different ? "hot" : ""}>
          {x.id} · {x.party || "未列户名"}
          {different && " · 户名不同"}
        </b>
        <b>{showAmount(x.amount)}</b>
      </div>
      <small>
        第 {x.row} 行 · {x.date}（差 {dayGap(x, anchor)} 天） ·{" "}
        {x.reference || "无流水号"}
        {x.voucher && " · " + x.voucher}　{x.memo}
      </small>
    </div>
  );
}

function Choices({
  ctx,
  anchor,
  choose,
  data: d,
}: Props & { data: Proposals }) {
  const [manual, switchMode] = useState(false);
  const [selected, select] = useState<string[]>([]);
  const [q, search] = useState("");
  const [page, go] = useState(0);
  const other = opposite(sideOf(anchor));
  const filtered = useMemo(
    () => d.eligibleIds.filter((id) => !q || matches(ctx.rows.get(id)!, q)),
    [d, q, ctx.rows],
  );
  const sum = (keys: string[]) =>
    keys.reduce((n, id) => n + Math.abs(ctx.rows.get(id)!.amount), 0);
  const remaining = Math.abs(anchor.amount) - sum(selected);
  const labels = {
    pool: "可用 " + d.eligible + " 笔，仅搜索前 " + d.searched + " 笔",
    nodes: "访问次数已达 " + d.limits.nodes + " 次",
    collect: "已收集 " + d.limits.collect + " 组后停止",
    results: "只列前 " + d.limits.results + " 组",
  };
  function review(keys: string[]) {
    choose(
      other === "book"
        ? { bank: anchor.id, book: keys, note: "" }
        : { bank: keys, book: anchor.id, note: "" },
    );
  }
  return (
    <>
      <p className="rc-scope">
        从{sides[other]}选 2 至 {d.limits.parts}{" "}
        笔未占用的小额记录，同账号、同向、相差 ≤ {ctx.result.days}{" "}
        天，合计须精确到分。
      </p>
      {d.cutoffs.length > 0 && (
        <div className="rc-reason hot" role="status">
          <b>搜索受限</b>　{d.cutoffs.map((x) => labels[x]).join("，")}
          。可能还有其他组合，请手选原行核查。
        </div>
      )}
      <div className="tabs rc-modes">
        <button
          aria-pressed={!manual}
          className={manual ? "" : "selected"}
          onClick={() => switchMode(false)}
        >
          推荐组合 · {d.groups.length}
        </button>
        <button
          aria-pressed={manual}
          className={manual ? "selected" : ""}
          onClick={() => switchMode(true)}
        >
          手选原行 · {d.eligible}
        </button>
      </div>
      {!manual ? (
        <div className="rc-proposals">
          {d.groups.length > 1 && (
            <p className="hot">
              多组金额相同，请查验回单、凭证及业务关系后只选一组。
            </p>
          )}
          {!d.groups.length && (
            <p>
              {d.cutoffs.length
                ? "已搜索范围内未找到配平组合。"
                : "未找到符合条件的组合。"}
              请确认当前原行是较大的一笔，可切换另一侧查找，或留下待核备注。
            </p>
          )}
          {d.groups.map((group, i) => (
            <article key={group.join("-")} className="rc-option">
              <div className="between">
                <b>
                  {group.length} 笔合计 {amount(sum(group))} 元
                </b>
                <button className="outline" onClick={() => review(group)}>
                  复核第 {i + 1} 组
                </button>
              </div>
              {group.map((id) => (
                <Part key={id} line={ctx.rows.get(id)!} anchor={anchor} />
              ))}
            </article>
          ))}
          {d.groups.length > 0 && (
            <small className="rc-limit">
              按笔数和候选顺序展示。合计相等只说明金额相符，不能证明属于同一笔业务。
            </small>
          )}
        </div>
      ) : (
        <div className="rc-manual">
          <div className="between">
            <div>
              已选 {selected.length} 笔 · 合计 {amount(sum(selected))} 元　
              <b className={remaining ? "hot" : ""}>
                差额 {amount(remaining)} 元
              </b>
            </div>
            <button
              className="outline"
              disabled={selected.length < 2 || remaining !== 0}
              onClick={() => review(selected)}
            >
              复核所选
            </button>
          </div>
          {!!selected.length && (
            <div className="rc-selection">
              {selected.map((id) => (
                <button
                  key={id}
                  aria-label={"移除 " + id}
                  onClick={() => select(selected.filter((x) => x !== id))}
                >
                  {id} ×
                </button>
              ))}
            </div>
          )}
          <input
            type="search"
            aria-label="搜索可分配原行"
            placeholder="查找索引、日期、流水号、凭证、户名或摘要"
            value={q}
            onChange={(e) => {
              search(e.target.value);
              go(0);
            }}
          />
          <div className="rc-pool" key={q + "-" + page}>
            {!filtered.length && <p>没有符合条件的可用原行。</p>}
            {filtered.slice(page * PAGE, page * PAGE + PAGE).map((id) => {
              const on = selected.includes(id);
              return (
                <label key={id}>
                  <input
                    type="checkbox"
                    aria-label={"选择 " + id}
                    checked={on}
                    disabled={!on && selected.length >= d.limits.parts}
                    onChange={() =>
                      select(
                        on
                          ? selected.filter((x) => x !== id)
                          : [...selected, id],
                      )
                    }
                  />
                  <Part line={ctx.rows.get(id)!} anchor={anchor} />
                </label>
              );
            })}
          </div>
          <Pages
            index={page}
            count={Math.ceil(filtered.length / PAGE)}
            go={go}
          />
        </div>
      )}
    </>
  );
}
