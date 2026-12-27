import { useMemo, useState } from "react";
import { ChevronRight } from "lucide-react";
import { GroupDetails, SourceLine, type Action } from "./Review";
import {
  amount,
  ids,
  isGroup,
  compatible,
  dayGap,
  matches,
  opposite,
  sameRef,
  sideOf,
  sides,
  type Context,
  type Line,
} from "./data";

import { Pages } from "./Pages";
export function Evidence({
  ctx,
  x,
  open,
  find,
  jump,
}: {
  ctx: Context;
  x: Line;
  open: (a: Action) => void;
  find: () => void;
  jump: (line: Line) => void;
}) {
  const { rows, result, decisions, info, taken } = ctx;
  const side = sideOf(x),
    other = opposite(side);
  const assigned = taken.get(x.id);
  const [all, expand] = useState(false);
  const [q, search] = useState("");
  const [page, go] = useState(0);
  const possible = useMemo(() => {
    if (assigned) return ids(assigned[other]).map((id) => rows.get(id)!);
    if (!all) return x.preview.map((c) => rows.get(c.id)!);
    return result[other].filter(
      (y) => (sameRef(x, y) || compatible(x, y, result.days)) && matches(y, q),
    );
  }, [x, result, other, assigned, rows, all, q]);
  const shown = assigned ? possible : possible.slice(page * 6, page * 6 + 6);
  if (assigned && isGroup(assigned)) {
    const code =
      "P" + String(decisions.pairs.indexOf(assigned) + 1).padStart(4, "0");
    return (
      <section className="card pane rc-evidence" aria-label="对账证据">
        <div className="between rc-title">
          <h2>
            {sides[side]} · 原行 {x.row}
          </h2>
          <button
            className="outline"
            onClick={() => open({ type: "原行备注", row: x })}
          >
            {decisions.notes[x.id] ? "编辑备注" : "添加备注"}
          </button>
        </div>
        <div className="pad">
          <div className="between">
            <b>已确认 · {code}</b>
            <button
              className="outline"
              onClick={() => open({ type: "撤销配对", pair: assigned })}
            >
              整组撤销
            </button>
          </div>
          <div className="rc-reason">复核依据　{assigned.note}</div>
          <GroupDetails pair={assigned} ctx={ctx} selected={x} jump={jump} />
        </div>
      </section>
    );
  }
  return (
    <section className="card pane rc-evidence" aria-label="对账证据">
      <div className="between rc-title">
        <h2>
          {sides[side]} · 原行 {x.row}
        </h2>
        <button
          className="outline"
          onClick={() => open({ type: "原行备注", row: x })}
        >
          {decisions.notes[x.id] ? "编辑备注" : "添加备注"}
        </button>
      </div>
      <div className="pad">
        <SourceLine x={x} ctx={ctx} />
        {assigned ? (
          <div className="rc-reason">
            <b>已确认</b>　{assigned.note}
          </div>
        ) : (
          <div className="rc-reason">
            <b className={x.kind === "conflict" ? "hot" : ""}>
              {info.kinds[x.kind]}
            </b>
            　{x.reason}
          </div>
        )}
        <div className="between rc-sub">
          <h3>
            {sides[other]} · {assigned ? "已配对" : "对照记录"}
          </h3>
          <div className="actions">
            {!assigned && (
              <button className="outline" onClick={find}>
                查找拆合
              </button>
            )}
            {!assigned && x.limited && (
              <button
                className="outline"
                onClick={() => {
                  go(0);
                  search("");
                  expand(!all);
                }}
              >
                {all ? "返回推荐" : "查看全部候选"}
              </button>
            )}
          </div>
        </div>
        {!assigned && x.limited && (
          <small className="rc-limit">
            {all
              ? "全部同号或窗口内同向等额记录，按原表顺序排列。"
              : "推荐最多 6 项。等额候选较多时仅比较邻近的 40 行，可展开全部查找。"}{" "}
          </small>
        )}
        {all && !assigned && (
          <input
            type="search"
            aria-label="搜索全部候选"
            placeholder="按对侧索引、户名、流水号或摘要查找"
            value={q}
            onChange={(e) => {
              go(0);
              search(e.target.value);
            }}
          />
        )}
        {!shown.length && (
          <p>
            {all
              ? "没有符合这些条件的对侧记录。"
              : "没有同号或合格的单笔对照。若该笔对应多行，请查找拆合。也可核查导出区间、账号和在途业务，添加备注保留待查事项。"}
          </p>
        )}
        {shown.map((y) => {
          const idMatch = sameRef(x, y),
            sameSign = Math.sign(x.amount) === Math.sign(y.amount);
          const score = x.preview.find((c) => c.id === y.id)?.score;
          const pair =
            side === "bank"
              ? { bank: x.id, book: y.id, note: "" }
              : { bank: y.id, book: x.id, note: "" };
          const bank = rows.get(pair.bank)!,
            book = rows.get(pair.book)!;
          const gap = dayGap(bank, book),
            diff = Math.abs(bank.amount) - Math.abs(book.amount);
          const eligible = compatible(x, y, result.days);
          return (
            <article
              className="rc-candidate"
              key={y.id}
              aria-label={"对照 " + y.id}
            >
              <SourceLine x={y} ctx={ctx} />
              <div className="rc-signals">
                <span>
                  {idMatch
                    ? "同流水号"
                    : x.reference && y.reference
                      ? "流水号不同"
                      : "流水号不全"}
                </span>
                <span className={gap > result.days ? "hot" : ""}>
                  相差 {gap} 天{gap > result.days ? " · 超窗" : ""}
                </span>
                {!sameSign ? (
                  <span className="hot">方向相反</span>
                ) : diff ? (
                  <span className="hot">
                    {bank.amount > 0 ? "收入" : "支出"} · 银行减账面{" "}
                    {amount(diff)} 元
                  </span>
                ) : (
                  <span>同向等额</span>
                )}
                <span>
                  {!x.party || !y.party
                    ? "户名不全"
                    : x.party === y.party
                      ? "同户名"
                      : score != null
                        ? "户名不同 · 相似度 " + score + "/100"
                        : "户名不同"}
                </span>
              </div>
              <div className="between">
                <button className="rc-jump" onClick={() => jump(y)}>
                  查看 {y.id}
                  <ChevronRight size={14} />
                </button>
                {assigned ? (
                  <button
                    className="outline"
                    onClick={() => open({ type: "撤销配对", pair: assigned })}
                  >
                    撤销配对
                  </button>
                ) : (
                  <button
                    className="outline"
                    disabled={!eligible || taken.has(y.id)}
                    onClick={() => open({ type: "确认配对", pairs: [pair] })}
                  >
                    {taken.has(y.id)
                      ? "已被占用"
                      : eligible
                        ? "确认配对"
                        : "不满足配对条件"}
                  </button>
                )}
              </div>
            </article>
          );
        })}
        {all && !assigned && (
          <Pages index={page} count={Math.ceil(possible.length / 6)} go={go} />
        )}
        {shown.length > 0 && !assigned && (
          <small className="rc-limit">
            相似度只影响排序。请查验原始凭据，同额不代表同一交易。
          </small>
        )}
      </div>
    </section>
  );
}
