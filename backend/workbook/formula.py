"""Bounded reference analysis adapted from Spreadsheet Auditor (MIT, see NOTICE.md)."""

import re
from dataclasses import dataclass, field

from openpyxl.formula import Tokenizer
from openpyxl.formula.tokenizer import Token, TokenizerError
from openpyxl.utils.cell import coordinate_to_tuple, get_column_letter

ERROR = re.compile(r"#(?:REF!|DIV/0!|NULL!|VALUE!|NAME\?|NUM!|N/A)", re.IGNORECASE)
A1 = re.compile(r"\$?[a-zA-Z]{1,3}\$?[1-9][0-9]{0,6}")
EXTERNAL = {"WEBSERVICE", "RTD", "HYPERLINK", "STOCKHISTORY", "CUBEVALUE", "IMAGE"}
DYNAMIC = {
    "INDIRECT",
    "OFFSET",
    "INDEX",
    "CHOOSE",
    "FILTER",
    "UNIQUE",
    "SORT",
    "SEQUENCE",
}


def tokenize(formula):
    # Keep literals intact. An error-looking quoted string is not an error token.
    for value in (formula, ERROR.sub(lambda m: m[0].upper(), formula)):
        try:
            return [t for t in Tokenizer(value).items if t.type != Token.WSPACE]
        except (TokenizerError, IndexError, ValueError):
            pass
    return []


def split_sheet(text):
    """Parse 'A!B''s'!A1 without treating a quoted bang as the separator."""
    if "!" not in text:
        return None, text
    if text.startswith("'"):
        i = 1
        while i < len(text):
            if text[i] == "'":
                if text[i + 1 : i + 2] == "'":
                    i += 2
                    continue
                break
            i += 1
        if text[i : i + 2] == "'!":
            return text[1:i].replace("''", "'"), text[i + 2 :]
        return None, text
    return tuple(text.split("!", 1))


@dataclass(frozen=True, slots=True)
class Ref:
    sheet: str
    raw: str
    top: int
    left: int
    bottom: int
    right: int

    def contains(self, r, c):
        return self.top <= r <= self.bottom and self.left <= c <= self.right

    def overlap(self, other):
        r, c = max(self.top, other.top), max(self.left, other.left)
        if self.sheet == other.sheet and self.contains(r, c) and other.contains(r, c):
            return f"{get_column_letter(c)}{r}"
        return None


@dataclass(slots=True)
class Formula:
    errors: set = field(default_factory=set)
    missing: set = field(default_factory=set)
    manual: set = field(default_factory=set)
    external: bool = False
    refs: list = field(default_factory=list)
    aggregate: str = ""


def reference(value, origin, sheets, result):
    sheet, raw = split_sheet(value)
    if "#REF!" in raw.upper():
        result.errors.add("#REF!")
        return None
    if (sheet and "[" in sheet) or "|" in value or re.match(r"^\[\d+\]", value):
        result.external = True
        return None
    if sheet and ":" in sheet:
        result.manual.add("三维引用")
        return None
    if sheet is not None and sheet.casefold() not in sheets:
        result.missing.add(sheet[:70])
        return None
    ends = raw.split(":")
    if len(ends) > 2 or any(not A1.fullmatch(e) for e in ends):
        result.manual.add("名称、结构化或非普通 A1 引用")
        return None
    r, c = coordinate_to_tuple(ends[0].replace("$", "").upper())
    s, d = coordinate_to_tuple(ends[-1].replace("$", "").upper())
    if max(r, s) > 1048576 or max(c, d) > 16384:
        result.manual.add("地址超出 Excel 边界或属于定义名称")
        return None
    return Ref(
        (sheet or origin).casefold(), raw, min(r, s), min(c, d), max(r, s), max(c, d)
    )


def parse(formula, origin, sheets):
    result = Formula()
    tokens = tokenize(formula)
    if not tokens or len(tokens) > 512:
        result.manual.add("分词失败或表达式过长")
        return result
    if tokens[-1].type in {Token.OP_IN, Token.OP_PRE, Token.SEP}:
        result.manual.add("公式末尾缺少操作数")
    depth = 0
    kinds = []
    for t in tokens:
        if t.subtype == Token.OPEN:
            depth += 1
        elif t.subtype == Token.CLOSE:
            depth -= 1
        if depth < 0 or depth > 48:
            result.manual.add("括号层次异常")
            return result
        if t.type == Token.FUNC and t.subtype == Token.OPEN:
            name = t.value.upper().split(".")[-1][:-1]
            if name in EXTERNAL:
                result.external = True
            if name in DYNAMIC:
                result.manual.add("动态引用或数组函数")
            kinds.append(name + "(")
        elif t.type == Token.OPERAND and t.subtype == Token.RANGE:
            ref = reference(t.value, origin, sheets, result)
            if ref:
                result.refs.append(ref)
            kinds.append("R" if ref else "?")
        elif t.type == Token.OPERAND and t.subtype == Token.ERROR:
            result.errors.add(t.value)
            kinds.append("?")
        elif t.type == Token.OPERAND:
            kinds.append(
                "N" if t.subtype == Token.NUMBER and t.value in {"9", "109"} else "?"
            )
        else:
            kinds.append(t.value)
    if depth:
        result.manual.add("括号不配对")
    # Only prove additive overlap in plain sums. No inference from subtraction,
    # multiplication, arbitrary functions or conditional branches.
    signature = "".join(kinds)
    if re.fullmatch(r"SUM\(R(?:,R)*\)", signature):
        result.aggregate = "SUM"
    elif re.fullmatch(r"SUBTOTAL\(N,R(?:,R)*\)", signature):
        result.aggregate = "SUBTOTAL"
    elif re.fullmatch(r"(?:SUM\(R(?:,R)*\)|R)(?:\+(?:SUM\(R(?:,R)*\)|R))+", signature):
        result.aggregate = "ADD"
    elif ("SUM(" in kinds or "SUBTOTAL(" in kinds) and not (
        result.errors or result.missing or result.external or result.manual
    ):
        result.manual.add("复杂汇总仅查直接引用")
    if len(result.refs) > 64:
        result.manual.add("超过 64 个引用，未核查汇总范围")
        result.aggregate = ""
    return result


def exclusion(ref, cell, sheet):
    """Only a single numeric gap between the total and its own range is in scope."""
    if ref.sheet != sheet.name.casefold() or ":" not in ref.raw:
        return None
    start, end = ref.raw.split(":")
    if start.count("$") == 2 and "$" not in end:
        return None
    r, c = cell.row, cell.col
    if ref.left == ref.right == c and (r == ref.bottom + 2 or r == ref.top - 2):
        key = (r - 1 if r > ref.bottom else r + 1, c)
        label = (key[0], c - 1)
    elif ref.top == ref.bottom == r and (c == ref.right + 2 or c == ref.left - 2):
        key = (r, c - 1 if c > ref.right else c + 1)
        label = (r - 1, key[1])
    else:
        return None
    item = sheet.cells.get(key)
    words = sheet.cells.get(label)
    if (
        not item
        or item.kind != "number"
        or (
            words
            and words.kind == "text"
            and re.search(
                "合计|总计|小计|汇总|累计|total|subtotal", words.value, re.IGNORECASE
            )
        )
    ):
        return None
    return item
