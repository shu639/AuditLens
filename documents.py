from io import BytesIO
from zipfile import ZipFile
from datetime import date
import os, re, hashlib, threading
import pymupdf as pdf
import openpyxl, xlsxwriter
from rank_bm25 import BM25Plus
import numpy as np
from audit import D, fields, detect


def sample(n):
    doc = pdf.open()
    page = doc.new_page(width=595, height=842)
    title = ["智能设备采购合同", "办公家具采购合同", "检测仪器采购合同"][n]
    seller = ["启明精密设备有限公司", "林川家居有限公司", "景和仪器有限公司"][n]
    no = f"CG-2025-00{n + 1}"
    total = [1000000, 480000, 650000][n]

    def line(y, t, size=13):
        page.insert_text(
            (56, y), t, fontname="china-s", fontsize=size, color=(0.09, 0.16, 0.25)
        )

    line(75, title, 23)
    line(115, "合同编号：" + no)
    line(150, "甲方：星海科技有限公司")
    line(180, "乙方：" + seller)
    line(220, "第一条　采购价款", 16)
    line(254, f"合同总金额：人民币 {total:,} 元（含税）。")
    line(305, "第二条　付款方式", 16)
    line(345, "2.1　预付款：合同签订后支付合同总金额的30%。")
    line(387, "2.2　验收款：设备验收合格后支付合同总金额的60%。")
    line(429, "2.3　质保金：验收满一年后支付合同总金额的10%。")
    line(490, "第三条　结算约定", 16)
    line(530, "所有款项应汇入乙方指定的对公账户。")
    line(570, "合同变更须经双方书面确认。")
    line(660, "签订日期：2025年01月10日")
    line(790, "审迹  /  模拟资料，仅供演示                                      01", 10)
    data = doc.tobytes(deflate=True)
    doc.close()
    output = BytesIO()
    book = xlsxwriter.Workbook(output)
    ws = book.add_worksheet("付款明细")
    ws.set_column(0, 6, 23)
    ws.set_column(2, 2, 32)
    ws.write_row(
        0,
        0,
        [a.split("|")[0] for a in fields.values()],
        book.add_format({"bg_color": "#123752", "font_color": "white", "bold": True}),
    )
    ws.freeze_panes(1, 0)
    vals = [
        [
            ("01-15", 300000, "预付款"),
            ("04-12", 400000, "验收款"),
            ("05-21", 280000, "验收款"),
            ("09-10", 100000, "质保金"),
        ],
        [
            ("01-17", 144000, "预付款"),
            ("05-01", 144000, "验收款"),
            ("05-01", 144000, "验收款"),
        ],
        [("01-22", 195000, "预付款"), ("04-03", 390000, "验收款")],
    ][n]
    for i, (day, amt, stage) in enumerate(vals, 1):
        ws.write_row(
            i,
            0,
            [
                "2025-" + day,
                amt,
                seller if n != 1 or i > 1 else "林川商贸有限公司",
                f"PAY-{i:03}",
                no,
                stage,
                "成功",
            ],
        )
    book.close()
    return data, output.getvalue()


def read_pdf(data):
    chunks = []
    with pdf.open(stream=data, filetype="pdf") as doc:
        if doc.needs_pass or not 1 <= len(doc) <= 100:
            raise ValueError("请上传未加密且不超过 100 页的 PDF")
        for page in doc:
            heading = ""
            for b in page.get_text("blocks", sort=True):
                if b[6] != 0:
                    continue
                t = b[4].strip()
                if not t:
                    continue
                if re.match(r"第.{1,6}[条章]", t):
                    heading = t.splitlines()[0][:50]
                for start in range(0, len(t), 500):
                    chunks.append(
                        dict(
                            page=page.number + 1,
                            box=list(b[:4]),
                            text=t[start : start + 500],
                            heading=heading,
                        )
                    )
                if len(chunks) > 2500:
                    raise ValueError("合同文本过长，请截取相关章节")
    if sum(len(c["text"]) for c in chunks) < 15:
        raise ValueError("未找到文字，请使用文本型 PDF")
    return chunks


def read_xlsx(data):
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
        source = ws.iter_rows(max_row=5002, max_col=ws.max_column or 80)
        headers = [str(c.value or "").strip() for c in next(source)]
        table = []
        for i, row in enumerate(source, 2):
            if i > 5001:
                raise ValueError("最多 5000 行数据")
            if any(c.data_type == "f" for c in row):
                raise ValueError(f"第 {i} 行含公式，请粘贴为值后上传")
            if any(c.value is not None for c in row):
                table.append((i, [c.value for c in row]))
        if not table:
            raise ValueError("请在首个工作表中提供表头和付款数据")
        return ws.title, headers, table
    finally:
        wb.close()


def tokens(t):
    t = re.sub(r"\s", "", t)
    return list(t) + [t[i : i + 2] for i in range(len(t) - 1)]


_encoder = None
_vector_lock = threading.Lock()


