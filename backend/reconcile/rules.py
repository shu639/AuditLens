"""Two-way statement matching. No proposal consumes a transaction."""

from bisect import bisect_left, bisect_right
from collections import defaultdict
from dataclasses import dataclass
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, StringConstraints

from backend.shared.accounting import amount, ledger_day

from . import combinations
from .names import name_forms, similarity

VERSION = "BANK-2"
SIDE = {"bank": "银行流水", "book": "账面收付"}
KINDS = {
    "exact": "唯一同号",
    "conflict": "流水号待查",
    "amount": "同额待核",
    "multiple": "同额多选",
    "unmatched": "单边待查",
}
MAX_RANKED = 40
MAX_PREVIEW = 6
DATE_LABEL = {"bank": "交易日期", "book": "记账日期"}
HEADERS = ["银行账号", "币种", "流水号", "对方户名", "收入金额", "支出金额", "摘要"]
SIDES = Literal["bank", "book"]


@dataclass(frozen=True, slots=True)
class Transaction:
    id: str
    row: int
    date: str
    account: str
    reference: str
    party: str
    amount: int
    voucher: str
    memo: str
    ordinal: int
    forms: tuple[str, str]

    def public(self):
        return {
            "id": self.id,
            "row": self.row,
            "date": self.date,
            "account": self.account,
            "reference": self.reference,
            "party": self.party,
            "amount": self.amount,
            "voucher": self.voucher,
            "memo": self.memo,
        }


def parse(side: SIDES, headers, rows) -> list[Transaction]:
    date_key = DATE_LABEL[side]
    columns = {}
    for key in [date_key, *HEADERS, "凭证号"]:
        if headers.count(key) > 1:
            raise ValueError(f"找到多列「{key}」，请按模板只保留一列")
        if key in headers:
            columns[key] = headers.index(key)
    missing = [
        k for k in (date_key, "银行账号", "收入金额", "支出金额") if k not in columns
    ]
    if missing:
        raise ValueError("首表缺少" + "、".join(missing) + "，请核对上传位置和模板")
    if all(k in headers for k in DATE_LABEL.values()):
        raise ValueError(f"首表有两种日期列，请为该表只保留「{date_key}」")
    data = []
    total = 0
    for number, row in rows:
        label = f"第 {number} 行"

        def field(k, row=row, label=label):
            raw = row[columns[k]] if k in columns else None
            value = str(raw).strip() if raw is not None else ""
            if (
                value
                and k in ("银行账号", "流水号", "凭证号")
                and not isinstance(raw, str)
            ):
                raise ValueError(f"{label}{k}请使用文本并核对前导零及长编号")
            if len(value) > (250 if k == "摘要" else 100):
                raise ValueError(f"{label}{k}过长，请按模板精简")
            return value

        account = field("银行账号")
        if not account:
            raise ValueError(f"{label}银行账号为空，请填入两表一致的账户标识")
        if "币种" in columns and field("币种").upper() not in (
            "CNY",
            "RMB",
            "人民币",
            "人民币元",
        ):
            raise ValueError(f"{label}币种须为人民币，不能跨币种配对")
        day = ledger_day(row[columns[date_key]], label + date_key)
        income = amount(field("收入金额") or "0", label + "收入金额")
        expense = amount(field("支出金额") or "0", label + "支出金额")
        if income < 0 or expense < 0 or bool(income) == bool(expense):
            raise ValueError(f"{label}收支只能一侧为正，退款请按实际资金流向填写")
        total += income + expense
        if total >= 10**15:
            raise ValueError("收支累计金额超出范围，请分账户核对")
        party = field("对方户名")
        data.append(
            Transaction(
                id=("B" if side == "bank" else "L") + f"{number:04}",
                row=number,
                date=day.isoformat(),
                account=account,
                reference=field("流水号"),
                party=party,
                amount=income - expense,
                voucher=field("凭证号"),
                memo=field("摘要"),
                ordinal=day.toordinal(),
                forms=name_forms(party),
            )
        )
    return data


def in_scope(a: Transaction, b: Transaction, days: int) -> bool:
    return (
        a.account == b.account
        and a.amount * b.amount > 0
        and abs(a.ordinal - b.ordinal) <= days
    )


def compatible(a: Transaction, b: Transaction, days: int) -> bool:
    return a.amount == b.amount and in_scope(a, b, days)


def same_number(a: Transaction, b: Transaction) -> bool:
    return bool(a.reference) and a.reference == b.reference and a.account == b.account


class Index:
    """Use account-scoped indexes, keeping repeated references as separate evidence."""

    def __init__(self, rows):
        self.references = defaultdict(list)
        self.amounts = defaultdict(list)
        for line in rows:
            if line.reference:
                self.references[line.account, line.reference].append(line)
            self.amounts[line.account, line.amount].append(line)
        for bucket in self.amounts.values():
            bucket.sort(key=lambda x: x.ordinal)

    def by_ref(self, line):
        return self.references.get((line.account, line.reference), ())

    def by_amount(self, line, days):
        bucket = self.amounts.get((line.account, line.amount), ())
        day = line.ordinal
        lo = bisect_left(bucket, day - days, key=lambda x: x.ordinal)
        hi = bisect_right(bucket, day + days, key=lambda x: x.ordinal)
        # Bound name ranking in dense same-amount pools. Counts and manual
        # inspection still cover every eligible row, including occupied ones.
        mid = bisect_left(bucket, day, lo, hi, key=lambda x: x.ordinal)
        nearby = bucket[max(lo, mid - MAX_RANKED) : min(hi, mid + MAX_RANKED)]
        if len(nearby) > MAX_RANKED:
            nearby = sorted(nearby, key=lambda x: (abs(x.ordinal - day), x.row))[
                :MAX_RANKED
            ]
        return hi - lo, nearby


