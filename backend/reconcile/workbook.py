"""Snapshot of the two independent populations and the reviewer's allocations."""

from collections import defaultdict
from datetime import date

from backend.shared.workbooks import create, table

from .rules import KINDS, SIDE


def total(rows, assigned):
    got = paid = used = 0
    for r in rows:
        if r["id"] in assigned:
            used += 1
        elif r["amount"] > 0:
            got += r["amount"]
        else:
            paid -= r["amount"]
    return len(rows), used, got, paid


def workbook(result, decisions, assigned):
    buf, wb, header, money, text = create()
    main = table(
        wb, "核对概览", ["核对项目", "银行流水", "账面收付"], [24, 72, 72], header
    )
    for i, (desc, key) in enumerate(
        [("来源文件", "name"), ("首表", "sheet"), ("原件 SHA-256", "digest")], 1
    ):
        main.write(i, 0, desc)
        main.write_row(i, 1, [result["sources"][s][key] for s in SIDE], text)
        main.set_row(i, 36)
    for i, title in enumerate(
        ["原始笔数", "已确认笔数", "收入合计", "支出合计", "未确认收入", "未确认支出"],
        4,
    ):
        main.write(i, 0, title)
    for j, side in enumerate(SIDE, 1):
        rows = result[side]
        n, used, got, paid = total(rows, assigned)
        main.write(4, j, n)
        main.write(5, j, used)
        income = sum(max(0, x["amount"]) for x in rows)
        expense = sum(max(0, -x["amount"]) for x in rows)
        for i, value in enumerate([income, expense, got, paid], 6):
            main.write_number(i, j, value / 100, money)
    for i, (label, summary) in enumerate(
        [
            (
                "核对规则",
                f"{result['version']}　同一账号、同方向、合计等额，每笔与单笔侧日期相差不超过 {result['days']} 个自然日。",
            ),
            (
                "计算口径",
                "人民币元，按企业视角区分收支。未确认金额按原方向分别汇总，不能直接认定错账。",
            ),
            (
                "候选与结论",
                "候选只供核实。名称相似度仅影响排序。仅人工确认的配对会从未确认金额中扣除。",
            ),
            (
                "证据定位",
                "B 代表银行，L 代表账面。以来源文件、首表和原行号追溯。请留存两份原件。",
            ),
            (
                "分配口径",
                "每组一行汇总。拆合组一侧为单笔，另一侧为 2 至 4 笔。分配明细按各小笔列金额，单笔侧索引可在同组重复，不重复累计整笔金额。",
            ),
            (
                "复核范围",
                "包含全部导入记录。线索和复核意见为导出时快照，修改明细后请重新导入对账。",
            ),
        ],
        10,
    ):
        main.write(i, 0, label)
        main.write(i, 1, summary, text)
        main.set_row(i, 48)
    by_account = table(
        wb,
        "分户核对",
        [
            "银行账号",
            "资料",
            "原始笔数",
            "确认笔数",
            "未确认笔数",
            "未确认收入",
            "未确认支出",
            "未确认净额",
        ],
        [24, 16, 14, 14, 16, 22, 22, 22],
        header,
    )
    groups = defaultdict(lambda: {"bank": [], "book": []})
    for s in SIDE:
        for r in result[s]:
            groups[r["account"]][s].append(r)
    i = 0
    for account, parts in sorted(groups.items()):
        for s, rows in parts.items():
            i += 1
            n, used, got, paid = total(rows, assigned)
            by_account.write_row(i, 0, [account, SIDE[s], n, used, n - used])
            by_account.write_number(i, 5, got / 100, money)
            by_account.write_number(i, 6, paid / 100, money)
            by_account.write_formula(
                i, 7, f"=ROUND(F{i + 1}-G{i + 1},2)", money, (got - paid) / 100
            )
    by_account.autofilter(0, 0, i, 7)

    indexed = {r["id"]: r for s in SIDE for r in result[s]}
    write_groups(wb, header, money, text, indexed, decisions.pairs, assigned)
    for side, title in SIDE.items():
        sheet = table(
            wb,
            title,
            [
                "索引",
                "原行号",
                "日期",
                "银行账号",
                "流水号",
                "凭证号",
                "对方户名",
                "收入",
                "支出",
                "摘要",
                "初筛结果",
                "核对原因",
                "同向等额笔数",
                "同号笔数",
                "确认组号",
                "复核状态",
                "原行备注",
            ],
            [12, 12, 16, 24, 24, 20, 32, 21, 21, 42, 17, 56, 17, 14, 15, 15, 55],
            header,
        )
        for i, r in enumerate(result[side], 1):
            key = r["id"]
            sheet.write_row(
                i,
                0,
                [
                    key,
                    r["row"],
                    r["date"],
                    r["account"],
                    r["reference"],
                    r["voucher"],
                    r["party"],
                ],
            )
            sheet.write_number(
                i, 7 if r["amount"] > 0 else 8, abs(r["amount"]) / 100, money
            )
            sheet.write(i, 9, r["memo"], text)
            sheet.write(i, 10, KINDS[r["kind"]])
            sheet.write(i, 11, r["reason"], text)
            sheet.write_row(
                i,
                12,
                [
                    r["count"],
                    r["sameRef"],
                    assigned.get(key, ""),
                    "已确认" if key in assigned else "未确认",
                ],
            )
            note = decisions.notes.get(key, "")
            sheet.write(i, 16, note, text)
            sheet.set_row(
                i,
                min(
                    400,
                    44
                    + 18
                    * max(len(r["memo"]) // 18, len(note) // 24 + note.count("\n")),
                ),
            )
        sheet.autofilter(0, 0, len(result[side]), 16)
    wb.close()
    return buf.getvalue()


def write_groups(wb, header, money, text, indexed, pairs, assigned):
    register = table(
        wb,
        "配对明细",
        [
            "组号",
            "银行索引",
            "银行原行",
            "账面索引",
            "账面原行",
            "银行账号",
            "方向",
            "银行金额",
            "账面金额",
            "银行减账面",
            "复核依据",
            "银行笔数",
            "账面笔数",
            "分配合计",
            "银行减分配",
        ],
        [12, 28, 20, 28, 20, 24, 12, 22, 22, 22, 60, 12, 12, 22, 22],
        header,
    )
    detail = table(
        wb,
        "分配明细",
        [
            "组号",
            "组内序号",
            "银行索引",
            "银行原行",
            "交易日期",
            "账面索引",
            "账面原行",
            "记账日期",
            "相差天数",
            "银行账号",
            "方向",
            "分配金额",
            "银行流水号",
            "账面流水号",
            "凭证号",
            "银行户名",
            "账面户名",
        ],
        [12, 14, 14, 14, 16, 14, 14, 16, 14, 24, 12, 22, 24, 24, 18, 32, 32],
        header,
    )
    # Distribution is represented once per edge. Only a single row may
    # connect to multiple counterparties, all inside the same verified group.
    last = 1 + sum(max(len(p.banks), len(p.books)) for p in pairs)
    seq = 0
    for i, pair in enumerate(pairs, 1):
        banks = [indexed[k] for k in pair.banks]
        books = [indexed[k] for k in pair.books]
        group = assigned[pair.banks[0]]
        direction = "收入" if banks[0]["amount"] > 0 else "支出"
        account = banks[0]["account"]
        for j in range(max(len(banks), len(books))):
            b = banks[0 if len(banks) == 1 else j]
            l = books[0 if len(books) == 1 else j]
            gap = abs(
                (date.fromisoformat(b["date"]) - date.fromisoformat(l["date"])).days
            )
            allocated = l if len(banks) == 1 else b
            seq += 1
            detail.write_row(
                seq,
                0,
                [
                    group,
                    j + 1,
                    b["id"],
                    b["row"],
                    b["date"],
                    l["id"],
                    l["row"],
                    l["date"],
                    gap,
                    account,
                    direction,
                ],
            )
            detail.write_number(seq, 11, abs(allocated["amount"]) / 100, money)
            detail.write_row(
                seq,
                12,
                [b["reference"], l["reference"], l["voucher"], b["party"], l["party"]],
                text,
            )
            detail.set_row(seq, 36)
        register.write(i, 0, group)
        for column, side in ((1, banks), (3, books)):
            if len(side) == 1:
                register.write_row(i, column, [side[0]["id"], side[0]["row"]])
            else:
                register.write(i, column, " / ".join(x["id"] for x in side), text)
                register.write(
                    i, column + 1, " / ".join(str(x["row"]) for x in side), text
                )
        register.write_row(i, 5, [account, direction])
        amount = abs(sum(r["amount"] for r in banks)) / 100
        register.write_number(i, 7, amount, money)
        register.write_number(i, 8, abs(sum(r["amount"] for r in books)) / 100, money)
        row = i + 1
        register.write_formula(i, 9, f"=ROUND(H{row}-I{row},2)", money, 0)
        register.write(i, 10, pair.note, text)
        register.write_row(i, 11, [len(banks), len(books)])
        register.write_formula(
            i,
            13,
            f"=ROUND(SUMIF('分配明细'!$A$2:$A${last},A{row},'分配明细'!$L$2:$L${last}),2)",
            money,
            amount,
        )
        register.write_formula(i, 14, f"=ROUND(H{row}-N{row},2)", money, 0)
        register.set_row(
            i, min(400, 44 + 18 * (len(pair.note) // 26 + pair.note.count("\n")))
        )
    if pairs:
        register.autofilter(0, 0, len(pairs), 14)
        detail.autofilter(0, 0, seq, 16)
