import pytest
from backend.carbon.greenwashing import DEFAULTS, hits, score, configure, version
from backend.carbon.sentences import sentences


@pytest.mark.parametrize(
    "i,yes,no,edge",
    [
        (1, "积极推动绿色转型", "积极推动销售", "积极推动减排，责任人已明确"),
        (2, "计划未来实现净零，现已达成", "计划实现净零", "计划实现净零，尚未实现"),
        (3, "碳排放大幅下降", "碳排放大幅下降15.3%", "并未显著减排"),
        (4, "植树证明全公司绿色转型", "参加环保植树", "植树不代表已实现零碳"),
        (5, "排放由供应商承担", "客户承担运费", "由供应商承担排放，纳入范围三"),
        (6, "购买碳汇实现净零", "购买碳汇用于研究", "未使用碳信用抵消排放"),
        (7, "仅披露工厂排放", "仅披露收入", "仅披露工厂排放，已重述"),
        (8, "已全面实现减排", "全面实现盈利", "尚未全面实现减排"),
        (9, "减排获得权威认证", "销售获得权威认证", "减排获权威认证，证书编号123"),
    ],
)
def test_rule(i, yes, no, edge):
    code = f"GW-{i:02}"
    assert [any(h["code"] == code for h in hits(t)) for t in [yes, no, edge]] == [
        True,
        False,
        False,
    ]


def test_explanation():
    s = dict(text="碳排放显著下降，显著下降。")
    s["hits"] = hits(s["text"])
    assert len(s["hits"]) == 2
    assert score(s, "矛盾")["score"] == 80
    assert score(s, "支持")["score"] == 25
    assert version(configure(DEFAULTS)) == version(DEFAULTS)
    with pytest.raises(ValueError):
        configure([dict(x, weight=40) for x in DEFAULTS])


def test_offsets():
    def line(t, p, y=120, kind="文本"):
        return dict(
            text=t, page=p, box=[12, y, 190, y + 12], kind=kind, heading="概览", block=1
        )

    chunks = [
        line("公司碳报告", 1, 8),
        line("碳\u200b排放 １２．", 1),
        line("５％。。已实现减排！", 1, 135),
        line("碳报告", 1, 190, "表格"),
        line("第 1 页", 1, 800),
        line("公司碳报告", 2, 8),
    ]
    a, b = list(sentences(chunks))
    assert a["refs"] == [1, 2] and a["text"] == "碳排放 12.5%。" and "１２" in a["raw"]
    assert b["refs"] == [2] and b["text"] == "已实现减排!"
