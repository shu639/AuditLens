import os, threading, sqlite3
from decimal import Decimal
from datetime import date

lock = threading.Lock()


def reserve():
    # Reserve the configured worst-case price before each attempt, including retries.
    day = str(date.today())
    unit = Decimal(os.getenv("CALL_RESERVE_CNY", "0.5"))
    budget = Decimal(os.getenv("DAILY_CNY", "10"))
    if unit <= 0:
        raise ValueError("请配置单次调用预算")
    ceiling = min(int(os.getenv("DAILY_CALLS", "30")), int(budget // unit))
    with lock, sqlite3.connect(os.getenv("QUOTA_DB", "quota.db")) as db:
        db.execute("CREATE TABLE IF NOT EXISTS daily(day TEXT PRIMARY KEY,n INTEGER)")
        db.execute("INSERT OR IGNORE INTO daily VALUES(?,0)", (day,))
        if not db.execute(
            "UPDATE daily SET n=n+1 WHERE day=? AND n<?", (day, ceiling)
        ).rowcount:
            raise ValueError("今日模型预算已用完")
