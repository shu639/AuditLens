import { selectCitations } from "../../shared/assistant/citations";
import type { Subject } from "../../shared/assistant/plans";
import {
  amount,
  dayGap,
  ids,
  isGroup,
  members,
  opposite,
  sameRef,
  showAmount,
  sideOf,
  sides,
  type Context,
  type Decisions,
  type Line,
} from "./data";

export function bankSubject(
  ctx: Context,
  x: Line,
  jump: (x: Line) => void,
  save: (d: Decisions) => void,
): Subject {
  const { result, info, taken, decisions, rows } = ctx;
  const paired = taken.get(x.id);
  const counterparts = paired
    ? ids(paired[opposite(sideOf(x))])
    : x.preview.map((c) => c.id);
  const evidence = selectCitations(
    [x, ...counterparts.map((id) => rows.get(id)!)].map((row, i) => ({
      id: row.id,
      fileId: sideOf(row),
      relevance: i === 0 ? 1 : 0.99 - i / 100,
      title: sides[sideOf(row)] + " · 原行 " + row.row,
      fact: showAmount(row.amount) + " 元",
    })),
  );
  const y = rows.get(counterparts[0]);
  const signal = paired ? "confirmed" : x.kind;
  const label = paired ? "已确认" : info.kinds[x.kind];
  const short = x.id + " · " + label + "。";
  let fact = short + " " + x.reason + "。";
  let step = "请核实回单、凭证、往来对象及交易日期，留存支持材料。";
  if (paired) {
    fact = x.id + " 已确认" + (isGroup(paired) ? "拆合" : "单笔") + "配对。";
    step = "请对照配对明细和原始回单复核，必要时在原工作台撤销整组。";
  } else if (x.kind === "unmatched") {
    fact =
      x.id +
      " " +
      showAmount(x.amount) +
      " 元。在当前窗口内未找到合格的单笔对照。";
    step = "请核查导入范围、期后回单及拆合付款，不能仅凭未达认定漏记。";
  } else if (x.kind === "multiple" || x.sameRef > 1) {
    step =
      "请逐笔查验所列回单、凭证及业务依据。同额或同号不能单独证明对应关系。";
  } else if (y) {
    const bank = sideOf(x) === "bank" ? x : y;
    const book = sideOf(x) === "bank" ? y : x;
    if (Math.sign(bank.amount) !== Math.sign(book.amount)) {
      fact = bank.id + " 与 " + book.id + " 收付方向相反，不能直接配对。";
      step = "请查原交易及冲正记录，核对是否误用收付方向。";
    } else if (sameRef(x, y) && x.amount !== y.amount) {
      const diff = Math.abs(bank.amount) - Math.abs(book.amount);
      fact =
        bank.id +
        " " +
        showAmount(bank.amount) +
        " 元，" +
        book.id +
        " " +
        showAmount(book.amount) +
        " 元。同号金额按绝对值计算，银行减账面 " +
        amount(diff) +
        " 元。";
      step = "请对照回单和记账凭证核实差额构成，暂不确认配对。";
    } else if (dayGap(x, y) > result.days) {
      fact =
        x.id +
        " 与 " +
        y.id +
        " 相差 " +
        dayGap(x, y) +
        " 天，超过 " +
        result.days +
        " 天窗口。";
      step = "请核查业务日期、入账期间和期后回单。";
    } else if (!sameRef(x, y)) {
      step = "同额不能证明为同一笔，需补查流水号和双方原始凭证。";
    }
  }
  return {
    workspace: "bank",
    revision: result.revision,
    id: x.id,
    signal,
    label,
    heading: sides[sideOf(x)] + " · 原行 " + x.row,
    evidence,
    omitted: Math.max(
      0,
      Math.max(paired ? 0 : x.count, counterparts.length) -
        (evidence.length - 1),
    ),
    fact,
    short,
    step,
    before: decisions.notes[x.id] ?? "",
    guard: paired ? members(paired).join(",") : signal,
    field: "原行备注",
    maxLength: 240,
    jump: (id) => jump(rows.get(id)!),
    save: (note) => {
      const notes = { ...decisions.notes };
      if (note) notes[x.id] = note;
      else delete notes[x.id];
      save({ ...decisions, notes });
    },
  };
}
