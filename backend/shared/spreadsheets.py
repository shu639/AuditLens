from io import BytesIO
from zipfile import ZipFile

import openpyxl


def read_xlsx(data, *, strict=False):
    with ZipFile(BytesIO(data)) as z:
        if (
            len(z.infolist()) > 1000
            or sum(f.file_size for f in z.infolist()) > 60000000
        ):
            raise ValueError("表格解压后过大")
    wb = openpyxl.load_workbook(
        BytesIO(data), read_only=True, data_only=False, keep_links=False
    )
    try:
        ws = wb.worksheets[0]
        if (ws.max_row or 0) > 5001 or (ws.max_column or 0) > 80:
            raise ValueError("首表最多 5000 行数据、80 列")
        if strict:
            # Some stream writers omit dimensions or report only A1. Capping
            # max_col before inspecting cells would silently drop extra fields.
            ws.reset_dimensions()
            source = ws.iter_rows(max_row=5002)
        else:
            source = ws.iter_rows(max_row=5002, max_col=ws.max_column or 80)
        first = next(source, ())
        if len(first) > 80:
            raise ValueError("首表最多 80 列")
        if strict and any(c.data_type in ("e", "f") for c in first):
            raise ValueError("首表表头含公式或错误，请先改为列名")
        headers = [str(c.value or "").strip() for c in first]
        table = []
        for i, row in enumerate(source, 2):
            if i > 5001:
                raise ValueError("最多 5000 行数据")
            if len(row) > 80:
                raise ValueError(f"第 {i} 行超出首表上限 80 列")
            if any(c.data_type == "f" for c in row):
                raise ValueError(f"第 {i} 行含公式，请粘贴为值后上传")
            if strict and any(c.data_type == "e" for c in row):
                raise ValueError(f"第 {i} 行含 Excel 错误值，请修正后重试")
            if any(c.value is not None for c in row):
                values = [c.value for c in row]
                values.extend([None] * (len(headers) - len(values)))
                table.append((i, values))
        if not table:
            raise ValueError("请在首个工作表中提供表头和数据行")
        return ws.title, headers, table
    finally:
        wb.close()
