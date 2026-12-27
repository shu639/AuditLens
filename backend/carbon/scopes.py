"""Separate a Scope identifier from adjacent measured emissions without editing evidence."""

import re
import unicodedata

# Numeric scope labels need a delimiter before a number. With "范围2123" the
# field boundary has already been lost and cannot safely be reconstructed.
_LABEL = re.compile(
    r"(?:范\s*围|(?<![a-z])scope)\s*([一二三]|[123](?![0-9]|[.,][0-9]))", re.IGNORECASE
)
_HIDDEN_NUMBER = re.compile(r"CO\s*2(?:\s*e)?", re.IGNORECASE)
_PERIOD = re.compile(r"(?<!\d)(20[0-9]{2})(?:\s*年|(?=\s+范围[一二三]))")
_NUMBER = re.compile(r"\d+(?:,\d{3})*(?:\.\d+)?")
_TRANSLATE = str.maketrans("123", "一二三")
_CLEAN = str.maketrans({"−": "-", "–": "-", "\u2009": " ", "\u2007": " "})


def scope_text(raw):
    """Return a separate reading view and whether the line requires manual splitting."""
    # Modified from quantulum3 clean_text (MIT, see NOTICE.md). Normalize
    # spacing and signs in the reading view, never in the PDF chunk or box.
    line = unicodedata.normalize("NFKC", raw).translate(_CLEAN)
    text, labels = _LABEL.subn(lambda m: "范围" + m[1].translate(_TRANSLATE), line)
    if not labels:
        return raw, False
    # CO2 or CO₂ is a constituent of the unit. Years are metadata only if
    # explicitly marked or directly preceding the scope label.
    values, years = _PERIOD.subn(" ", _HIDDEN_NUMBER.sub(" ", text))
    ambiguous = (
        labels > 1
        or years > 1
        or len(_NUMBER.findall(values)) > 1
        or bool(re.search(r"(?<![0-9])[.,][0-9]", values))
        or bool(re.search("范围[一二三](?:和|及|、|/|与)[一二三123]", values))
        or ("地点法" in text and "市场法" in text)
    )
    return text, ambiguous
