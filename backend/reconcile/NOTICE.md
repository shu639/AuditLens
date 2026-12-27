# 银行对账使用的第三方组件

## Open Reconcile

Copyright 2024 Pravin Khandke. Licensed under the Apache License, Version 2.0.

上游 [pravin-khandke/open-reconcile](https://github.com/pravin-khandke/open-reconcile/tree/99bd8d0e35345bdeb8278bd66f5c6b56a695d52a) 固定版本 `99bd8d0e35345bdeb8278bd66f5c6b56a695d52a`。仓库 [LICENSE](https://github.com/pravin-khandke/open-reconcile/blob/99bd8d0e35345bdeb8278bd66f5c6b56a695d52a/LICENSE) 连同署名保留在 [licenses/open-reconcile.txt](licenses/open-reconcile.txt)。该提交的目录树未列出单独的 NOTICE。

- `names.py` 将 [MatchText.nameTokens](https://github.com/pravin-khandke/open-reconcile/blob/99bd8d0e35345bdeb8278bd66f5c6b56a695d52a/backend/src/main/java/com/openreconcile/matching/MatchText.java) 的分词、后缀回退与 [Scorer.nameSimilarity](https://github.com/pravin-khandke/open-reconcile/blob/99bd8d0e35345bdeb8278bd66f5c6b56a695d52a/backend/src/main/java/com/openreconcile/matching/Scorer.java) 的两次比较移植为 Python。采用 NFKC、Unicode 字符类别、大小写折叠和 RapidFuzz，保留中文公司后缀，空名称不打分。名称相似只影响候选展示顺序。
- `backend/tests/test_reconcile.py` 从 [ScorerTest](https://github.com/pravin-khandke/open-reconcile/blob/99bd8d0e35345bdeb8278bd66f5c6b56a695d52a/backend/src/test/java/com/openreconcile/matching/ScorerTest.java) 移植公司后缀、词序及标点测试，补充中文和缺失值反例。使用模拟数据。
- [combinations.py](combinations.py) 从 [CombinationFinder](https://github.com/pravin-khandke/open-reconcile/blob/99bd8d0e35345bdeb8278bd66f5c6b56a695d52a/backend/src/main/java/com/openreconcile/matching/CombinationFinder.java) 移植按金额降序、前缀和剪枝、按组合长度和原候选次序排序的搜索。改为按分精确配平、每组 2 至 4 笔、双向使用、按固定访问量终止及显式披露各项截断。没有引入上游发票、税率或容差模型。
- [test_combinations.py](../tests/test_combinations.py) 从 [CombinationFinderTest](https://github.com/pravin-khandke/open-reconcile/blob/99bd8d0e35345bdeb8278bd66f5c6b56a695d52a/backend/src/test/java/com/openreconcile/matching/CombinationFinderTest.java) 移植组合长度、排除单行、重复金额排序、分币精度与上限等案例，增加小规模穷举、双向原行防重和分配底稿校验。
- 未引入上游服务、数据库、OCR、插件或样本。Java 项目的其余代码不在本应用内运行。

## RapidFuzz

`rapidfuzz==4.0.1` 直接调用 [JaroWinkler.similarity](https://github.com/rapidfuzz/RapidFuzz/blob/9357ccc947b138149f39ef36a0cb0a31d8e008af/src/rapidfuzz/distance/JaroWinkler.py)。[v4.0.1](https://github.com/rapidfuzz/RapidFuzz/tree/9357ccc947b138149f39ef36a0cb0a31d8e008af) 固定提交 `9357ccc947b138149f39ef36a0cb0a31d8e008af`，使用上游发行包，没有修改库代码。

- RapidFuzz · Copyright © 2020-present Max Bachmann, Copyright © 2011 Adam Cohen. [MIT 原文](https://github.com/rapidfuzz/RapidFuzz/blob/9357ccc947b138149f39ef36a0cb0a31d8e008af/LICENSE) 与 [随附副本](licenses/rapidfuzz.txt)。
- rapidfuzz-cpp · Copyright © 2020 Max Bachmann, Copyright © 2011 Adam Cohen. [该版本引用的 C++ 子模块](https://github.com/rapidfuzz/rapidfuzz-cpp/tree/9947fcb3e2183caad69652f7f7eec7eee21413f2) 的 [MIT 原文](https://github.com/rapidfuzz/rapidfuzz-cpp/blob/9947fcb3e2183caad69652f7f7eec7eee21413f2/LICENSE) 与 [随附副本](licenses/rapidfuzz-cpp.txt)。
