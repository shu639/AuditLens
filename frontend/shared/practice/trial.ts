// MEE / NBS announcement No. 47 (2025). The last two attachment tables
// do not describe geographic averages. Keep published trailing zeros.
export const reference = {
  date: "2025-12-31",
  year: "2023",
  unit: "kgCO2/kWh",
  title: "生态环境部、国家统计局公告 2025 年第 47 号",
  notice:
    "https://www.mee.gov.cn/xxgk2018/xxgk/xxgk01/202512/t20251231_1139517.html",
  pdf: "https://www.mee.gov.cn/xxgk2018/xxgk/xxgk01/202512/W020251231726284332528.pdf",
  guidance: "https://www.mee.gov.cn/ywdt/zbft/202601/t20260105_1139911.shtml",
  product:
    "https://www.mee.gov.cn/xxgk2018/xxgk/xxgk01/202510/W020251024569470952545.pdf",
} as const;
export const levels = ["全国", "区域", "省级"];
export type Factor = {
  region: string;
  factor: string;
  table: number;
  page: number;
};
const rows: [string, string, number, number][] = [
  ["全国", "0.5306", 1, 1],
  ["华北", "0.6361", 2, 1],
  ["东北", "0.5122", 2, 1],
  ["华东", "0.5500", 2, 1],
  ["华中", "0.5271", 2, 1],
  ["西北", "0.5543", 2, 1],
  ["南方", "0.4042", 2, 1],
  ["西南", "0.2472", 2, 1],
  ["北京", "0.5554", 3, 1],
  ["天津", "0.6796", 3, 1],
  ["河北", "0.6516", 3, 1],
  ["山西", "0.6634", 3, 1],
  ["内蒙古", "0.6479", 3, 1],
  ["辽宁", "0.4878", 3, 1],
  ["吉林", "0.4671", 3, 1],
  ["黑龙江", "0.5229", 3, 1],
  ["上海", "0.5737", 3, 1],
  ["江苏", "0.5827", 3, 1],
  ["浙江", "0.4974", 3, 2],
  ["安徽", "0.6553", 3, 2],
  ["福建", "0.4211", 3, 2],
  ["江西", "0.5836", 3, 2],
  ["山东", "0.6191", 3, 2],
  ["河南", "0.5897", 3, 2],
  ["湖北", "0.4044", 3, 2],
  ["湖南", "0.4976", 3, 2],
  ["广东", "0.4419", 3, 2],
  ["广西", "0.4476", 3, 2],
  ["海南", "0.3648", 3, 2],
  ["重庆", "0.5581", 3, 2],
  ["四川", "0.1564", 3, 2],
  ["贵州", "0.5683", 3, 2],
  ["云南", "0.1333", 3, 2],
  ["陕西", "0.6335", 3, 2],
  ["甘肃", "0.4471", 3, 2],
  ["青海", "0.1796", 3, 2],
  ["宁夏", "0.6187", 3, 2],
  ["新疆", "0.6021", 3, 2],
];
export const factors: Factor[] = rows.map(([region, factor, table, page]) => ({
  region,
  factor,
  table,
  page,
}));
export const example = "2023年江苏用电十万度，按地点法试算";
export type Assumptions = {
  amount: string;
  region: string;
  year: string;
  method: string;
};
export const empty: Assumptions = {
  amount: "",
  region: "",
  year: "",
  method: "",
};
export const purpose = "地点法";
export const warning = "情景试算 · 未核验凭证，不作正式审计证据";
export const missing =
  "需补电费结算单、抄表记录、计量与组织边界、适用核算指南及因子选用依据。";
const regionPattern = new RegExp(factors.map((x) => x.region).join("|"), "g");
const symbol = /[零〇一二两三四五六七八九十百千万亿\d]/;
export function trialIntent(s: string) {
  const v = s.normalize("NFKC");
  return (
    /用电试算|电力试算|电量试算|按用电量试算/.test(v) ||
    (/(?:用电|电量|外购电|电力)/.test(v) &&
      /(?:排放|地点法|市场法|碳足迹|试算)/.test(v)) ||
    (symbol.test(v) &&
      /(?:\d|[零〇一二两三四五六七八九十百千万亿])\s*度|瓦时|[kmg]wh|用电|电量|外购电|电力|地点法|市场法|碳足迹/i.test(
        v,
      ))
  );
}
const blockedProduct =
  "产品碳足迹含生命周期环节。请核实产品边界和专用依据，不能套用地点法。";