def vectors(texts):
    global _encoder
    if os.getenv("LOCAL_ENCODER"):
        from fastembed import TextEmbedding

        with _vector_lock:
            if _encoder is None:
                _encoder = TextEmbedding(
                    model_name=os.environ["LOCAL_ENCODER"], threads=2
                )
            return np.array(list(_encoder.embed(texts, batch_size=8)))
    # Offline feature hashing for low-memory installations.
    a = np.zeros((len(texts), 512), dtype=np.float32)
    for i, t in enumerate(texts):
        for word in tokens(
            t.replace("支付", "付款").replace("价款", "金额").replace("尾款", "质保金")
        ):
            a[i, int(hashlib.md5(word.encode()).hexdigest()[:6], 16) % 512] += 1
    return a / np.maximum(np.linalg.norm(a, axis=1, keepdims=True), 0.001)


def rank(
    chunks, query="付款 预付款 验收款 质保金 支付 比例 % 合同总金额", mode="payment"
):
    docs = [c["heading"] + " " + c["text"] for c in chunks]
    orders = []
    if mode != "vector":
        orders.append(
            np.argsort(-BM25Plus(list(map(tokens, docs))).get_scores(tokens(query)))
        )
    if mode != "bm25":
        vec = vectors([query] + docs)
        if os.getenv("DATABASE_URL"):
            import psycopg

            with psycopg.connect(os.environ["DATABASE_URL"]) as db:
                db.execute(
                    "CREATE TEMP TABLE fragments (id int, v vector) ON COMMIT DROP"
                )
                with db.cursor() as cur:
                    cur.executemany(
                        "INSERT INTO fragments VALUES (%s,%s::vector)",
                        [(i, str(v.tolist())) for i, v in enumerate(vec[1:])],
                    )
                orders.append(
                    [
                        r[0]
                        for r in db.execute(
                            "SELECT id FROM fragments ORDER BY v <=> %s::vector,id",
                            (str(vec[0].tolist()),),
                        )
                    ]
                )
        else:
            orders.append(np.argsort(-(vec[1:] @ vec[0])))
    scores = np.zeros(len(docs))
    for order in orders:
        for k, j in enumerate(order):
            scores[j] += 1 / (60 + k)
    if mode == "carbon":
        for i,c in enumerate(chunks):
            if re.search("排放总量|温室气体排放量|外购电量|碳中和|排放因子|排放.{0,6}下降", c["text"]):
                scores[i]*=1.3
    if mode == "payment":
        for i, c in enumerate(chunks):
            text = c["text"]
            # Prefer operative payment clauses to references in warranty and invoice sections.
            if re.search(r"\d[\d,. ]*\s*[%％元万]", text):
                scores[i] *= 1.20
            if re.search("合同签订|验收合格|期满|交付后|到账后|开票后|到货后", text):
                scores[i] *= 1.10
            if re.search("违约金|滞纳金|罚息", text):
                scores[i] *= 0.8
    return np.argsort(-scores).tolist()


def draft(chunks, headers, demo=None):
    alltext = "\n".join(re.sub(r"\s", "", c["text"]) for c in chunks)

    def grab(p):
        m = re.search(p, alltext)
        return m[1] if m else ""

    total = grab(
        r"(?:合同总金?额|合同总价|含税总价)[：:为]?(?:人民币)?[￥¥]?([\d,.]+)(?=元|圆|\n|$)"
    )
    total = D(total.replace(",", "") or 0)
    stages = []
    for i, c in enumerate(chunks):
        text = re.sub(r"\s", "", c["text"])
        for clause in re.split("[。；]", text):
            m = re.search(
                r"(预付款|首付款|验收款|进度款|质保金|尾款|到货款|保证金)", clause
            )
            pct = re.search(r"(\d+(?:\.\d+)?)%|(\d+(?:\.\d+)?)％", clause)
            val = re.search(r"([\d,]+(?:\.\d+)?)元", clause)
            if not m or not (pct or val):
                continue
            ratio = D((pct[1] or pct[2]) if pct else 0)
            stages.append(
                dict(
                    name=m[1],
                    pct=ratio,
                    cap=D(val[1].replace(",", ""))
                    if val
                    else round(total * ratio / 100, 2),
                    condition=clause[:500],
                    evidence=i,
                    earliest=None,
                    source="",
                    retention="质保" in m[1],
                )
            )
    if demo != None:
        for s, day, source in zip(
            stages,
            ["2025-01-10", "2025-04-02", None],
            ["合同签订日期", "模拟验收单 YS-01", ""],
        ):
            s.update(earliest=day, source=source)
    return dict(
        total=total,
        number=grab(r"合同编号[：:]?([A-Za-z0-9/-]+)"),
        seller=grab(r"(?:乙方|收款方|卖方)[：:]([^\n，。]+)"),
        stages=stages,
        cutoff="2025-12-31" if demo != None else str(date.today()),
        mapping=detect(headers),
        assignments={},
    )


def preview(chunks):
    out = []
    for i in rank(chunks)[:30]:
        t = chunks[i]["text"]
        if not re.search(
            "付款|支付|预付|质保|验收|结算|金额|价款|尾款|保证金|到货款|进度款|应付|首款",
            t,
        ):
            continue
        t = re.sub(
            r"[\u4e00-\u9fffA-Za-z0-9（）]{2,}(?:公司|银行|集团|事务所)|\d{7,}|\S+@\S+",
            "[已隐藏]",
            t,
        )
        t = re.sub(
            r"(?:甲方|乙方|账号|地址|联系人|开户行|电话|代表|签名)[：:].*",
            "[已隐藏]",
            t,
        )
        out.append(dict(index=i, text=t))
        if len(out) >= 12:
            break
    return out
