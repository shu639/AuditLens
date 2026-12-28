// The IDs select built-in fixtures, never filenames, URLs or model actions.
export const topics = {
  carbon: "碳排放",
  payment: "合同付款",
  journal: "总账凭证",
  reconcile: "银行对账",
} as const;
export type Area = keyof typeof topics;
export type Exercise = {
  area: Area;
  index: number;
  question: string;
  terms: string;
  first: string;
  target?: string;
  hint: string;
};
export const exercises: Exercise[] = [
  {
    area: "carbon",
    index: 1,
    question: "用电量能算出多少排放？",
    terms:
      "碳排放 碳审计 排放量 电力 用了多少电 用电 电费单 电量 用电量 电耗 电表 电费 外购电 范围二 范围2 碳因子 排放因子 碳核算 复算 排放差异 碳数据 碳报告 碳足迹 温室气体 碳核查 低碳 排放 co2 kwh",
    first: "打开「报告电力排放差异」，查看原文与台账。",
    hint: "按月核对用电量与因子。此例复算合计 5,366 吨，披露 4,850 吨，相差 516 吨。只有模拟台账与报告，没有真实电费单。差额仍需核对边界与因子。",
  },
  {
    area: "payment",
    index: 0,
    question: "合同款有没有付多？",
    terms:
      "采购合同 合同付款 合同额 合同 付款 超付 多付 多付款 付超了 付多了 付多 超额 支出 质保金 预付款 供应商 采购 付钱 付款金额",
    first: "打开「累计超额付款」，查看合同依据。",
    hint: "合同总额 100 万元，有效付款 108 万元，相差 8 万元。查关联流水，再核实补充协议和履约条件。",
  },
  {
    area: "journal",
    index: 0,
    question: "账平了，凭证还会有错吗？",
    terms:
      "总账 会计凭证 凭证 序时账 借方 贷方 借贷 不平 账平 平衡 账不平 记账 做账 分录 账务 财务 ERP",
    first: "依次选择两张不平凭证，核对借贷原行。",
    hint: "借贷各 2,000 元，但两张凭证分别相差正负 200 元。抵销后的总数不能代替逐张核对。",
  },
  {
    area: "reconcile",
    index: 0,
    question: "银行和账上差了多少钱？",
    terms:
      "银行对账 银行 对账单 对不上 对帐 对账 银行流水 流水 交易明细 手续费 未达 差额 账不符 在途 回单 收支 银行账",
    first: "找到 HK-002，比较银行和账面的两笔运费。",
    target: "HK-002",
    hint: "运费为 3,160 元和 3,190 元。差 30 元，另有 25 元手续费。两项不能直接抵销或认定错账。",
  },
  {
    area: "carbon",
    index: 0,
    question: "说减排了，报告能证明吗？",
    terms:
      "漂绿 虚假宣传 减碳 减排 绿色 声明 环境报告 ESG 碳强度 强度 可持续 披露 夸大",
    first: "打开风险发现，核对减排声明引用的原文。",
    hint: "对照总排放与单位产品强度，再核对产量和比较年度。一个指标下降不能证明另一指标也下降。",
  },
  {
    area: "carbon",
    index: 2,
    question: "哪几个月的用电看起来异常？",
    terms:
      "月份 月度 几个月 用电量是否有异常 耗电异常 能耗 异常能耗 用电异常 波动 重复数据 季节性 产量 电量异常 突增 能源",
    first: "到「月度核查」选月份，回到对应台账行。",
    target: "月度核查",
    hint: "对照相邻月份、产量和重复数值。先查停产和抄表记录，不能把相同数值直接认定为造假。",
  },
  {
    area: "payment",
    index: 1,
    question: "钱是否付了两次，收款人对吗？",
    terms:
      "重复付款 重复支付 付了两次 付两次 多付一次 付两遍 付错 重复打款 收款方 户名 收款人 重复付 钱打错",
    first: "点「疑似重复付款」，核对两笔付款。",
    target: "疑似重复付款",
    hint: "两笔同日 144,000 元的付款值得核实。另查首笔收款方与合同乙方的关系，不能直接推定损失。",
  },
  {
    area: "payment",
    index: 2,
    question: "分期付款符合合同吗？",
    terms:
      "正常履约 正常付款 正常案例 付款计划 付款节点 分期付款 分期 验收款 履约条件",
    first: "点「验收款」，查看合同约定及已分配金额。",
    target: "验收款",
    hint: "对照 30%、60%、10% 的付款安排，注意验收条件和质保期。没有数值超付也可能需要履约资料。",
  },
  {
    area: "journal",
    index: 1,
    question: "分录重复了，制单和审核是同一个人吗？",
    terms:
      "重复分录 重复记账 重复凭证 分录重复 制审同人 同一人 同一个人 审核人 制单人 自审 内控 权限 职责分离",
    first: "在凭证清单选 J0005，再核对原表和同组凭证。",
    target: "J0005",
    hint: "比较分录组合和制单、审核标识。顺序不同也可能是同一组分录，标识相同还需核对账号及权限。",
  },
  {
    area: "journal",
    index: 2,
    question: "跨月同号、红字冲销该怎么查？",
    terms:
      "红字 冲销 红冲 跨月同号 跨月凭证 凭证红字 红字凭证 凭证号 同号凭证 负数 月份相同",
    first: "对照同号凭证的会计月份与红字方向。",
    hint: "同时检查账簿、月份、凭证字与凭证号。红字要保留原始借贷方向。",
  },
  {
    area: "reconcile",
    index: 1,
    question: "同一天同样金额，该配哪一笔？",
    terms:
      "重复流水号 银行流水号 同额同日 同一天 同额 相同金额 同名同额 交易编号 流水号 重复流水 同样金额",
    first: "切换同额流水的候选，核对账号和对方。",
    hint: "同一天两笔 500 元的收款对应不同往来方。核对对方名称与合同，重复编号要单独查证。",
  },
  {
    area: "reconcile",
    index: 2,
    question: "跨月到账、方向相反或只差一分钱呢？",
    terms:
      "分币 月末 跨月到账 一分钱 一分之差 反向 方向相反 跨期 银行冲正 日期窗口",
    first: "选择月末流水，对照日期和收付方向。",
    hint: "三天边界、反向记录和一分差异需分开核实。不要为得到配对结果直接忽略差额。",
  },
  {
    area: "reconcile",
    index: 3,
    question: "一笔付款对应多笔入账，怎么配？",
    terms:
      "合并付款 分笔到账 拆分 合并 一对多 多对一 拆合 多笔 一笔对多笔 一笔对两笔 分次到账 一笔多笔 组合配对",
    first: "选中 1,000 元合付款，查看拆合候选。",
    hint: "对照 600 元和 400 元的合计，再核对回单、凭证和唯一分配。等额组合可能有多个。",
  },
];
export const starters = exercises.slice(0, 4);

