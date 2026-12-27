import { useState } from "react";
import { Pages } from "./Pages";
import { Modal } from "../../shared/Desk";
import {
  amount,
  ids,
  members,
  isGroup,
  type SinglePair,
  both,
  dayGap,
  direction,
  showAmount,
  sideOf,
  sides,
  totals,
  type Context,
  type Decisions,
  type Line,
  type Pair,
} from "./data";

export type Action =
  | { type: "核对范围" }
  | { type: "确认配对"; pairs: [Pair] }
  | { type: "批量复核"; pairs: SinglePair[] }
  | { type: "原行备注"; row: Line }
  | { type: "撤销配对"; pair: Pair };

function Scope({ ctx }: { ctx: Context }) {
  const { result: r, taken } = ctx;
  return (
    <>
      <h3>导入与未确认金额 · 人民币元</h3>
      <table>
        <thead>
          <tr>
            <th>来源</th>
            <th>笔数</th>
            <th>收入</th>
            <th>支出</th>
            <th>未确认收入</th>
            <th>未确认支出</th>
          </tr>
        </thead>
        <tbody>
          {both.map((s) => {
            const t = totals(r[s], taken);
            return (
              <tr key={s}>
                <td>{sides[s]}</td>
                <td>{r[s].length}</td>
                <td>{amount(t.income)}</td>
                <td>{amount(t.expense)}</td>
                <td>{amount(t.openIncome)}</td>
                <td>{amount(t.openExpense)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p>
        按企业收支口径单独列示。只有已确认的原行会从未确认金额中扣除。请与两侧来源系统的独立汇总和期间核对，文件内金额一致仍可能漏导。
      </p>
      {both.map((s) => {
        const src = r.sources[s];
        const dates = r[s].map((x) => x.date).sort();
        return (
          <article key={s}>
            <b>
              {sides[s]} · {src.name}
            </b>
            <p>
              首表「{src.sheet}」 · {dates[0]} 至 {dates.at(-1)} ·{" "}
              {new Set(r[s].map((x) => x.account)).size} 个账号
            </p>
            <small>原件 SHA-256</small>
            <div className="rc-digest">{src.digest}</div>
          </article>
        );
      })}
      <p>
        版本 {r.version} · 日期相差不超过 {r.days}{" "}
        天。账号和流水号须核对原始格式。币种未列明时按人民币处理。
      </p>
    </>
  );
}

export function SourceLine({ x, ctx }: { x: Line; ctx: Context }) {
  const side = sideOf(x);
  return (
    <div className="rc-source">
      <div className="between">
        <b>{x.party || "未列户名"}</b>
        <strong>{showAmount(x.amount)}</strong>
      </div>
      <small>
        {sides[side]} · {x.id} · {ctx.result.sources[side].sheet} 第 {x.row} 行
        · {x.date}
      </small>
      <div>
        账号 {x.account}　流水号 {x.reference || "未提供"}
        {x.voucher && "　凭证 " + x.voucher}
      </div>
      {x.memo && <div className="rc-memo">摘要　{x.memo}</div>}
      {ctx.decisions.notes[x.id] && (
        <div className="quote">备注　{ctx.decisions.notes[x.id]}</div>
      )}
    </div>
  );
}

export function GroupDetails({
  ctx,
  pair,
  selected,
  jump,
}: {
  ctx: Context;
  pair: Pair;
  selected?: Line;
  jump?: (x: Line) => void;
}) {
  const banks = ids(pair.bank),
    books = ids(pair.book);
  const total = banks.reduce((sum, id) => sum + ctx.rows.get(id)!.amount, 0);
  return (
    <div className="rc-group">
      <div className="between rc-group-total">
        <b>
          银行 {banks.length} 笔 · 账面 {books.length} 笔
        </b>
        <strong>{showAmount(total)}</strong>
      </div>
      {members(pair).map((id) => {
        const x = ctx.rows.get(id)!;
        return (
          <div key={id} className="rc-group-line">
            <SourceLine ctx={ctx} x={x} />
            {jump &&
              (selected === x ? (
                <small>当前原行</small>
              ) : (
                <button className="rc-jump" onClick={() => jump(x)}>
                  查看 {id}
                </button>
              ))}
          </div>
        );
      })}
    </div>
  );
}

export function Review({
  ctx,
  task,
  save,
  close,
}: {
  ctx: Context;
  task: Action;
  save: (data: Decisions) => void;
  close: () => void;
}) {
  const { decisions, rows } = ctx;
  const [text, write] = useState(
    task.type === "原行备注" ? decisions.notes[task.row.id] || "" : "",
  );
  const [page, go] = useState(0);
  const note = text.trim();
  const isPair = "pairs" in task;
  function submit() {
    if (task.type === "原行备注") {
      const notes = { ...decisions.notes };
      if (note) notes[task.row.id] = note;
      else delete notes[task.row.id];
      save({ ...decisions, notes });
    } else if (task.type === "撤销配对")
      save({
        ...decisions,
        pairs: decisions.pairs.filter((x) => x !== task.pair),
      });
    else if (isPair && note)
      save({
        ...decisions,
        pairs: [...decisions.pairs, ...task.pairs.map((p) => ({ ...p, note }))],
      });
    close();
  }
  const single =
    task.type === "确认配对"
      ? task.pairs[0]
      : task.type === "撤销配对"
        ? task.pair
        : null;
  return (
    <Modal title={task.type} busy={false} dismiss={close}>
      {task.type === "核对范围" ? (
        <Scope ctx={ctx} />
      ) : (
        <>
          {single && isGroup(single) ? (
            <>
              <GroupDetails ctx={ctx} pair={single} />
              <p>
                {task.type === "撤销配对"
                  ? "撤销会释放整组原行并移除配对依据，独立备注保留。"
                  : "双方合计相等。请逐行核对账号、户名、日期、回单和凭证后再确认，整组原行将一起占用。"}
              </p>
            </>
          ) : (
            single && (
              <>
                <SourceLine x={rows.get(ids(single.bank)[0])!} ctx={ctx} />
                <SourceLine x={rows.get(ids(single.book)[0])!} ctx={ctx} />
                {task.type === "撤销配对" ? (
                  <p>
                    这两笔将重新计入未确认收支，配对依据会被移除。原行备注保留。
                  </p>
                ) : (
                  <p>
                    请核对回单与凭证的交易对象、流水号和入账期间。相差{" "}
                    {dayGap(
                      rows.get(ids(single.bank)[0])!,
                      rows.get(ids(single.book)[0])!,
                    )}{" "}
                    天，确认后双方原行不可重复使用。
                  </p>
                )}
              </>
            )
          )}
          {task.type === "批量复核" && (
            <>
              <p>
                以下 {task.pairs.length}{" "}
                对来自当前筛选结果。要求同日、同账号、同向、等额、非空户名完全相同、双方流水号唯一且一致，双方均无备注。请核实后填写共用依据。
              </p>
              <div key={page} className="rc-bulk">
                <table>
                  <thead>
                    <tr>
                      <th>原行索引与日期</th>
                      <th>流水号与账号</th>
                      <th>对方户名与凭证</th>
                      <th>方向</th>
                      <th>金额</th>
                    </tr>
                  </thead>
                  <tbody>
                    {task.pairs.slice(page * 50, page * 50 + 50).map((x) => {
                      const r = rows.get(x.bank)!;
                      return (
                        <tr key={x.bank}>
                          <td>
                            {x.bank} / {x.book}
                            <small>{r.date}</small>
                          </td>
                          <td>
                            {r.reference}
                            <small>{r.account}</small>
                          </td>
                          <td>
                            {r.party}
                            <small>
                              {rows.get(x.book)!.voucher || "未列凭证号"}
                            </small>
                          </td>
                          <td>{direction(r.amount)}</td>
                          <td>{amount(Math.abs(r.amount))}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <Pages
                index={page}
                count={Math.ceil(task.pairs.length / 50)}
                go={go}
              />
            </>
          )}
          {task.type === "原行备注" && <SourceLine x={task.row} ctx={ctx} />}
          {task.type !== "撤销配对" && (
            <label className="rc-review">
              {isPair ? "复核依据" : "核查备注"}
              <textarea
                rows={3}
                maxLength={240}
                value={text}
                onChange={(e) => write(e.target.value)}
                placeholder={
                  isPair
                    ? "填写核对的回单、凭证及确认理由"
                    : "记录待补证事项，清空后保存可移除备注"
                }
              />
              <small>最多 240 字，意见仅在本页保留，离开前请导出。</small>
            </label>
          )}
          <div className="between">
            <button className="outline" onClick={close}>
              取消
            </button>
            <button
              className="primary"
              disabled={isPair && !note}
              onClick={submit}
            >
              {task.type === "撤销配对"
                ? "确认撤销"
                : task.type === "原行备注"
                  ? "保存备注"
                  : task.type === "批量复核"
                    ? "确认本批"
                    : "保存配对"}
            </button>
          </div>
        </>
      )}
    </Modal>
  );
}
