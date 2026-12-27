"""Desktop working papers with explicit formulas and inert user text."""

from io import BytesIO

import xlsxwriter


def create():
    out = BytesIO()
    book = xlsxwriter.Workbook(
        out, {"in_memory": True, "strings_to_formulas": False, "strings_to_urls": False}
    )
    header = book.add_format(
        {
            "bold": True,
            "font_color": "white",
            "bg_color": "#292C32",
            "valign": "vcenter",
        }
    )
    money = book.add_format({"num_format": "#,##0.00;[Red]-#,##0.00;0.00"})
    text = book.add_format({"num_format": "@", "valign": "vcenter", "text_wrap": True})
    return out, book, header, money, text


def table(book, name, labels, widths, header):
    sheet = book.add_worksheet(name)
    sheet.write_row(0, 0, labels, header)
    sheet.set_row(0, 26)
    sheet.freeze_panes(1, 1)
    sheet.repeat_rows(0)
    sheet.set_landscape()
    sheet.fit_to_pages(1, 0)
    for i, width in enumerate(widths):
        sheet.set_column(i, i, width)
    return sheet
