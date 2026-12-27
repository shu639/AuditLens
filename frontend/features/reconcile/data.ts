export const origin = "/api/reconcile/";
export const sides = { bank: "银行流水", book: "账面收付" } as const;
export type Side = keyof typeof sides;
export const both = Object.keys(sides) as Side[];
export const opposite = (side: Side): Side =>
  side === "bank" ? "book" : "bank";
export type Info = {
  version: string;
  kinds: Record<string, string>;
  examples: [string, string][];
};
export type Line = {
  id: string;
  row: number;
  account: string;
  date: string;
  amount: number;
  reference: string;
  party: string;
  memo: string;
  voucher: string;
  kind: string;
  reason: string;
  count: number;
  sameRef: number;
  preview: { id: string; score: number | null }[];
  limited: boolean;
};
export type Sources = Record<
  Side,
  { name: string; sheet: string; digest: string }
>;
export type Result = Record<Side, Line[]> & {
  sources: Sources;
  version: string;
  revision: string;
  days: number;
};
export type Files = Partial<Record<Side, File>>;
export type SinglePair = { bank: string; book: string; note: string };
export type Pair =
  | SinglePair
  | { bank: string[]; book: string; note: string }
  | { bank: string; book: string[]; note: string };
export const ids = (value: string | string[]) =>
  Array.isArray(value) ? value : [value];
export const isGroup = (p: Pair) =>
  Array.isArray(p.bank) || Array.isArray(p.book);
export const members = (p: Pair) => [...ids(p.bank), ...ids(p.book)];
export type Proposals = {
  anchor: string;
  revision: string;
  eligible: number;
  eligibleIds: string[];
  searched: number;
  visited: number;
  collected: number;
  limits: {
    parts: number;
    pool: number;
    nodes: number;
    collect: number;
    results: number;
  };
  cutoffs: ("pool" | "nodes" | "collect" | "results")[];
  groups: string[][];
};
export type Find = (anchor: string, signal: AbortSignal) => Promise<Proposals>;
export type Decisions = { pairs: Pair[]; notes: Record<string, string> };
export const empty: Decisions = { pairs: [], notes: {} };
export type Context = {
  result: Result;
  info: Info;
  rows: Map<string, Line>;
  taken: Map<string, Pair>;
  decisions: Decisions;
};
export const sideOf = (row: Line): Side =>
  row.id.startsWith("B") ? "bank" : "book";
export const dayGap = (a: Line, b: Line) =>
  Math.abs(Date.parse(a.date) - Date.parse(b.date)) / 86400000;
export const compatible = (a: Line, b: Line, days: number) =>
  a.account === b.account && a.amount === b.amount && dayGap(a, b) <= days;
export const sameRef = (a: Line, b: Line) =>
  a.account === b.account && !!a.reference && a.reference === b.reference;
const fmt = new Intl.NumberFormat("zh-CN", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
export const amount = (value: number) => fmt.format(value / 100);
export const direction = (value: number) => (value > 0 ? "收入" : "支出");
export const showAmount = (value: number) =>
  direction(value) + " " + amount(Math.abs(value));
export const matches = (x: Line, s: string) =>
  [x.id, x.account, x.party, x.reference, x.voucher, x.memo, x.date]
    .join(" ")
    .toLowerCase()
    .includes(s.trim().toLowerCase());
export function totals(lines: Line[], taken: Map<string, Pair>) {
  let income = 0,
    expense = 0,
    openIncome = 0,
    openExpense = 0,
    used = 0;
  for (const x of lines) {
    if (x.amount > 0) income += x.amount;
    else expense -= x.amount;
    if (taken.has(x.id)) used++;
    else if (x.amount > 0) openIncome += x.amount;
    else openExpense -= x.amount;
  }
  return {
    income,
    expense,
    openIncome,
    openExpense,
    used,
    unpaired: lines.length - used,
  };
}
export function payload(
  files: Files,
  example: number | undefined,
  days: number,
  review?: { revision: string; decisions: Decisions },
) {
  const form = new FormData();
  form.append("days", String(days));
  if (example !== undefined) form.append("example", String(example));
  else
    for (const side of both) if (files[side]) form.append(side, files[side]!);
  if (review) {
    form.append("revision", review.revision);
    form.append(
      "decisions",
      new Blob([JSON.stringify(review.decisions)], {
        type: "application/json",
      }),
      "decisions.json",
    );
  }
  return form;
}
export async function send(path: string, body: FormData, signal?: AbortSignal) {
  const response = await fetch(origin + path, {
    method: "POST",
    signal,
    body,
    headers: { "X-Audit": "1" },
  });
  if (!response.ok)
    throw Error(
      (await response.json().catch(() => null))?.detail ||
        "对账服务暂不可用，请检查连接",
    );
  return response;
}
