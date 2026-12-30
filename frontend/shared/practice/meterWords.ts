export type MeterInput = {
  start: string;
  end: string;
  multiplier: string;
  bill: string;
  meterFrom: string;
  meterTo: string;
  billFrom: string;
  billTo: string;
};

export const blankMeter: MeterInput = {
  start: "",
  end: "",
  multiplier: "",
  bill: "",
  meterFrom: "",
  meterTo: "",
  billFrom: "",
  billTo: "",
};

export function meterIntent(text: string) {
  return (
    /抄表|电表|倍率|计量日期|计量期/.test(text) ||
    (/上次|上期|期初|起始|起码/.test(text) &&
      /本次|本期|期末|截止|止码/.test(text) &&
      /读数|表底|示数|用电|电量|电费单|千瓦时|[kMG]Wh|(?:\d|万|亿)\s*度/i.test(
        text,
      ))
  );
}

// Accept an explicit geographic preamble when switching from the electricity
// trial. Only known places are context, never free text such as "已换表".
const context =
  /^(?:(\d{4})年)?(?:(?:全国|华北|东北|华东|华中|西北|南方|西南|北京|天津|河北|山西|内蒙古|辽宁|吉林|黑龙江|上海|江苏|浙江|安徽|福建|江西|山东|河南|湖北|湖南|广东|广西|海南|重庆|四川|贵州|云南|陕西|甘肃|青海|宁夏|新疆)(?:省|市|自治区)?)?地点法(?=[,\s])/;
const mismatch = "账期不同，不能核对。请取得同一计量期间的抄表记录和账单。";
const uncertain = "请明确每个数字的用途，每项只填一个值，账单电量需带单位。";
const dateHint = "请分别填写完整的计量和账单起止日期，包含年份。";
const dates =
  /(计量|电表|抄表|账单|结算|电费单|账期)(?:日期|期间|周期|时间|账期|期)?\s*(?:改为|改成|为|是|:)?\s*(?:(\d{4})\s*年\s*)?(\d{1,2})\s*月\s*(\d{1,2})\s*日?\s*(?:至|到|[-–—~])\s*(?:(\d{4})\s*年\s*)?(?:(\d{1,2})\s*月\s*)?(\d{1,2})\s*日/g;

function iso(year: string, month: string, day: string) {
  return [year || "????", month.padStart(2, "0"), day.padStart(2, "0")].join(
    "-",
  );
}

function validDate(value: string) {
  const parsed = new Date(value + "T00:00:00Z");
  return (
    /^[1-9]/.test(value) &&
    Number.isFinite(parsed.getTime()) &&
    parsed.toISOString().slice(0, 10) === value
  );
}