const blockedMarket =
  "市场法需核对电力交易与环境权益凭证。请按适用指南另行核查。";
const badYear = "只收录 2023 年地点法数据。跨年使用请核实项目指南和适用依据。";
const badRegion =
  "该地域未收录或有多个地点。请核实地域和选用层级，不自动套用全国值。";
const badAmount = "请一次只填一个明确电量并带单位，如 10万度 或 100 MWh。";
export function problem(d: Assumptions, validAmount: boolean) {
  if (d.method === "产品碳足迹") return blockedProduct;
  if (d.method === "市场法") return blockedMarket;
  if (d.year && d.year !== reference.year) return badYear;
  if (!d.amount) return "请补充用电量和单位，例如十万度。";
  if (!validAmount) return badAmount;
  if (!d.region || !factors.some((x) => x.region === d.region))
    return "请选择因子适用的地理范围。";
  if (!d.year) return "请确认试算用电年度。";
  if (d.method !== purpose)
    return "请选择核算方法。按地理位置核算用电间接排放时，可选地点法。";
  return "";
}

// Recognize only explicit edits. Unknown words, extra numbers, negatives,
// products and mixed years block the whole turn, never just the first value.
export function interpret(raw: string, previous: Assumptions = empty) {
  const draft = { ...previous };
  const reject = (error: string) => ({ draft: { ...empty }, error });
  if (
    /[^\d０-９〇]/u.test(
      raw
        .replace(/CO₂/gi, "")
        .match(/\p{Number}/gu)
        ?.join("") ?? "",
    )
  )
    return reject(badAmount);
  let text = raw.normalize("NFKC").trim();
  if (!text) return { draft, error: "" };
  if (text.length > 240) return reject("请缩短问题后重试。");
  if (/生命周期|碳足迹|产品法|carbon\s*footprint/i.test(text))
    return reject(blockedProduct);
  if (
    /市场|绿电|绿证|非化石|化石能源|market|抵销|抵消|自发|上网电量|售电/.test(
      text,
    )
  )
    return reject(blockedMarket);
  if (/直接排放|co2e|二氧化碳当量|排放因子\s*[为是:=]?\s*\d|[\/÷]/i.test(text))
    return reject(
      "本试算只计算 CO₂，不接受自填因子或 CO₂e。请核实单位和来源。",
    );
  if (/西藏|港澳|香港|澳门|台湾|境外|国外|澳門|臺灣/.test(text))
    return reject(badRegion);
  if (
    /[-−+~～–—%*×=]|负|不是|不要|不按|不含|不确定|大于|小于|超过|至少|至多|左右|大概|约|每月|每天|去年|今年|明年|上年|本年/.test(
      text,
    )
  )
    return reject(
      "请先核实期间和唯一的非负电量，不能按区间、相对日期或推测值计算。",
    );
  text = text.replace(
    /广西壮族自治区|新疆维吾尔自治区|宁夏回族自治区/g,
    (name) => name.slice(0, 2) + "自治区",
  );
  const loc = text.match(regionPattern) ?? [];
  if (loc.length > 1) return reject(badRegion);
  if (loc.length) {
    draft.region = loc[0];
    text = text.replace(regionPattern, " ");
  }
  // A province is not a proxy for its electrical region. Check an
  // explicit level even when a later edit only changes the quantity.
  const level = factors.find((f) => f.region === draft.region)?.table;
  if (
    (/区域|按地区|地区平均/.test(text) && level !== 2) ||
    (/(?:省|市|自治区)/.test(text) && level !== 3) ||
    (/市/.test(text) &&
      !["北京", "上海", "天津", "重庆"].includes(draft.region))
  )
    return reject("地名和因子层级不一致。请明确选择全国、区域或省级中的一项。");
  const methodGiven = /地点法|位置法|地理位置法/.test(text);
  if (methodGiven) {
    draft.method = purpose;
    text = text.replace(/地理位置法|地点法|位置法/g, " ");
  }
  text = text.replace(/二[零〇]二三(?=\s*年|$)/g, "2023");
  const years = Array.from(text.matchAll(/(?<!\d)(\d{4})\s*年(?:度)?/g));
  if (years.length > 1) return reject(badYear);
  if (years.length) {
    draft.year = years[0][1];
    text = text.replace(years[0][0], " ");
  } else if (/^(\d{4})$/.test(text.trim()) && text.trim().startsWith("20")) {
    draft.year = text.trim();
    text = "";
  }
  // Strip CO2 only as part of a question, not as a numeric factor.
  text = text.replace(/CO2/gi, "二氧化碳");
  const readings = Array.from(
    text.matchAll(
      /[0-9零〇一二两三四五六七八九十百千万亿点.,]+(?:\s*[万亿])?\s*(?:度电?|千瓦时|兆瓦时|吉瓦时|[kKmMgG][wW][hH])/g,
    ),
  );
  if (readings.length > 1) return reject(badAmount);
  if (readings.length) {
    const token = readings[0][0];
    // NFKC folds Chinese list punctuation to commas. Only trim a leading
    // separator; internal commas must pass thousands-group validation.
    draft.amount = token.replace(/^,+/, "").trim();
    text = text.replace(token, " ");
  }
  const rest = text.replace(
    /二氧化碳|碳排放量?|排放量?|外?购电力|外?购电量?|电力消费|用电量?|用了|用掉|消耗|耗电量?|耗用|电量|电力|多少|千克|公斤|吨|地理位置|核算方法|核算|间接|的|为|是|有|了|在|按|用|省级|省|地区|区域级?|市|自治区|平均|这笔|这次|本次|我们|我|帮忙|请问|请|帮|想知道|想|可以|能|把|一下|改为|改成|换成|改到|换到|改|换|调整|一共|总计|合计|共计|共|全年|年|来|试算|计算|算算|算|怎么|等于|产生|对应|多少|呢|吗|啊|[？?！!,。:、\s]/g,
    "",
  );
  if (
    rest ||
    (!readings.length &&
      !years.length &&
      !loc.length &&
      !methodGiven &&
      draft.year === previous.year)
  ) {
    return reject(
      symbol.test(rest)
        ? badAmount
        : "暂时无法确定这次修改。请明确电量、地区、年度或方法，或直接点选。",
    );
  }
  return { draft, error: "" };
}