def describe(a, own, other, days):
    local_refs = len(own.by_ref(a))
    remote = other.by_ref(a)
    count, pool = other.by_amount(a, days)
    kind = "unmatched" if not count else "multiple" if count > 1 else "amount"
    reason = ""
    if local_refs > 1 or len(remote) > 1:
        kind = "conflict"
        reason = f"同一账户下流水号重复，本侧 {local_refs} 笔，对侧 {len(remote)} 笔"
    elif remote:
        b = remote[0]
        conflicts = []
        if a.amount * b.amount < 0:
            conflicts.append("方向相反")
        if abs(a.amount) != abs(b.amount):
            conflicts.append("金额不符")
        if abs(a.ordinal - b.ordinal) > days:
            conflicts.append("日期超窗")
        if a.party and b.party and a.party != b.party:
            conflicts.append("户名不同")
        if conflicts:
            kind, reason = "conflict", "同号但" + "、".join(conflicts)
        else:
            kind, reason = (
                "exact",
                "同一账号下双方流水号唯一，方向和金额相同，日期在窗口内",
            )
    elif kind == "unmatched":
        reason = "未找到同号或窗口内同账户同向等额的记录，请核实期间与导出范围"
    else:
        reason = f"窗口内同账户同向等额 {count} 笔，须核对回单与入账依据"

    choices = {b.id: b for b in (*remote[:MAX_PREVIEW], *pool)}
    scored = [(b, similarity(a.forms, b.forms)) for b in choices.values()]
    scored.sort(
        key=lambda pair: (
            not same_number(a, pair[0]),
            not compatible(a, pair[0], days),
            -(pair[1] if pair[1] is not None else -1),
            abs(pair[0].ordinal - a.ordinal),
            pair[0].row,
        )
    )
    return {
        "kind": kind,
        "reason": reason,
        "count": count,
        "sameRef": len(remote),
        "preview": [{"id": b.id, "score": s} for b, s in scored[:MAX_PREVIEW]],
        "limited": count > len(pool)
        or len(remote) > MAX_PREVIEW
        or len(scored) > MAX_PREVIEW,
    }


def analyze(bank, book, days):
    bank_index, book_index = Index(bank), Index(book)
    return {
        "bank": [a.public() | describe(a, bank_index, book_index, days) for a in bank],
        "book": [a.public() | describe(a, book_index, bank_index, days) for a in book],
    }


Note = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=240)
]


SideIds = (
    str | Annotated[list[str], Field(min_length=2, max_length=combinations.MAX_PARTS)]
)


class Pair(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    bank: SideIds
    book: SideIds
    note: Note

    @property
    def banks(self):
        return [self.bank] if isinstance(self.bank, str) else self.bank

    @property
    def books(self):
        return [self.book] if isinstance(self.book, str) else self.book


class Decisions(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    pairs: list[Pair] = Field(default_factory=list, max_length=5000)
    notes: dict[str, Note] = Field(default_factory=dict, max_length=10_000)


def verify(bank, book, days, decisions):
    left, right = {x.id: x for x in bank}, {x.id: x for x in book}
    if decisions.notes.keys() - (left.keys() | right.keys()):
        raise ValueError("复核意见未关联到本批原行")
    assigned = {}
    for index, pair in enumerate(decisions.pairs, 1):
        if len(pair.banks) > 1 and len(pair.books) > 1:
            raise ValueError("仅支持一对一、一对多或多对一配对")
        if any(k not in left for k in pair.banks) or any(
            k not in right for k in pair.books
        ):
            raise ValueError("配对索引须对应本批的银行与账面原行")
        keys = pair.banks + pair.books
        if len(set(keys)) != len(keys) or any(k in assigned for k in keys):
            raise ValueError("同一原行不能重复确认，请撤销原配对后再试")
        banks, books = [left[k] for k in pair.banks], [right[k] for k in pair.books]
        anchor, parts = (banks[0], books) if len(banks) == 1 else (books[0], banks)
        if (
            any(not in_scope(anchor, x, days) for x in parts)
            or sum(x.amount for x in parts) != anchor.amount
        ):
            raise ValueError(
                "配对须同一账户、同向、合计等额，各笔与单笔侧日期差须在窗口内"
            )
        for k in keys:
            assigned[k] = f"P{index:04}"
    return assigned


def proposals(bank, book, days, assigned, anchor):
    """Search only the requested side and row, without reserving candidates."""
    source, other = (bank, book) if anchor.startswith("B") else (book, bank)
    a = next((x for x in source if x.id == anchor), None)
    if not a or anchor in assigned:
        raise ValueError("请选择本批尚未确认的原行")
    pool = [
        x
        for x in other
        if x.id not in assigned
        and in_scope(a, x, days)
        and abs(x.amount) < abs(a.amount)
    ]
    pool.sort(
        key=lambda x: (
            not same_number(a, x),
            not (a.party and a.party == x.party),
            abs(a.ordinal - x.ordinal),
            x.row,
        )
    )
    result = combinations.subsets([abs(x.amount) for x in pool], abs(a.amount))
    return {
        "anchor": anchor,
        "eligible": len(pool),
        "eligibleIds": [x.id for x in pool],
        "searched": min(len(pool), combinations.MAX_CANDIDATES),
        "limits": {
            "parts": combinations.MAX_PARTS,
            "pool": combinations.MAX_CANDIDATES,
            "nodes": combinations.MAX_NODES,
            "collect": combinations.MAX_COLLECT,
            "results": combinations.MAX_RESULTS,
        },
        "visited": result.visited,
        "collected": result.collected,
        "cutoffs": result.cutoffs,
        "groups": [[pool[i].id for i in group] for group in result.groups],
    }
