import Big from "big.js";
import type { MeterInput } from "./meterWords";
import type { parseQuantity } from "./quantity";

export const meterExample = "上次1000，本次2250，倍率80，账单98 MWh";
export const meterWarning = "模拟核对 · 缺原始凭证，不作审计结论";
export const boundary =
  "同表、同期间、同计量边界。正向累计 kWh，未换表或回卷，倍率只计一次。";
export const followUp =
  "核对抄表原件和结算明细，查计量点、估抄补差、线损及变损。";
export type MeterValue = {
  input: MeterInput;
  reading: string;
  measured: string;
  billed: string;
  unit: string;
  direction: "多" | "少" | "相等";
  difference: string;
  period: string;
};
export type MeterEntry = {
  action: "确认" | "撤销";
  target: number;
  value: MeterValue | null;
};

function validDay(s: string) {
  if (!/^[1-9]\d{3}-\d\d-\d\d$/.test(s)) return false;
  const date = new Date(s + "T00:00:00Z");
  return !Number.isNaN(date.valueOf()) && date.toISOString().slice(0, 10) === s;
}

// Compare actual endpoints, not duration or just the ending month.
export function periodError(d: MeterInput) {
  const dates = [d.meterFrom, d.meterTo, d.billFrom, d.billTo];
  if (dates.every((x) => !x)) return "";
  if (dates.some((x) => !x)) return "请补齐计量期和账期的四个起止日期。";
  if (!dates.every(validDay)) return "日期无效，请按 YYYY-MM-DD 输入实际日期。";
  if (d.meterFrom > d.meterTo || d.billFrom > d.billTo)
    return "起始日晚于截止日，请核对日期。";
  if (d.meterFrom !== d.billFrom || d.meterTo !== d.billTo)
    return "账期不同，不能核对。请取得同一期间的抄表记录与账单。";
  return "";
}

function reading(s: string) {
  if (s.length > 30 || /[^0-9０-９.． 　]/.test(s)) return "";
  const num = s.normalize("NFKC").trim();
  return /^(0|[1-9]\d{0,10})(?:\.\d{1,6})?$/.test(num) ? num : "";
}

export function checkMeter(
  draft: MeterInput,
  comparable: boolean,
  parseBill: typeof parseQuantity,
): { error: string; value: MeterValue | null } {
  const fail = (error: string) => ({ error, value: null });
  const period = periodError(draft);
  if (period) return fail(period);

  const start = reading(draft.start),
    end = reading(draft.end);
  if (!start || !end)
    return fail(
      "请填起止表底。只用非负 kWh 数字，整数最多 11 位，小数最多 6 位。",
    );
  const delta = new Big(end).minus(start);
  if (delta.lt(0))
    return fail("截止读数小于起始读数。请查倒转、回卷或换表记录，分段核实。");
  const multiplier = reading(draft.multiplier);
  if (!multiplier || !new Big(multiplier).gt(0))
    return fail("请核实正倍率。仅在表底已折算或明确为直读表时填 1。");
  const bill = parseBill(draft.bill);
  if (!bill)
    return fail("请填唯一的非负账单电量并带单位，如 98 MWh 或 98000 度。");
  if (!comparable) return fail("请先确认两组数据可以直接比较。");
  const measured = delta.times(multiplier);
  const difference = measured.minus(bill.kwh);
  return {
    error: "",
    value: {
      input: { ...draft, start, end, multiplier, bill: bill.expression },
      reading: delta.toFixed(),
      measured: measured.toFixed(),
      billed: bill.kwh,
      unit: bill.unit,
      difference: difference.abs().toFixed(),
      direction: difference.eq(0) ? "相等" : difference.gt(0) ? "多" : "少",
      period: draft.meterFrom
        ? "起止日期相同，已人工确认"
        : "日期未提供，已人工确认同期间",
    },
  };
}

export function meterRows(history: MeterEntry[]) {
  const header = [
    "用途",
    "记录号",
    "操作",
    "撤销记录号",
    "计量起始",
    "计量截止",
    "账期起始",
    "账期截止",
    "期间依据",
    "人工确认前提",
    "起始表底 kWh",
    "截止表底 kWh",
    "读数差 kWh",
    "倍率",
    "计量复算 kWh",
    "账单原电量",
    "原单位",
    "账单 kWh",
    "复算相对账单",
    "差额绝对值 kWh",
    "复算式",
    "待补证",
  ];
  return [
    header,
    ...history.map(({ action, target, value: v }, i) => [
      meterWarning,
      i + 1,
      action,
      target || "",
      ...(v
        ? [
            v.input.meterFrom,
            v.input.meterTo,
            v.input.billFrom,
            v.input.billTo,
            v.period,
            boundary,
            v.input.start,
            v.input.end,
            v.reading,
            v.input.multiplier,
            v.measured,
            v.input.bill,
            v.unit,
            v.billed,
            v.direction,
            v.difference,
            "(" +
              v.input.end +
              " − " +
              v.input.start +
              ") × " +
              v.input.multiplier +
              " − " +
              v.billed,
          ]
        : Array(header.length - 5).fill("")),
      followUp,
    ]),
  ];
}
