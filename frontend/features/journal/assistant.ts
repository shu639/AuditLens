import { selectCitations } from "../../shared/assistant/citations";
import type { Action, Subject } from "../../shared/assistant/plans";
import {
  describe,
  label,
  yuan,
  type Result,
  type Entry,
  type Info,
} from "./data";

type Edit = {
  voucher: string;
  refs: string[];
  before: string;
  after: string;
  source: string;
  intent: Action;
  at: number;
  manual: number;
  undo?: number;
};
export type Trail = {
  notes: Record<string, string>;
  manual: Record<string, number>;
  events: Edit[];
};
export const emptyTrail = (): Trail => ({ notes: {}, manual: {}, events: [] });

export function afterReview(t: Trail, id: string): Trail {
  return { ...t, manual: { ...t.manual, [id]: (t.manual[id] ?? 0) + 1 } };
}

export function append(t: Trail, edit: Edit) {
  if (t.events.length >= 1000)
    throw Error("已达千条操作上限，请导出底稿并新建核查。");
  const id = edit.voucher;
  if (
    (t.manual[id] ?? 0) !== edit.manual ||
    edit.before !== (t.notes[id] ?? "") ||
    edit.before === edit.after
  )
    throw Error("人工记录已更新，请重新核对。");
  if (edit.undo !== undefined) {
    const old = t.events[edit.undo - 1];
    if (
      !old ||
      old.voucher !== id ||
      old.undo ||
      old.manual !== edit.manual ||
      old.before !== edit.after ||
      old.intent !== edit.intent ||
      old.source !== edit.source ||
      t.events.slice(edit.undo).some((x) => x.voucher === id)
    )
      throw Error("该清单已有更新，无法覆盖。");
  }
  const notes = { ...t.notes };
  if (edit.after) notes[id] = edit.after;
  else delete notes[id];
  return { notes, manual: t.manual, events: [...t.events, edit] };
}

export function journalSubject(
  r: Result,
  v: Entry | undefined,
  info: Info,
  t: Trail,
  locate: (row: number) => void,
  write: (value: Trail) => void,
): Subject | undefined {
  if (!v || !v.citationRefs?.length) return;
  const refs = v.citationRefs;
  const rows = new Map(v.lines.map((x) => [x.row, x]));
  const evidence = selectCitations(
    refs.flatMap((id, i) => {
      const row = rows.get(Number(id.slice(1)));
      if (!row) return [];
      return [
        {
          id,
          fileId: "journal",
          relevance: 1 - i * 0.1,
          title: r.sheet + " · 原行 " + row.row,
          fact: [
            row.account,
            row.accountName,
            row.debit
              ? "借 " + yuan(row.debit) + " 元"
              : "贷 " + yuan(row.credit) + " 元",
            row.maker && row.checker
              ? row.maker === row.checker
                ? "制审标识相同"
                : "制审标识不同"
              : "制审标识不全",
          ]
            .filter(Boolean)
            .join(" · "),
        },
      ];
    }),
    3,
    3,
  );
  if (evidence.length !== refs.length) return;
  const names = v.flags.map((code) => info.rules[code].name);
  const summary =
    "共 " +
    v.lines.length +
    " 行，借方 " +
    yuan(v.debit) +
    " 元，贷方 " +
    yuan(v.credit) +
    " 元，借减贷 " +
    yuan(v.difference) +
    " 元。";
  const findings = v.flags
    .map((k) => {
      const detail =
        k === "sameUser"
          ? "有 " +
            v.sameRows.length +
            " 行标识一致，首处在第 " +
            v.sameRows[0] +
            " 行"
          : describe(v, k, r);
      return info.rules[k].name + " · " + detail + "。";
    })
    .join("");
  const limitation =
    v.compared < v.lines.length
      ? "有 " +
        (v.lines.length - v.compared) +
        " 行标识不全，无法判断制审是否同人。"
      : "";
  const coverage = r.threshold === null ? "未设置大额门槛。" : "";
  const steps: Subject["steps"] = {};
  for (const code of v.flags) steps[code] = info.rules[code].next;
  const step =
    v.flags.map((code) => info.rules[code].next).join("") ||
    "请核对原始凭据、审批轨迹及入账期间，结合导出条件核实完整性。";
  const signal = v.flags.length > 1 ? "multipleFlags" : (v.flags[0] ?? "clear");
  const request: Record<string, string> = {
    balance: "借贷不平要查哪些材料？",
    duplicate: "这组重复分录要补什么？",
    sameUser: "制审同人怎么查证？",
    weekend: "周末记账要什么资料？",
    large: "大额凭证需要补证吗？",
  };
  const before = t.notes[v.id] ?? "";
  const manual = t.manual[v.id] ?? 0;
  return {
    workspace: "journal",
    revision: r.revision,
    id: v.id,
    guard: r.revision + ":" + manual,
    cursor: t.events.length,
    heading:
      v.id +
      " · " +
      (label(v).length > 35 ? label(v).slice(0, 34) + "…" : label(v)),
    field: "补证清单",
    maxLength: 300,
    evidence,
    omitted: v.lines.length - evidence.length,
    signal,
    label: names.length ? names.length + " 项线索" : "未命中",
    fact:
      summary +
      (findings || "已执行规则未命中，仍需核对原件。") +
      limitation +
      coverage,
    reason:
      "复算依据为整张凭证。" +
      (v.lines.length > evidence.length ? "左栏仅列部分原行。" : "") +
      (v.flags.includes("duplicate")
        ? "同组逐行科目和金额相同，不能据此认定重复支付。"
        : ""),
    short: names.length
      ? "请就" + names.join("、") + "补取原始凭据及授权记录。"
      : "请核实原件及审批轨迹。",
    step,
    steps: { ...steps, proof: step, note: step },
    ideas: [
      "为什么是这个结果？",
      ...v.flags.slice(0, 2).map((k) => request[k]),
      "帮我列补证材料",
    ],
    before,
    jump(id) {
      if (refs.includes(id)) locate(Number(id.slice(1)));
    },
    async save(after, source, intent, undo) {
      const next = append(t, {
        voucher: v.id,
        refs,
        before,
        after,
        source,
        intent,
        manual,
        at: Date.now(),
        ...(undo ? { undo } : {}),
      });
      write(next);
      return next.events.length;
    },
  };
}
