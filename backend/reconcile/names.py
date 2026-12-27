"""Name ranking, adapted from Open Reconcile 99bd8d0 (Apache-2.0).

Copyright 2024 Pravin Khandke. See NOTICE.md and licenses/open-reconcile.txt.
Changed for AuditLens: Python/RapidFuzz, Unicode normalization, missing data
and integer display scores. None of these comparisons authorizes a match.
"""

from unicodedata import category, normalize

from rapidfuzz.distance import JaroWinkler

SUFFIXES = frozenset(
    [
        "inc",
        "llc",
        "ltd",
        "pvt",
        "private",
        "limited",
        "corp",
        "corporation",
        "co",
        "company",
        "llp",
        "plc",
        "incorporated",
    ]
)


def name_forms(name: str) -> tuple[str, str]:
    # MatchText.nameTokens. Preserve Unicode marks as well as letters and digits.
    text = normalize("NFKC", name).casefold()
    words = "".join(c if category(c)[0] in "LNM" else " " for c in text).split()
    tokens = [t for t in words if t not in SUFFIXES] or words
    return " ".join(tokens), " ".join(sorted(tokens))


def similarity(a: tuple[str, str], b: tuple[str, str]) -> int | None:
    # Port of Scorer.nameSimilarity. Unknown names have no score, not a perfect tie.
    if not a[0] or not b[0]:
        return None
    straight = JaroWinkler.similarity(a[0], b[0])
    ordered = JaroWinkler.similarity(a[1], b[1])
    return round(max(straight, ordered) * 100)