// MiniSearch 7.3.0 calcBM25Score (MIT, Luca Ongaro). Kept local for
// thirteen fixed cases. See license.ts and docs/research/practice-mode.md.
export function score(
  frequency: number,
  matches: number,
  total: number,
  length: number,
  average: number,
  { k = 1.2, b = 0.7, d = 0.5 } = {},
) {
  const idf = Math.log(1 + (total - matches + 0.5) / (matches + 0.5));
  return (
    idf *
    (d +
      (frequency * (k + 1)) /
        (frequency + k * (1 - b + (b * length) / average)))
  );
}
const normalize = (text: string) =>
  text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\s\p{P}]/gu, "");
const corpus = exercises.map(
  (task) => new Set(task.terms.split(" ").map(normalize)),
);
const dictionary = new Set(corpus.flatMap((words) => [...words]));
const counts = new Map(
  [...dictionary].map((term) => [
    term,
    corpus.filter((row) => row.has(term)).length,
  ]),
);
const average = corpus.reduce((n, row) => n + row.size, 0) / corpus.length;

export function recommend(raw: string) {
  const q = normalize(raw.slice(0, 240));
  const terms = [...dictionary].filter((t) => q.includes(t));
  // Repeated words and substrings of the same match cannot vote twice.
  const specific = terms.filter(
    (t) => !terms.some((other) => t !== other && other.includes(t)),
  );
  return exercises
    .map((task, i) => {
      const words = corpus[i];
      const hits = specific.filter((t) => words.has(t));
      const rank = hits.reduce(
        (n, t) =>
          n +
          score(1, counts.get(t)!, corpus.length, words.size, average) *
            Math.min(t.length, 6),
        0,
      );
      return { task, hits, rank };
    })
    .filter((item) => item.rank > 0)
    .sort((a, b) => b.rank - a.rank);
}
