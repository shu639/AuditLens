"""Workbook-specific findings. No retention, external calls or formula evaluation."""

import hashlib
import json
from bisect import bisect_left, bisect_right
from collections import defaultdict

from .formula import exclusion, parse
from .reader import InvalidBook, read

VERSION = "xlsx-1.0"
RULES = {
    "REFERENCE": ("失效引用", "对照公式和修改记录，向制表人索取删除前的明细。"),
    "SHEET": ("引用的工作表不存在", "核实表名及版本，查找是否漏收工作表。"),
    "ERROR": (
        "发现 Excel 错误标记",
        "核对出错条件和上游输入。缓存可能已过期，条件分支可能未执行。",
    ),
    "SELF": ("直接引用本格", "检查是否形成循环或仅取地址，核实是否有意迭代计算。"),
    "EXTERNAL": (
        "外部引用或连接函数",
        "索取源文件和刷新记录，核实取数时间与范围。审迹未访问目标。",
    ),
    "RANGE_EXCLUSION": (
        "汇总可能漏项",
        "与明细逐笔勾稽，确认相邻数值是否应纳入。注意有意排除、筛选和隐藏行。",
    ),
    "OVERLAP": ("加总范围重叠", "核对重叠部分是否应重复计入，复算去重后的金额。"),
    "SUBTOTAL": (
        "汇总同时包含小计与明细",
        "检查小计是否已包括同一批明细，另按明细复算。",
    ),
    "MANUAL": (
        "需人工解析",
        "在获授权的环境核对引用及适用条件，未覆盖的表达式不能作为已验证依据。",
    ),
}
BOUNDARY = "只读静态线索。未计算公式、验证缓存、展开名称或刷新外部数据。未命中不代表资料完整，也不能据此直接下结论。"
MAX_ITEMS = 2000


def identity(code, sheet, cell, evidence):
    # Based on Spreadsheet Auditor's Finding.fingerprint. Also bind content
    # and physical coordinates. Only an exact file revision may take notes.
    basis = json.dumps(
        [sheet.casefold(), cell.address, cell.value, evidence], ensure_ascii=False
    )
    return hashlib.sha256(f"{code}|{basis}".encode()).hexdigest()[:16]


class Subtotals:
    """Sparse row/column index, adapted from Spreadsheet Auditor _SubtotalIndex."""

    def __init__(self):
        self.lines = defaultdict(list)
        self.budget = 300_000

    def add(self, key, cell, parsed):
        if len(parsed.refs) != 1 or parsed.aggregate not in {"SUM", "SUBTOTAL"}:
            return
        ref = parsed.refs[0]
        if key != ref.sheet:
            return
        if ref.left == ref.right == cell.col and ref.top < ref.bottom:
            self.lines[key, "col", cell.col].append((cell.row, cell, parsed))
        if ref.top == ref.bottom == cell.row and ref.left < ref.right:
            self.lines[key, "row", cell.row].append((cell.col, cell, parsed))

    def prepare(self):
        for line in self.lines.values():
            line.sort(key=lambda obj: obj[0])

    def match(self, ref, outer, cell, origin):
        if ref.left == ref.right and ref.top < ref.bottom:
            line = self.lines.get((ref.sheet, "col", ref.left), [])
            start, end = ref.top, ref.bottom
        elif ref.top == ref.bottom and ref.left < ref.right:
            line = self.lines.get((ref.sheet, "row", ref.top), [])
            start, end = ref.left, ref.right
        else:
            return None
        for i in range(bisect_left(line, (start,)), bisect_right(line, (end + 1,))):
            self.budget -= 1
            if self.budget < 0:
                raise InvalidBook(
                    "嵌套汇总过多，无法在核查上限内完成，请按业务拆分原表"
                )
            _, sub, inner = line[i]
            if (ref.sheet == origin and cell is sub) or (
                outer == inner.aggregate == "SUBTOTAL"
            ):
                continue
            shared = ref.overlap(inner.refs[0])
            if shared:
                return sub, shared
        return None


def overlap(refs):
    for i, ref in enumerate(refs):
        for other in refs[i + 1 :]:
            point = ref.overlap(other)
            if point:
                return ref, other, point
    return None


