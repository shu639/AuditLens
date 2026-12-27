export type Rule = { name: string; test: string; next: string };
export type Info = {
  rules: Record<string, Rule>;
  version: string;
  samples: [string, string][];
};
export type Review = { status: string; note: string };
export type Reviews = Record<string, Review>;
type Line = {
  row: number;
  account: string;
  accountName: string;
  memo: string;
  debit: number;
  credit: number;
  maker: string;
  checker: string;
};
export type Entry = {
  id: string;
  book: string;
  kind: string;
  date: string;
  number: string;
  debit: number;
  credit: number;
  difference: number;
  size: number;
  compared: number;
  sameRows: number[];
  group?: string;
  flags: string[];
  citationRefs: string[];
  lines: Line[];
};
export const controls = {
  rows: "分录行数",
  debit: "借方合计",
  credit: "贷方合计",
};
type Totals = Record<keyof typeof controls, number>;
export type Result = {
  name: string;
  sheet: string;
  digest: string;
  revision: string;
  version: string;
  controls: Partial<Totals>;
  columns: Record<string, string>;
  threshold: number | null;
  totals: Totals & { vouchers: number; compared: number; flagged: number };
  groups: Record<string, string[]>;
  entries: Entry[];
  counts: Record<string, number>;
};

export const base = "/api/journal/";
export const statuses = ["需补证", "已解释", "确认差异"];
const money = new Intl.NumberFormat("zh-CN", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
export const yuan = (cents: number) => money.format(cents / 100);
export const label = (v: Entry) =>
  v.kind ? v.kind + " · " + v.number : "凭证 " + v.number;
export const controlKeys = Object.keys(controls) as (keyof Totals)[];
export function describe(v: Entry, code: string, result: Result) {
  switch (code) {
    case "balance":
      return "借方减贷方 " + yuan(v.difference) + " 元";
    case "sameUser":
      return "第 " + v.sameRows.join("、") + " 行制单与审核标识相同";
    case "duplicate":
      return (
        "同组 " +
        result.groups[v.group!].length +
        " 张，逐行科目与借贷金额组合相同"
      );
    case "weekend":
      return (
        "记账日为" + (new Date(v.date).getUTCDay() === 6 ? "星期六" : "星期日")
      );
    case "large":
      return (
        "比较值 " +
        yuan(v.size) +
        " 元，门槛 " +
        yuan(result.threshold!) +
        " 元"
      );
  }
}
export function requestData(
  file: File | undefined,
  example: number | undefined,
  options: Record<string, string>,
) {
  const form = new FormData();
  if (example !== undefined) form.append("example", String(example));
  else if (file) form.append("ledger", file);
  for (const [key, value] of Object.entries(options))
    if (value.trim()) form.append(key, value);
  return form;
}
export async function send(path: "check" | "export", body: FormData) {
  const response = await fetch(base + path, {
    method: "POST",
    headers: { "X-Audit": "1" },
    body,
  });
  if (!response.ok)
    throw Error(
      (await response.json().catch(() => null))?.detail || "核查服务暂不可用",
    );
  return response;
}