export type Estimate = Factor & {
  expression: string;
  unit: string;
  kwh: string;
  result: string;
};
export type Entry = {
  action: "确认" | "撤销";
  target: number;
  value: Estimate | null;
};
export function trialCsv(records: Entry[]) {
  const header = [
    "用途",
    "记录号",
    "操作",
    "撤销记录号",
    "原电量",
    "原单位",
    "折合 kWh",
    "地域",
    "层级",
    "试算年度",
    "核算方法",
    "因子数据年度",
    "因子原值",
    "因子单位",
    "复算式",
    "结果 tCO2",
    "公告",
    "印发日期",
    "表号",
    "附件 PDF 页",
    "印刷页",
    "原表链接",
    "待补证",
  ];
  const data = records.map(({ action, target, value: v }, i) => [
    warning,
    i + 1,
    action,
    target || "",
    ...(v
      ? [
          v.expression,
          v.unit,
          v.kwh,
          v.region,
          levels[v.table - 1],
          reference.year,
          purpose,
          reference.year,
          v.factor,
          reference.unit,
          `${v.kwh} × ${v.factor} ÷ 1000`,
          v.result,
          reference.title,
          reference.date,
          v.table,
          v.page,
          v.page + 2,
          reference.pdf + "#page=" + v.page,
        ]
      : Array(18).fill("")),
    missing,
  ]);
  return practiceCsv([header, ...data]);
}

// Only validated quantities and fixed labels. No question, free text or executable cells.
export function practiceCsv(rows: (string | number)[][]) {
  return (
    "\uFEFF" +
    rows
      .map((row) =>
        row
          .map((field) => {
            const s = String(field);
            if (/^[\s=+\-@]|[\r\n\t]/.test(s))
              throw new Error("导出内容需复核");
            return '"' + s.replaceAll('"', '""') + '"';
          })
          .join(","),
      )
      .join("\r\n") +
    "\r\n"
  );
}
