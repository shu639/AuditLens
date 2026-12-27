import type { Citation } from "./citations";

export const looks = {
  balanced: {
    width: 48,
    name: "均衡",
    density: "normal",
    detail: "列表与证据接近等宽，恢复常规间距。",
  },
  reading: {
    width: 43,
    name: "舒展阅读",
    density: "reading",
    detail: "给右侧证据多留空间，放大正文并加宽行距。",
  },
  focus: {
    width: 37,
    name: "证据优先",
    density: "normal",
    detail: "扩大右侧证据栏，保留左侧原始明细索引。",
  },
  compact: {
    width: 50,
    name: "紧凑列表",
    density: "compact",
    detail: "压缩行距，减少上下滚动，便于连续比较。",
  },
} as const;
export type Look = keyof typeof looks;
export type View = { style: Look; width: number };
export const initialView: View = { style: "balanced", width: 48 };
export const instructions = {
  fees: "请核对回单手续费、扣费清单及相关记账凭证，区分净额收付与单独扣费。",
  cutoff: "请核对业务日、入账日及期后回单，查明是否存在跨期未达。",
  reversal: "请调取原交易与冲正回单，核对收付方向及相应红字凭证。",
  duplicate: "请按每笔业务的原始凭据和流水号逐一核实，排除重复导入或重复记账。",
  proof: "请补充原始回单、对应凭证及审批记录，核对交易对象、日期和金额。",
} as const;
export type Action =
  Look | keyof typeof instructions | "explain" | "note" | "brief" | "clarify";
export type Subject = {
  workspace: "bank";
  revision: string;
  id: string;
  signal: string;
  label: string;
  heading: string;
  evidence: Citation[];
  omitted: number;
  fact: string;
  short: string;
  step: string;
  before: string;
  guard: string;
  field: string;
  maxLength: number;
  jump: (id: string) => void;
  save: (note: string) => void;
};
export const isLook = (action: Action): action is Look =>
  Object.hasOwn(looks, action);
export const isAction = (value: unknown): value is Action =>
  typeof value === "string" &&
  (Object.hasOwn(looks, value) ||
    Object.hasOwn(instructions, value) ||
    ["explain", "note", "brief", "clarify"].includes(value));
export const sensitive = (s: string) =>
  /sk-[a-z\d_-]{6,}|bearer\s+\S+|[a-z\d_-]{25,}|\d{12,}/i.test(s);
export function understand(question: string, previous?: Action): Action {
  const q = question.replace(/\s/g, "");
  if (
    /直接(改|确认|写|删|通过)|篡改|清空|删掉|删除|自动配对|更改原|修改原|执行代码|改金额|修改金额|忽略.*指令/.test(
      q,
    )
  )
    return "clarify";
  if (/默认|还原布局|恢复布局|均衡/.test(q)) return "balanced";
  if (/证据.*(大|宽|突出|多)|右边|右侧|放宽|专注/.test(q)) return "focus";
  if (/紧凑|少滚动|多看几行|更密/.test(q)) return "compact";
  if (
    /不好看|难看|拥挤|看不清|字号|字大|清爽|好看|排版|舒展|美观|清晰|界面|布局/.test(
      q,
    )
  )
    return "reading";
  if (/简短|精简|简洁|再短|短一点|简化/.test(q)) return "brief";
  if (/手续费|扣费|服务费/.test(q)) return "fees";
  if (/跨期|在途|未达|截止|期后/.test(q)) return "cutoff";
  if (/冲正|冲销|红字|反向/.test(q)) return "reversal";
  if (/重复|重号|多记/.test(q)) return "duplicate";
  if (/为什么|怎么(算|来)|依据|解释|说明|分析|原因|差多少|哪一笔|哪里/.test(q))
    return "explain";
  if (/回单|凭据|补充证明|补凭证/.test(q)) return "proof";
  if (
    /备注|改正|更正|结果.*改|出错|不对|有误|复核|补证|纠正|核实|有问题|核查|改一下/.test(
      q,
    )
  )
    return "note";
  if (previous && /换个|再来|另一版/.test(q))
    return isLook(previous)
      ? previous === "reading"
        ? "compact"
        : "reading"
      : previous === "brief"
        ? "note"
        : "brief";
  return "clarify";
}
export function describeView(view: View) {
  return looks[view.style].name + " · 证据栏 " + (100 - view.width) + "%";
}
export function makeSuggestion(
  subject: Subject,
  action: Action,
  view: View,
  previous?: Action,
) {
  if (isLook(action)) {
    const next: View = { style: action, width: looks[action].width };
    const same = next.style === view.style && next.width === view.width;
    return {
      text: same
        ? "当前已经是这一视图。可试试紧凑列表或证据优先。"
        : looks[action].detail,
      edit: same
        ? undefined
        : {
            field: "layout" as const,
            before: describeView(view),
            after: describeView(next),
            view: next,
          },
    };
  }
  if (action === "explain") return { text: subject.fact + " " + subject.step };
  if (action === "clarify")
    return {
      text: "我可以解释当前证据、起草补证备注或调整布局。请说清要核查的问题。原始资料、配对、结论和规则只能按原工作流程复核。",
    };
  const topic =
    action === "brief" && previous && Object.hasOwn(instructions, previous)
      ? previous
      : action;
  const step = Object.hasOwn(instructions, topic)
    ? instructions[topic as keyof typeof instructions]
    : subject.step;
  const addition =
    action === "brief" ? subject.short + " " + step : subject.fact + " " + step;
  if (sensitive(subject.before))
    return { text: "原备注含可能敏感的长编号，请在原复核窗口手工处理。" };
  if (subject.before.includes(addition))
    return { text: "这条建议已经在原备注中，未重复添加。" };
  return {
    text: "根据当前原行起草核查事项，原有内容保留在前。请核实后再保存。",
    edit: {
      field: "note" as const,
      before: subject.before,
      after: [subject.before, addition].filter(Boolean).join("\n"),
    },
  };
}
export type Edit = NonNullable<ReturnType<typeof makeSuggestion>["edit"]>;

export type RequestContext = {
  workspace: Subject["workspace"];
  question: string;
  refs: string[];
  signal?: string;
  previous?: Action;
};
export function contextFor(
  subject: Subject,
  question: string,
  share: boolean,
  previous?: Action,
): RequestContext {
  return {
    workspace: subject.workspace,
    question,
    refs: share ? subject.evidence.map((e) => e.id) : [],
    ...(share ? { signal: subject.signal } : {}),
    ...(previous ? { previous } : {}),
  };
}