// Field names are mandatory. Never choose by position or discard extra words.
// Separate date tokens first so a day cannot become a reading or multiplier.
export function readMeter(raw: string, previous: MeterInput = blankMeter) {
  const reject = (error: string) => ({ draft: { ...blankMeter }, error });
  const draft = { ...previous };
  if (!raw.trim()) return { draft, error: "" };
  if (
    raw.length > 240 ||
    /[^\d０-９〇]/u.test(raw.match(/\p{Number}/gu)?.join("") ?? "")
  )
    return reject(uncertain);
  let text = raw.normalize("NFKC").trim();
  if (
    /换表|换电表|回卷|倒转|倒走|复位|清零|归零|反向|重置|重复折算|已折算/.test(
      text,
    )
  )
    return reject(
      "出现换表、回卷或折算疑点，请核实原始读数和倍率，不能直接核对。",
    );
  if (/账期不同|不同账期|跨期|不同期|非同期|期间不同|账期不一致/.test(text))
    return reject(mismatch);
  const request =
    /(?:请(?:帮我)?|帮我)?(?:核对|核查|查)(?:一下)?(?:电表(?:与|和)账单|抄表记录|电表(?=[,。?!]|$))?/;
  text = text.replace(new RegExp("^" + request.source + "[,\\s:]*"), "");
  const seen = new Set<keyof MeterInput>();
  let dateError = "";
  text = text
    .replace(/(?<!\d)(\d{4})-(\d{2})-(\d{2})(?!\d)/g, "$1年$2月$3日")
    .replace(dates, (_, label, y1, m1, d1, y2, m2, d2) => {
      const meter = /^(计量|电表|抄表)$/.test(label);
      const from = meter ? "meterFrom" : "billFrom";
      const to = meter ? "meterTo" : "billTo";
      if (seen.has(from)) dateError = dateHint;
      seen.add(from);
      draft[from] = iso(y1, m1, d1);
      draft[to] = iso(y2 || y1, m2 || m1, d2);
      if (
        !validDate(draft[from]) ||
        !validDate(draft[to]) ||
        draft[from] > draft[to]
      )
        dateError = dateHint;
      return " ";
    });
  for (const [meter, bill] of [
    [draft.meterFrom, draft.billFrom],
    [draft.meterTo, draft.billTo],
  ]) {
    // Even without years, May and June cannot be the same period.
    if (
      meter &&
      bill &&
      meter !== bill &&
      (!dateError || meter.slice(5) !== bill.slice(5))
    )
      return reject(mismatch);
  }
  if (dateError) return reject(dateError);

  const year = text.match(context)?.[1];
  if (
    year &&
    [draft.meterFrom, draft.meterTo, draft.billFrom, draft.billTo].some(
      (day) => day && !day.startsWith(year + "-"),
    )
  )
    return reject(dateHint);
  text = text
    .replace(context, "")
    .replace(
      /^[,\s]*电表(?:读数)?\s*:?\s*(\d+(?:\.\d+)?)\s*→\s*(\d+(?:\.\d+)?)/,
      "上次$1,本次$2",
    )
    .replace(new RegExp("[,\\s]+" + request.source + "[。?!]?$"), "")
    .replace(
      /(?:用电量|电量)?(?:对得上吗|是否一致|相差多少|差多少|能对上吗)[?!。]?\s*$/,
      "",
    );
  const label =
    /^(?:把|将)?(?:电表)?(?:(上次|上期|期初|起始|起码)(?:抄表(?:读数)?|表底|示数|读数)?|(本次|本期|期末|截止|止码)(?:抄表(?:读数)?|表底|示数|读数)?|(倍率|倍数)|(账单|电费单|结算)(?:用电量|电量)?)\s*(?:改为|改成|换成|更正为|为|是|:)?\s*/;
  const reading = /^(\d+(?:\.\d+)?)\s*(?:千瓦时|度|[kK][wW][hH])?/;
  const factor = /^(\d+(?:\.\d+)?)\s*倍?/;
  const energy =
    /^((?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?\s*[万亿]?|[零〇一二两三四五六七八九十百千万亿点壹贰叁肆伍陆柒捌玖拾佰仟]+)\s*(?:度电?|千瓦时|兆瓦时|吉瓦时|[kK][wW][hH]|[MG]Wh)/;
  while (text) {
    text = text.replace(/^[\s,、;。?!]+/, "");
    if (!text) break;
    const field = text.match(label);
    if (!field) return reject(uncertain);
    const key = field[1]
      ? "start"
      : field[2]
        ? "end"
        : field[3]
          ? "multiplier"
          : "bill";
    if (seen.has(key)) return reject(uncertain);
    seen.add(key);
    text = text.slice(field[0].length);
    const value = text.match(
      key === "bill" ? energy : key === "multiplier" ? factor : reading,
    );
    if (!value || (key === "multiplier" && !/[1-9]/.test(value[1])))
      return reject(uncertain);
    draft[key] = key === "bill" ? value[0] : value[1];
    text = text.slice(value[0].length);
  }
  if (!seen.size) return reject(uncertain);
  return { draft, error: "" };
}
