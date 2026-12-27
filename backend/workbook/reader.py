"""Read sparse OOXML cell records, ignoring stored formula results as evidence."""

import posixpath
import re
from dataclasses import dataclass
from io import BytesIO
from zipfile import ZipFile

from defusedxml import ElementTree as xml
from openpyxl.styles.numbers import BUILTIN_FORMATS, is_date_format
from openpyxl.utils.cell import coordinate_to_tuple, get_column_letter

SIZE = 20 * 1024 * 1024
NS = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"
REL = "{http://schemas.openxmlformats.org/officeDocument/2006/relationships}"
ADDRESS = re.compile(r"[A-Za-z]{1,3}[1-9][0-9]{0,6}")
NUMBER = re.compile(r"[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][-+]?\d+)?")
MAX_CELLS, MAX_FORMULAS = 200_000, 30_000


class InvalidBook(ValueError):
    pass


@dataclass(slots=True)
class Cell:
    row: int
    col: int
    kind: str
    value: str
    error: str = ""

    @property
    def address(self):
        return f"{get_column_letter(self.col)}{self.row}"


@dataclass(slots=True)
class Sheet:
    name: str
    hidden: bool
    cells: dict[tuple[int, int], Cell]


def small(z, path):
    if z.getinfo(path).file_size > 2_000_000:
        raise InvalidBook("工作簿索引或样式过大")
    return xml.fromstring(z.read(path), forbid_dtd=True)


def parts(z):
    rels = {}
    for node in small(z, "xl/_rels/workbook.xml.rels"):
        key = node.attrib["Id"]
        if key in rels:
            raise InvalidBook("工作簿引用标识重复")
        rels[key] = node.attrib
    seen, paths = set(), set()
    for tab in small(z, "xl/workbook.xml").find(NS + "sheets"):
        name = tab.attrib["name"]
        if not (1 <= len(name) <= 31) or name.casefold() in seen:
            raise InvalidBook("工作表重名或名称不符合 XLSX 规范")
        seen.add(name.casefold())
        link = rels[tab.attrib[REL + "id"]]
        target = link["Target"]
        path = posixpath.normpath(posixpath.join("/xl", target)).lstrip("/")
        if (
            not link["Type"].endswith("/worksheet")
            or link.get("TargetMode", "Internal") != "Internal"
            or not path.startswith("xl/worksheets/")
            or not path.endswith(".xml")
            or path in paths
        ):
            raise InvalidBook("仅支持内部普通工作表，请检查图表页、宏表或外部引用")
        paths.add(path)
        if len(paths) > 40:
            raise InvalidBook("原表核查最多支持 40 张工作表")
        yield name, tab.get("state", "visible") != "visible", path


def elements(z, path, tag):
    """Iterate only real records. Never expand declared dimensions, ranges or blank rows."""
    with z.open(path) as src:
        stack = []
        root = NS + ("worksheet" if tag == "c" else "sst")
        parent = NS + ("row" if tag == "c" else "sst")
        rows = False
        nested = False
        count = 0
        for event, node in xml.iterparse(src, events=("start", "end"), forbid_dtd=True):
            if event == "start":
                count += 1
                if not stack and node.tag != root:
                    raise InvalidBook("无法确认工作表或共享文本的结构")
                if node.tag == NS + "sheetData" and len(stack) == 1:
                    if rows:
                        raise InvalidBook("工作表包含重复数据区")
                    rows = True
                if node.tag == NS + tag:
                    if (
                        nested
                        or not stack
                        or stack[-1].tag != parent
                        or (
                            tag == "c"
                            and (len(stack) != 3 or stack[-2].tag != NS + "sheetData")
                        )
                    ):
                        raise InvalidBook("单元格记录位置异常")
                    nested = True
                stack.append(node)
                if len(stack) > 64 or count > 1_500_000:
                    raise InvalidBook("表格结构过深或部件过多")
                continue
            if node.tag == NS + tag:
                yield node
                nested = False
            if not nested and len(stack) > 1:
                stack[-2].remove(node)
                node.clear()
            stack.pop()
        if tag == "c" and not rows:
            raise InvalidBook("工作表缺少数据区")


def string_value(node):
    return (
        "".join(t.text or "" for t in node.iter(NS + "t")) if node is not None else ""
    )


