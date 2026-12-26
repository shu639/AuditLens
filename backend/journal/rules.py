"""Journal checks on the supplied population. Monetary values are signed integer cents."""

import re
from collections import defaultdict
from datetime import date, datetime
from decimal import Decimal

VERSION = "JET-1"
RULES = {
    "balance": {
        "name": "借贷不平",
        "test": "逐张核对借方合计减贷方合计，保留正负方向，差一分也列出。",
        "next": "核查导出范围、漏行、红字方向和原凭证。不要用其他凭证抵消差额。",
    },
    "duplicate": {
        "name": "疑似重复",
        "test": "同一账簿同日的不同凭证中，科目和借贷金额逐行相同，忽略行序，保留重复次数。",
        "next": "比较原票、往来单位和银行回单。同额的周期业务也可能命中，不能直接认定重复支付。",
    },
    "sameUser": {
        "name": "制审同人",
        "test": "同一行的制单与审核标识都有值，且去除首尾空格后完全相同。",
        "next": "查阅用户映射、共享账号与授权日志，核实实际经办人。",
    },
    "weekend": {
        "name": "周末记账",
        "test": "记账日期是周六或周日。未排除调休、定时任务或关账安排。",
        "next": "对照工作日历和系统日志，核实记账时间及批处理来源。",
    },
    "large": {
        "name": "大额凭证",
        "test": "借方各行绝对值之和与贷方各行绝对值之和取较大值，达到设定门槛即提示。留空停用。",
        "next": "核对金额、审批额度和授权依据。门槛仅用于选取重点凭证。",
    },
}

# Prefer an account code over the display name, but never guess between two
# candidate columns for the same role (e.g. foreign and base currency).
COLUMNS = {
    "date": ("记账日期", "凭证日期", "日期", "过账日期"),
    "number": ("凭证号", "凭证编号", "凭证号码", "凭证字号"),
    "account": ("科目编码", "科目代码", "会计科目编码", "科目编号"),
    "accountName": ("科目名称", "科目", "会计科目"),
    "debit": ("借方金额", "借方", "借方金额(元)", "借方发生额", "本币借方"),
    "credit": ("贷方金额", "贷方", "贷方金额(元)", "贷方发生额", "本币贷方"),
    "book": ("账簿", "账套", "账套名称", "账簿名称", "账套编号"),
    "kind": ("凭证字", "凭证类别", "凭证类型"),
    "memo": ("摘要", "分录摘要", "凭证摘要"),
    "maker": ("制单人", "制单", "制单员", "录入人"),
    "checker": ("审核人", "审核", "复核人", "审核员"),
    "currency": ("币种", "货币", "币别", "币种代码"),
}


def columns(headers):
    clean = [h.replace("（", "(").replace("）", ")") for h in headers]
    positions = {}
    for field, aliases in COLUMNS.items():
        found = [i for i, h in enumerate(clean) if h in aliases]
        if len(found) > 1:
            raise ValueError(f"找到多列{aliases[0]}，请只保留一列或按模板整理")
        if found:
            positions[field] = found[0]
    missing = [
        COLUMNS[k][0]
        for k in ("date", "number", "debit", "credit")
        if k not in positions
    ]
    if not {"account", "accountName"}.intersection(positions):
        missing.append("科目编码或科目名称")
    if missing:
        raise ValueError("首表缺少" + "、".join(missing) + "，请按模板整理")
    return positions


def amount(value, label):
    raw = str(value).strip()
    if not re.fullmatch(
        r"[+-]?(?:[0-9]{1,13}|[0-9]{1,3}(?:,[0-9]{3}){1,4})(?:\.[0-9]{1,2})?", raw
    ):
        raise ValueError(f"{label}须为人民币元，最多两位小数，请检查千分位和数字格式")
    cents = int(Decimal(raw.replace(",", "")) * 100)
    if abs(cents) >= 10**15:
        raise ValueError(f"{label}超出金额范围")
    return cents


