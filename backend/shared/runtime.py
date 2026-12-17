import json
import threading
from pathlib import Path

BACKEND = Path(__file__).resolve().parents[1]
RESULTS = BACKEND / "benchmarks" / "results"
FRONTEND = BACKEND.parent / "frontend" / "out"
# PyMuPDF operations in both domains must share one lock.
pdf_lock = threading.RLock()


def read_metrics(name):
    path = RESULTS / name
    return json.loads(path.read_text(encoding="utf8")) if path.is_file() else {}
