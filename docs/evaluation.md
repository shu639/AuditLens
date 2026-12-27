# 测试与科研评测

所有命令从仓库根目录运行。浏览器测试使用已启动的服务与本机 Chrome，默认访问 8732 端口，可用 AUDIT_TEST_URL 指定本地测试地址。浏览器输出保存在 frontend/test-results/。评测脚本会更新 backend/benchmarks/results/ 下的文件，只有需要更新基线时才提交结果。

## 碳审计

    uv pip install pytest fastembed
    .venv\Scripts\python -m pytest -q backend/tests
    $env:LOCAL_ENCODER="BAAI/bge-small-zh-v1.5"
    .venv\Scripts\python -m backend.benchmarks.carbon_eval
    npm.cmd --prefix frontend run test:carbon
    npm.cmd --prefix frontend run test:months
    npm.cmd --prefix frontend run test:payment

carbon_cases.json 按种子重建 50 套模拟资料，前 30 套为开发集，后 20 套使用不同企业、不同排序及文字模板。每份标注依次为声明矛盾、电力差异、单位电耗离群、异常重复。评测使用当前生成器基于种子给出的预期标签。两组仍共享生成器及部分数值规律，不代表第三方盲测。证据指标检查发现是否命中至少一项预期来源，Recall@5 每份报告统计三个目标片段。基础核对使用单个关键词、逐行乘法及固定阈值。实际耗时因硬件和模型缓存而异，未测人工时间节约。云端能力不在本地评测内。演示资料及例子不作为鉴证结论。

## 验证和实验

    uv pip install pytest fastembed
    .venv\Scripts\python -m pytest -q backend/tests/test_audit.py
    $env:LOCAL_ENCODER="BAAI/bge-small-zh-v1.5"
    .venv\Scripts\python -m backend.benchmarks.evaluate
    npm.cmd --prefix frontend run test:payment

浏览器测试需本机 Chrome 与 8732 服务，生成 home.png、payment-laptop.png、work.png 及 example.xlsx。evaluate.py 重新生成 metrics.json，包含 50 份合成条款集、150 条目标条款和 200 组付款记录。Recall@5 衡量前五条覆盖的目标条款比例，F1 按每组流水的发现标题集合做微平均。模板和付款条件重排均在同一开发集上迭代，不能当作独立真实测评。

仅在明确配置且愿意产生调用费用时运行 .venv\Scripts\python -m backend.benchmarks.compare_models。脚本只发送内置模拟资料，对比全文单次、检索单次和带引文校验的提取，记录耗时、调用次数、令牌及估算成本至 cloud-results.json。当前交付不含云模型实测成绩。
