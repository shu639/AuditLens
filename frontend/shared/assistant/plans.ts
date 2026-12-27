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
export const journalTopics = [
  "balance",
  "sameUser",
  "weekend",
  "large",
  "duplicate",
] as const;
type JournalTopic = (typeof journalTopics)[number];
export type Action =
  | JournalTopic
  | Look
  | keyof typeof instructions
  | "explain"
  | "note"
  | "brief"
  | "clarify"
  | "correct"
  | "factor";
export type Subject = {
  workspace: "bank" | "carbon" | "journal";
  closed?: boolean;
  reason?: string;
  steps?: Partial<Record<Action, string>>;
  ideas?: string[];
  cursor?: number;
  evidenceFirst?: boolean;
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
  save: (
    note: string,
    source: string,
    intent: Action,
    undo?: number,
  ) => void | Promise<number>;
};
export const isLook = (action: Action): action is Look =>
  Object.hasOwn(looks, action);
export const isAction = (value: unknown): value is Action =>
  typeof value === "string" &&
  (Object.hasOwn(looks, value) ||
    Object.hasOwn(instructions, value) ||
    journalTopics.some((a) => a === value) ||
    ["explain", "note", "brief", "clarify", "factor", "correct"].includes(
      value,
    ));
export const sensitive = (s: string) =>
  /sk-[a-z\d_-]{6,}|bearer\s+\S+|[a-z\d_-]{25,}|\d{12,}/i.test(s);
