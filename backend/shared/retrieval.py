import os, re, hashlib, threading
from rank_bm25 import BM25Plus
import numpy as np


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
        for i, c in enumerate(chunks):
            if re.search(
                "排放总量|温室气体排放量|外购电量|碳中和|排放因子|排放.{0,6}下降",
                c["text"],
            ):
                scores[i] *= 1.3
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
