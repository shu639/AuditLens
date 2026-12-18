"""Narrative evidence is a view over PDF chunks. Never renumber the originals."""

import re
import unicodedata
from collections import defaultdict

PAGE = re.compile(r"(?:第\s*)?\d{1,3}\s*(?:页)?(?:\s*[/共]\s*\d{1,3}\s*页?)?")
STOP = re.compile(
    r"(?<=[。！？!?;；])(?=[^。！？!?;；”’」])|(?<=[。！？!?;；][”’」])|(?<=\.)(?=\s+[A-Z])|\n+"
)


def clean(text):
    s = unicodedata.normalize("NFKC", text)
    s = re.sub(r"[\u200b-\u200f\u2060\ufeff\u00ad]", "", s)
    s = re.sub(r"([。!?;,])\1+", r"\1", s)
    return re.sub(r"\s+", " ", s).strip()


def sentences(chunks):
    margins = defaultdict(set)

    def signature(c):
        box = c["box"]
        h = c.get("height", 842)
        if box[1] > h * 0.09 and box[3] < h * 0.91:
            return None
        return (box[1] < h * 0.09, re.sub(r"\s*\d{1,3}$", "", clean(c["text"])))

    for c in chunks:
        if c.get("kind") != "表格" and (key := signature(c)):
            margins[key].add(c["page"])

    # A block may wrap across lines. Keep every contributing E number and box.
    group = []

    def flush():
        if not group:
            return
        text = "".join(c["text"] for _, c in group)
        start = 0
        for n, raw in enumerate(STOP.split(text)):
            pos = text.find(raw, start)
            start = pos + len(raw)
            value = clean(raw)
            if not value or not re.search(r"\w", value):
                continue
            offset = 0
            refs = []
            for i, c in group:
                if offset < start and offset + len(c["text"]) > pos:
                    refs.append(i)
                offset += len(c["text"])
            first = chunks[refs[0]]
            yield dict(
                id=f"S{group[0][0] + 1}-{n + 1}",
                raw=raw,
                text=value,
                page=first["page"],
                heading=first.get("heading") or "未分章节",
                refs=refs,
                boxes=[chunks[j]["box"] for j in refs],
            )
        group.clear()

    for i, c in enumerate(chunks):
        t = clean(c["text"])
        if (
            c.get("kind") == "表格"
            or PAGE.fullmatch(t.strip("-— "))
            or len(margins.get(signature(c), ())) >= 2
        ):
            yield from flush()
            continue
        if group:
            prev = group[-1][1]
            if not (
                c.get("block") is not None
                and c["block"] == prev.get("block")
                and c["page"] == prev["page"]
                and prev.get("heading") == c.get("heading")
                and len(group) < 8
                and not re.search(r"[。！？;；]$", prev["text"])
            ):
                yield from flush()
        group.append((i, c))
    yield from flush()
