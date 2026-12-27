import { selectCitations } from "../../shared/assistant/citations";
import type { Action, Subject } from "../../shared/assistant/plans";

type Target = {
  id: string;
  revision: string;
  signal: string;
  label: string;
  fact: string;
  reason: string;
  step: string;
  proof: string;
  factor: string;
  correction: string;
  short: string;
  before: string;
  closed: boolean;
  refs: number[];
  rows: number[];
};
type Row = {
  row: number;
  sheet: string;
  month: string;
  power: string;
  factor: string;
  calc?: string;
  electric: string;
};
type Case = {
  version: number;
  log: unknown[];
  chunks: { page: number; text: string }[];
  ledger: Row[];
  result: { rows: Row[] };
  reviewTargets: Record<string, Target>;
};
type Focus = (value: { rows?: number[]; refs?: number[] }) => void;

export function opinionEdit(
  c: Case,
  id: string,
  after: string,
  source: string,
  intent: Action,
  undo?: number,
) {
  return {
    target: id,
    version: c.version,
    cursor: c.log.length,
    revision: c.reviewTargets[id].revision,
    after,
    source,
    intent,
    confirmed: true,
    ...(undo ? { undo } : {}),
  };
}

export function carbonSubject(
  c: Case,
  id: string,
  focus: Focus,
  submit: (input: ReturnType<typeof opinionEdit>) => Promise<number>,
): Subject | undefined {
  const target = c.reviewTargets?.[id];
  if (!target) return;
  const pages = target.refs.flatMap((index, i) => {
    const chunk = c.chunks[index];
    return chunk
      ? [
          {
            id: "E" + String(index + 1).padStart(5, "0"),
            fileId: "report",
            relevance: 1 - i * 0.02,
            title: "报告 P" + chunk.page + " · E" + (index + 1),
            fact: chunk.text.slice(0, 185),
          },
        ]
      : [];
  });
  const rows = target.rows.flatMap((index, i) => {
    const r = c.ledger.find((x) => x.row === index);
    if (!r) return [];
    const result = c.result.rows.find((x) => x.row === index);
    return [
      {
        id: "T" + String(index).padStart(4, "0"),
        fileId: "ledger",
        relevance: 0.99 - i * 0.02,
        title: r.sheet + " · 原行 " + index + " · " + r.month,
        fact:
          "电量 " +
          (r.power || "未填") +
          " kWh · 原填因子 " +
          (r.factor || "未填") +
          " kgCO₂e/kWh · 复算 " +
          (result?.calc ?? "未计算") +
          " tCO₂e",
      },
    ];
  });
  const evidence = selectCitations([...pages, ...rows], 3, 3);
  const monthly = target.signal === "missing" || target.signal === "monthly";
  return {
    workspace: "carbon",
    id,
    revision: target.revision,
    guard: target.revision,
    cursor: c.log.length,
    heading: target.label + " · V" + c.version,
    label: monthly ? "月度复核" : "审计发现",
    signal: target.signal,
    evidence,
    omitted: target.rows.length + target.refs.length - evidence.length,
    fact: target.fact,
    short: target.short,
    step: target.step,
    reason: "核查依据 · " + target.reason,
    steps: {
      proof: target.proof,
      correct: target.correction,
      factor: target.signal === "missing" ? target.proof : target.factor,
    },
    ideas: [
      "为什么是这个结果？",
      "请列出补证材料",
      target.signal === "monthly" ? "这个因子如何核对？" : "这个结果要改正",
    ],
    before: target.before,
    field: "复核意见",
    maxLength: 1200,
    closed: target.closed,
    evidenceFirst: true,
    jump(ref) {
      if (!evidence.some((e) => e.id === ref)) return;
      const n = Number(ref.slice(1));
      focus(ref[0] === "E" ? { refs: [n - 1] } : { rows: [n] });
    },
    save: (text, source, intent, undo) =>
      submit(opinionEdit(c, id, text, source, intent, undo)),
  };
}