def inspect(data, name):
    try:
        sheets, links = read(data)
    except InvalidBook:
        raise
    except Exception:  # noqa: BLE001 - do not echo XML, paths or parser internals
        raise InvalidBook(
            "无法读取原表，请核实 XLSX 结构、工作表类型及加密状态"
        ) from None
    digest = hashlib.sha256(data).hexdigest()
    revision = hashlib.sha256(f"{VERSION}|{digest}".encode()).hexdigest()
    findings, stats = [], []
    parsed = {}
    totals = Subtotals()
    for key, sheet in sheets.items():
        for pos, cell in sheet.cells.items():
            if cell.kind == "formula":
                p = parse(cell.value, sheet.name, sheets)
                parsed[key, pos] = p
                totals.add(key, cell, p)
    totals.prepare()
    for key, sheet in sheets.items():
        info = {
            "name": sheet.name,
            "hidden": sheet.hidden,
            "cells": len(sheet.cells),
            "formulas": 0,
            "manual": 0,
            "sums": 0,
            "issues": 0,
        }
        stats.append(info)
        for pos, cell in sheet.cells.items():
            if cell.kind in {"formula", "special", "error"}:
                inspect_cell(
                    sheet, cell, parsed.get((key, pos)), sheets, totals, info, findings
                )
    return {
        "name": name,
        "digest": digest,
        "revision": revision,
        "version": VERSION,
        "sheets": stats,
        "links": links,
        "items": findings,
        "boundary": BOUNDARY,
    }


def inspect_cell(sheet, cell, p, sheets, totals, info, findings):
    key, pos = sheet.name.casefold(), (cell.row, cell.col)

    def flag(code, reason, related=""):
        if len(findings) >= MAX_ITEMS:
            raise InvalidBook("线索超过 2,000 项，无法完整展示。请按业务拆分后核查")
        title, step = RULES[code]
        findings.append(
            {
                "id": identity(code, sheet.name, cell, reason),
                "code": code,
                "title": title,
                "sheet": sheet.name,
                "address": cell.address,
                "row": cell.row,
                "column": cell.col,
                "formula": cell.value,
                "reason": reason,
                "related": related,
                "step": step,
            }
        )
        info["issues"] += 1

    if cell.kind == "error":
        flag("ERROR", f"单元格存有错误值 {cell.value}")
    if cell.kind not in {"formula", "special"}:
        return
    info["formulas"] += 1
    if cell.error:
        flag("ERROR", f"原表公式缓存标记为 {cell.error}，未重算")
    if cell.kind == "special":
        flag("MANUAL", "共享、数组、数据表或空公式，未推断展开后的引用")
        info["manual"] += 1
        return
    if "#REF!" in p.errors:
        flag("REFERENCE", "公式包含 #REF! 引用错误标记")
    if p.errors - {"#REF!"} and not cell.error:
        flag("ERROR", "公式含错误常量 " + "、".join(sorted(p.errors - {"#REF!"})))
    if p.missing:
        flag("SHEET", "工作簿中未找到 " + "、".join(sorted(p.missing)))
    if p.external:
        flag("EXTERNAL", "公式引用其他文件、外部服务或链接函数")
    if p.manual:
        flag("MANUAL", "、".join(sorted(p.manual)))
        info["manual"] += 1
    if any(r.sheet == key and r.contains(*pos) for r in p.refs):
        flag("SELF", "公式引用的地址或范围包含当前单元格", cell.address)
    if not p.aggregate:
        return
    info["sums"] += 1
    match = overlap(p.refs)
    if match:
        first, second, address = match
        location = f"{sheets[first.sheet].name}!{address}"
        flag(
            "OVERLAP",
            f"{first.raw} 与 {second.raw} 至少同时包含 {location}",
            location,
        )
    if len(p.refs) != 1 or p.aggregate == "ADD":
        return
    ref = p.refs[0]
    gap = exclusion(ref, cell, sheet)
    if gap:
        flag(
            "RANGE_EXCLUSION",
            f"{ref.raw} 与汇总格之间还有 {gap.address}，原表数值为 {gap.value}",
            f"{sheet.name}!{gap.address}",
        )
    nested = totals.match(ref, p.aggregate, cell, key)
    if nested:
        sub, shared = nested
        target = sheets[ref.sheet].name
        flag(
            "SUBTOTAL",
            f"{ref.raw} 包含 {sub.address} 的小计 {sub.value}，两者都包含 {shared}",
            f"{target}!{sub.address} · {target}!{shared}",
        )