def line(index, values, positions):
    def field(key):
        raw = values[positions[key]] if key in positions else None
        return str(raw).strip() if raw is not None else ""

    def required(key):
        value = field(key)
        if not value:
            raise ValueError(
                f"第 {index} 行缺少{COLUMNS[key][0]}，合并单元格请逐行填全"
            )
        return value

    for key in positions:
        if len(field(key)) > (300 if key == "memo" else 80):
            raise ValueError(f"第 {index} 行{COLUMNS[key][0]}过长，请精简后重试")
    if "currency" in positions and required("currency").upper() not in (
        "CNY",
        "RMB",
        "人民币",
        "人民币元",
    ):
        raise ValueError(f"第 {index} 行币种不符，仅支持人民币本币金额")

    raw = values[positions["date"]]
    try:
        if isinstance(raw, datetime):
            day = raw.date()
        elif isinstance(raw, date):
            day = raw
        else:
            day = datetime.strptime(field("date").replace("/", "-"), "%Y-%m-%d").date()
    except ValueError:
        raise ValueError(f"第 {index} 行记账日期无效，请使用 YYYY-MM-DD") from None

    dr = amount(field("debit") or "0", f"第 {index} 行借方")
    cr = amount(field("credit") or "0", f"第 {index} 行贷方")
    if bool(dr) == bool(cr):
        raise ValueError(
            f"第 {index} 行借贷双方须且仅有一方为非零金额，请检查小计行或空值"
        )
    key = (
        required("book") if "book" in positions else "",
        day.isoformat()[:7],
        required("kind") if "kind" in positions else "",
        required("number"),
    )
    account = required("account") if "account" in positions else required("accountName")
    row = {
        "row": index,
        "account": account,
        "accountName": field("accountName") if "account" in positions else "",
        "memo": field("memo"),
        "debit": dr,
        "credit": cr,
        "maker": field("maker"),
        "checker": field("checker"),
    }
    return key, day, row


def analyze(headers, rows, threshold=None):
    positions = columns(headers)
    entries = {}
    for idx, values in rows:
        key, day, row = line(idx, values, positions)
        if key not in entries:
            book, period, kind, number = key
            entries[key] = {
                "id": f"J{idx:04}",
                "book": book,
                "period": period,
                "kind": kind,
                "number": number,
                "date": day.isoformat(),
                "lines": [],
                "flags": [],
            }
        entry = entries[key]
        if entry["date"] != day.isoformat():
            raise ValueError(
                f"第 {idx} 行与第 {entry['lines'][0]['row']} 行同月同号但日期不同，请核对账簿和凭证字"
            )
        entry["lines"].append(row)

    # Each signature stores one tuple per line, including equal repeated lines.
    # Keep one group index, not a quadratic list of links on every voucher.
    signatures = defaultdict(list)
    for v in entries.values():
        lines = v["lines"]
        debit = sum(x["debit"] for x in lines)
        credit = sum(x["credit"] for x in lines)
        size = max(sum(abs(x[k]) for x in lines) for k in ("debit", "credit"))
        pairs = [x for x in lines if x["maker"] and x["checker"]]
        same = [x["row"] for x in pairs if x["maker"] == x["checker"]]
        v.update(
            debit=debit,
            credit=credit,
            difference=debit - credit,
            size=size,
            compared=len(pairs),
            sameRows=same,
        )
        if debit != credit:
            v["flags"].append("balance")
        if same:
            v["flags"].append("sameUser")
        if date.fromisoformat(v["date"]).weekday() >= 5:
            v["flags"].append("weekend")
        if threshold is not None and size >= threshold:
            v["flags"].append("large")
        signature = tuple(
            sorted((x["account"], x["debit"], x["credit"]) for x in lines)
        )
        signatures[v["book"], v["date"], signature].append(v)

    groups = {}
    for members in signatures.values():
        if len(members) > 1:
            group = f"D{len(groups) + 1:03}"
            groups[group] = [v["id"] for v in members]
            for v in members:
                v["group"] = group
                v["flags"].append("duplicate")

    vouchers = list(entries.values())
    if sum(v["size"] for v in vouchers) >= 10**15:
        raise ValueError("累计金额过大，请按账簿和月份拆分，保留完整凭证")
    return {
        "columns": {k: headers[i] for k, i in positions.items()},
        "entries": vouchers,
        "groups": groups,
        "threshold": threshold,
        "totals": {
            "rows": len(rows),
            "vouchers": len(vouchers),
            "debit": sum(v["debit"] for v in vouchers),
            "credit": sum(v["credit"] for v in vouchers),
            "compared": sum(v["compared"] for v in vouchers),
            "flagged": sum(bool(v["flags"]) for v in vouchers),
        },
        "counts": {k: sum(k in v["flags"] for v in vouchers) for k in RULES},
    }