def date_styles(z):
    if "xl/styles.xml" not in z.namelist():
        return set()
    styles = small(z, "xl/styles.xml")
    custom = {
        int(n.attrib["numFmtId"]): n.attrib["formatCode"]
        for n in styles.findall(f"{NS}numFmts/{NS}numFmt")
    }
    dates = set()
    for i, xf in enumerate(styles.findall(f"{NS}cellXfs/{NS}xf")):
        num = int(xf.get("numFmtId", "0"))
        if is_date_format(custom.get(num, BUILTIN_FORMATS.get(num, ""))):
            dates.add(i)
    return dates


def read_cell(node, strings, dates):
    address = node.get("r", "")
    if not ADDRESS.fullmatch(address):
        raise InvalidBook("工作表缺少有效单元格坐标")
    row, col = coordinate_to_tuple(address.upper())
    if row > 1048576 or col > 16384:
        raise InvalidBook("原表坐标超出 Excel 行列限制")
    kind = node.get("t", "n")
    formula = node.find(NS + "f")
    raw = node.findtext(NS + "v", "")
    if formula is not None:
        text = formula.text or ""
        if len(text) > 8192:
            raise InvalidBook("单个公式超过 8192 字符")
        ordinary = text and formula.get("t", "normal") == "normal"
        return Cell(
            row,
            col,
            "formula" if ordinary else "special",
            "=" + text if text else "",
            raw[:60] if kind == "e" else "",
        )
    if kind == "e":
        return Cell(row, col, "error", raw[:60])
    if kind == "s":
        if not raw.isascii() or not raw.isdigit() or int(raw) >= len(strings):
            raise InvalidBook("原表共享文本索引损坏")
        raw = strings[int(raw)]
    elif kind == "inlineStr":
        raw = string_value(node.find(NS + "is"))
    elif (
        kind == "n"
        and raw
        and int(node.get("s", "0")) not in dates
        and len(raw) <= 64
        and NUMBER.fullmatch(raw)
    ):
        return Cell(row, col, "number", raw)
    return Cell(row, col, "text", raw[:120])


def read(data):
    if not data or len(data) > SIZE:
        raise InvalidBook("请选择 20 MB 以内的 XLSX 原表")
    with ZipFile(BytesIO(data)) as z:
        files = z.infolist()
        names = {x.filename.casefold() for x in files}
        if len(files) > 1000 or sum(x.file_size for x in files) > 60_000_000:
            raise InvalidBook("原表解压后超过 60 MB 或包含过多部件")
        if len(names) != len(files) or any(x.flag_bits & 1 for x in files):
            raise InvalidBook("不支持加密或重复部件")
        if any(
            "vbaproject" in n or n.startswith("xl/macrosheets/") for n in names
        ) or any(
            "macroenabled" in n.get("ContentType", "").lower()
            for n in small(z, "[Content_Types].xml")
        ):
            raise InvalidBook("不支持含宏工作簿，请选用普通 XLSX")
        tables = list(parts(z))
        if not tables:
            raise InvalidBook("原表没有可核查工作表")
        dates = date_styles(z)
        strings = []
        if "xl/sharedStrings.xml" in z.namelist():
            for s in elements(z, "xl/sharedStrings.xml", "si"):
                if len(strings) >= MAX_CELLS:
                    raise InvalidBook("原表共享文本超过 20 万项")
                strings.append(string_value(s)[:120])
        sheets = {}
        total = count = length = 0
        for name, hidden, path in tables:
            cells = {}
            sheets[name.casefold()] = Sheet(name, hidden, cells)
            for node in elements(z, path, "c"):
                total += 1
                if total > MAX_CELLS:
                    raise InvalidBook("原表最多 20 万个单元格，含空白格式单元格")
                cell = read_cell(node, strings, dates)
                if (cell.row, cell.col) in cells:
                    raise InvalidBook("原表出现重复单元格坐标")
                if cell.kind in {"formula", "special"}:
                    count += 1
                    length += len(cell.value)
                    if count > MAX_FORMULAS or length > 2_000_000:
                        raise InvalidBook("原表最多 3 万个公式，合计 200 万字符")
                cells[cell.row, cell.col] = cell
        links = any(
            n.startswith(("xl/externallinks/", "xl/querytables/", "xl/connections.xml"))
            for n in names
        )
    return sheets, links
