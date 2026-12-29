"""Local numeric evidence checks. Adapted from Hermetic grounding.ts (MIT)."""

import re
import unicodedata
from decimal import Decimal, InvalidOperation

# Keep years, small integers, units and percent. No magnitude suffixes:
# in this workflow t means tonnes. Never match by a relative tolerance.
NUMBER = re.compile(
    r"([-+]?(?:\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?)(?:[eE][-+]?\d+)?)"
    r"\s*(kgCO2e?/kWh|tCO2e/t|kgCO2e?|tCO2e?|MWh|kWh|t|%|年|月|行|页)?"
)
SENTENCES = re.compile(r"[。！？\n\r]+")


def claims(text):
    """Preserve the surrounding claim as well as each value and its unit."""
    for sentence in SENTENCES.split(unicodedata.normalize("NFKC", text)):
        sentence = sentence.strip()
        values = []

        def extract(match, values=values):
            try:
                number = Decimal(match[1].replace(",", ""))
            except InvalidOperation:
                raise ValueError("请检查复核意见的数值") from None
            values.append((number, match[2] or ""))
            return "\0"

        wording = NUMBER.sub(extract, sentence)
        if values:
            yield wording, tuple(values)


def verify(text, before, target):
    # Scope is one version of one finding. Never treat numbers in unrelated
    # ledger rows, elsewhere in the report, or in chat as supporting evidence.
    grounded = set()
    for value in (
        target["fact"],
        target["short"],
        target["step"],
        target["proof"],
        target["factor"],
        target["correction"],
    ):
        grounded.update(claims(value))
    added = (
        text.removeprefix(before).strip()
        if before and text.startswith(before + "\n")
        else text
    )
    if not all(claim in grounded for claim in claims(added)):
        raise ValueError(
            "数值、单位、期间或表述与本项依据不符。请保留核实过的原句，新增数据须在原复核流程核验"
        )
