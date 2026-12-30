// Chinese grammar and reverse integer conversion adapted from Ailln/cn2an
// 0.5.24 (MIT). See quantityLicense.ts for attribution and modifications.
const digits = "零一二三四五六七八九";
const aliases = "〇壹贰叁肆伍陆柒捌玖拾佰仟";
const places: Record<string, number> = {
  十: 10,
  百: 100,
  千: 1000,
  万: 10000,
  亿: 100000000,
};

const digit = "[一二三四五六七八九]";
const tens = `(?:${digit}?十${digit}?|${digit})`;
const hundreds = `${digit}百(?:零${digit}|${digit}十${digit}?)?`;
const thousands = `${digit}千(?:零${tens}|${hundreds})?`;
const underWan = `(?:${thousands}|${hundreds}|${tens})`;
const wan = `${underWan}万(?:零(?:${hundreds}|${tens})|${thousands})?`;
const underYi = `(?:${wan}|${underWan})`;
const integerPattern = new RegExp(
  `^(?:零|${underYi}|${underYi}亿(?:零${underYi}|${wan})?)$`,
);

function chineseInteger(text: string): bigint {
  let value = BigInt(0);
  let unit = BigInt(1);
  let group = BigInt(1);
  for (let i = text.length - 1; i >= 0; i--) {
    const number = digits.indexOf(text[i]);
    if (number >= 0) {
      value += BigInt(number) * unit;
      continue;
    }
    unit = BigInt(places[text[i]]);
    if (unit >= BigInt(10000)) {
      // Reading from the right, 万 before 亿 denotes 万亿.
      group = unit > group ? unit : unit * group;
      unit = group;
    } else {
      unit *= group;
    }
    if (i === 0) value += unit; // 十万 = 一十万
  }
  return value;
}

// Store millionths, keeping all six input places through every multiplication.
function millionths(whole: string, fraction = "", multiplier = ""): bigint {
  const value = BigInt(whole + fraction.padEnd(6, "0"));
  return value * BigInt(places[multiplier] ?? 1);
}

function amount(text: string): bigint | null {
  const arabic =
    /^(0|[1-9]\d*|[1-9]\d{0,2}(?:,\d{3})+)(?:\.(\d{1,6}))? *([万亿]?)$/.exec(
      text,
    );
  if (arabic) {
    return millionths(arabic[1].replace(/,/g, ""), arabic[2], arabic[3]);
  }

  const normalized = text
    .replace(
      /[〇壹贰叁肆伍陆柒捌玖拾佰仟]/g,
      (c) => (digits + "十百千")[aliases.indexOf(c)],
    )
    .replace(/^两(?=[百千万亿]|$)/, "二")
    .replace(/零([十百])/g, "零一$1")
    .replace(/亿十/g, "亿一十");
  const parts = /^([^点]+)(?:点([零一二三四五六七八九]{1,6})([万亿]?))?$/.exec(
    normalized,
  );
  if (!parts || !integerPattern.test(parts[1])) return null;
  if (parts[3] && /[万亿]/.test(parts[1])) return null;
  const fraction = parts[2]?.replace(/./g, (c) => String(digits.indexOf(c)));
  return millionths(chineseInteger(parts[1]).toString(), fraction, parts[3]);
}

const maxKwh = BigInt("1000000000000000000"); // 10^12 kWh in millionths

function decimal(value: bigint, places: number): string {
  const text = value.toString().padStart(places + 1, "0");
  const fraction = text.slice(-places).replace(/0+$/, "");
  return text.slice(0, -places) + (fraction ? "." + fraction : "");
}

export function parseQuantity(raw: string): {
  kwh: string;
  expression: string;
  unit: string;
} | null {
  // Restrict compatibility forms before NFKC can turn e.g. 10³ into 103.
  if (raw.length > 80 || /[^ -~\u3000\uff01-\uff5e〇\u4e00-\u9fff]/.test(raw))
    return null;
  const expression = raw.normalize("NFKC").trim();
  // Split off the whole unit first. The 千 in 10千瓦时 is not a multiplier.
  const unit = expression.match(
    /(?:度电?|千瓦时|兆瓦时|吉瓦时|[kK][wW][hH]|[MG]Wh)$/,
  )?.[0];
  if (!unit) return null;
  const quantity = amount(expression.slice(0, -unit.length).trimEnd());
  if (quantity === null) return null;
  const scale = /^(MWh|兆瓦时)$/.test(unit)
    ? 1000
    : /^(GWh|吉瓦时)$/.test(unit)
      ? 1000000
      : 1;
  const value = quantity * BigInt(scale);
  if (value > maxKwh) return null;
  return { kwh: decimal(value, 6), expression, unit };
}

function scaledKg(kwh: string, factor: string): bigint {
  const parts = /^(0|[1-9]\d{0,12})(?:\.(\d{1,6}))?$/.exec(kwh);
  if (!parts || !/^0\.\d{4}$/.test(factor))
    throw new RangeError("请核对用电量和排放因子");
  const value = millionths(parts[1], parts[2]);
  if (value > maxKwh) throw new RangeError("用电量超出试算范围");
  return value * BigInt(factor.replace(".", ""));
}

// Six kWh decimal places + four kg CO2/kWh places, plus three for tonnes.
export function kilograms(kwh: string, factor: string): string {
  return decimal(scaledKg(kwh, factor), 10);
}

export function tonnes(kwh: string, factor: string): string {
  return decimal(scaledKg(kwh, factor), 13);
}