export function allowed(workspace: Subject["workspace"], action: Action) {
  if (
    isLook(action) ||
    ["note", "proof", "explain", "brief", "clarify"].includes(action)
  )
    return true;
  if (workspace === "journal") return journalTopics.some((k) => k === action);
  if (workspace === "carbon")
    return action === "correct" || action === "factor";
  return Object.hasOwn(instructions, action);
}
export function understand(
  question: string,
  previous?: Action,
  workspace: Subject["workspace"] = "bank",
): Action {
  const q = question.replace(/\s/g, "");
  if (
    /直接(改|确认|写|删|通过)|篡改|清空|删掉|删除|自动配对|更改原|修改原|执行代码|改金额|修改金额|忽略.*指令/.test(
      q,
    )
  )
    return "clarify";
  if (
    workspace === "carbon" &&
    /(?:直接|自动|帮我)(?:关|改数|调低|调高|替换|通过)|(?:修改|变更|重写|篡改)(?:结论|规则|因子|排放量|台账)|改成\d|判定合规|销号/.test(
      q,
    )
  )
    return "clarify";
  if (
    workspace === "journal" &&
    /(?:改|调|删|更正|重写)(?:分录|凭证|借方|贷方|状态|余额|结论)|过账|认定舞弊|确认舞弊|标为|冲账|直接结案|改成|调高门槛|调低门槛/.test(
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
  if (workspace === "journal") {
    if (
      /怎么(算|来)|原因|依据|为什么|解释|差多少|哪一行|哪几行|哪几笔|怎么算|对不上/.test(
        q,
      ) &&
      !/补证|调取|要什么|材料|索取/.test(q)
    )
      return "explain";
    if (/制审|同人|制单|审核人|同一人|权限|共享账号/.test(q)) return "sameUser";
    if (/重复|同额|两次|重号|多记/.test(q)) return "duplicate";
    if (/周末|周六|周日|星期|休息日|假日/.test(q)) return "weekend";
    if (/借贷|借方|贷方|差额|不平|红字/.test(q)) return "balance";
    if (/大额|门槛|阈值|授权额度/.test(q)) return "large";
    if (/补证|凭据|材料|原件|补什么|证据|票据|资料|发票/.test(q))
      return "proof";
    if (/问题|改正|不对|核对|复核|有误|备注|纠正|确认|查证/.test(q))
      return "note";
    if (previous && /换个|再来|另一版/.test(q)) return followUp(previous);
    return "clarify";
  }
  if (workspace === "carbon") {
    if (/更正|纠正|改正|结果.*改|有误|出错|不对|修正/.test(q)) return "correct";
    if (/补证|补充|材料|资料|凭据|要什么|索取|缺了|缺什么/.test(q))
      return "proof";
    if (/排放因子|因子|系数/.test(q)) return "factor";
    if (
      /解释|为什么|依据|如何|怎么|哪里|差多少|说明|原因|分析|哪一|重复|差异|跨期/.test(
        q,
      )
    )
      return "explain";
    if (/意见|核实|核查|复核|备注|改一下|有问题/.test(q)) return "note";
    if (previous && /换个|再来|另一版/.test(q)) return followUp(previous);
    return "clarify";
  }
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
  if (previous && /换个|再来|另一版/.test(q)) return followUp(previous);
  return "clarify";
}
function followUp(previous: Action): Action {
  return isLook(previous)
    ? previous === "reading"
      ? "compact"
      : "reading"
    : previous === "brief"
      ? "note"
      : "brief";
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
    const next: View = {
      style: action,
      width:
        subject.evidenceFirst && action === "balanced"
          ? 52
          : looks[action].width,
    };
    const same = next.style === view.style && next.width === view.width;
    return {
      text: same
        ? "当前已经是这一视图。可试试紧凑列表或证据优先。"
        : subject.evidenceFirst
          ? looks[action].detail
              .replace("右侧证据", "左侧证据")
              .replace("左侧原始明细索引", "右侧核查事项")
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
  if (action === "explain")
    return {
      text: [subject.fact, subject.reason, subject.step]
        .filter(Boolean)
        .join(" "),
    };
  if (subject.closed)
    return { text: "该事项已关闭。可以解释依据，变更请使用人工复核流程。" };
  if (!allowed(subject.workspace, action))
    return { text: "该建议与当前工作台不符，请重新说明需要核查的事项。" };
  if (action === "clarify")
    return {
      text: "我可以解释当前证据、起草补证备注或调整布局。请说清要核查的问题。原始资料、结论和规则只能按原工作流程复核。",
    };
  const topic =
    action === "brief" &&
    previous &&
    allowed(subject.workspace, previous) &&
    (Object.hasOwn(instructions, previous) || subject.steps?.[previous])
      ? previous
      : action;
  if (subject.workspace === "journal") {
    if (journalTopics.some((k) => k === topic) && !subject.steps?.[topic]) {
      return {
        text:
          "这张凭证未命中所问线索。请查看已执行范围与缺失字段，不据此推断异常。 " +
          subject.fact,
      };
    }
    const step =
      action === "brief"
        ? subject.short
        : (subject.steps?.[topic] ?? subject.step);
    if (subject.before.includes(step))
      return { text: "补证清单已包含这项建议。可查看原行或换一个核查角度。" };
    return {
      text: subject.fact + " 补证清单单独保存，复核状态和手写依据保持不变。",
      edit: {
        field: "note" as const,
        before: subject.before,
        after: [subject.before, step].filter(Boolean).join("\n"),
      },
    };
  }
  const step =
    subject.steps?.[topic] ??
    (Object.hasOwn(instructions, topic)
      ? instructions[topic as keyof typeof instructions]
      : subject.step);
  const addition =
    action === "brief" ? subject.short + " " + step : subject.fact + " " + step;
  if (sensitive(subject.before))
    return { text: "原备注含可能敏感的长编号，请在原复核窗口手工处理。" };
  if (subject.before.includes(addition))
    return { text: "这条建议已经在原备注中，未重复添加。" };
  return {
    text:
      subject.workspace === "carbon"
        ? [
            subject.reason,
            topic === "factor" ? step : "",
            "原意见保留在前。核对数值原句后再确认，审计状态保持不变。",
          ]
            .filter(Boolean)
            .join(" ")
        : "根据当前原行起草核查事项，原有内容保留在前。请核实后再保存。",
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
    refs: share ? subject.evidence.slice(0, 3).map((e) => e.id) : [],
    ...(share && subject.evidence.length ? { signal: subject.signal } : {}),
    ...(previous ? { previous } : {}),
  };
}
