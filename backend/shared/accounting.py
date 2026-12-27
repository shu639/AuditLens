"""Validation shared by the journal and reconciliation workspaces."""

import re
from datetime import date, datetime
from decimal import Decimal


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


def ledger_day(value, label):
    if isinstance(value, datetime):
        return value.date()
    if isinstance(value, date):
        return value
    try:
        return datetime.strptime(
            str(value).strip().replace("/", "-"), "%Y-%m-%d"
        ).date()
    except ValueError:
        raise ValueError(f"{label}无效，请使用 YYYY-MM-DD") from None
