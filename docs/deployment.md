# 部署说明

## 云服务器

建议起步 2 核 4 GB Linux，已安装 Docker Compose。构建前端时如内存不足，可在构建机预构建镜像。未实测此规模的并发容量。域名解析到服务器并开放 80/443，解包后在项目根目录执行以下命令。

    cp .env.example .env
    sed -i "s/^DB_PASSWORD=.*/DB_PASSWORD=$(openssl rand -hex 24)/" .env
    # 将 SITE 改为自己的域名，如 audit.example.org
    docker compose config --quiet
    docker compose up -d --build
    docker compose ps
    docker compose logs --tail=60 web gateway

SITE=:80 仅供本地 HTTP 测试。使用真实域名时 Caddy 自动处理 HTTPS。首次建立数据库时 deploy/init.sql 启用 vector。PostgreSQL 仅供内部访问。网关地址在 deploy/Dockerfile 和 compose.yaml 中保持一致。请勿直接对外暴露 Uvicorn 端口。部署后用模拟案例检查证书、上传、导出、隔离和删除，再考虑向访客开放。

配置 LOCAL_ENCODER 后可在开放服务前执行以下命令将模型预热到持久卷。

    docker compose run --rm web python -c "from backend.shared.retrieval import vectors; print(vectors(['付款']).shape)"

可选模型配置须同时提供 MODEL_URL（完整 HTTPS chat/completions 地址）、MODEL_NAME 和 MODEL_KEY，留空则关闭。INPUT_CNY_PER_M 与 OUTPUT_CNY_PER_M 分别为每百万输入输出 token 的人民币价格。每日按 DAILY_CALLS 和 DAILY_CNY / CALL_RESERVE_CNY 较低值限额，失败重试也占用。预留单价应覆盖单次最坏成本，这是估算控制，另在供应商侧设置实际扣费上限。限额数据库只记录日期与次数。勿将 .env、真实合同和密钥打包或提交。
