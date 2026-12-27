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

## 打包前核对文件范围

Compose 使用仓库根目录作为上下文、`deploy/Dockerfile` 作为配方。请用支持 Dockerfile 专用忽略文件的 BuildKit 构建。[运行文件清单](../deploy/Dockerfile.dockerignore) 先排除全部路径，再逐个放行。恢复整个 frontend 或 backend 父目录会连带放行未提交的配置、依赖、测试输出和上传副本。

在带 Git 索引的开发目录中运行以下检查。第一条仅需要 Python 3.12 和 Git。第二条需要本机 Docker Buildx，采用空白基础镜像和合成占位文件，不拉取基础镜像、安装依赖或读取真实工作底稿。

```sh
python scripts/check_build_context.py
python scripts/check_build_context.py --docker
```

新增运行文件时先审核并暂存对应路径。核对脚本按 Git 已跟踪的文件名筛选业务 Python、前端源码和图标。依赖清单、构建配置、规则 JSON、两份评测汇总及第三方许可逐项列在脚本的 RUNTIME 集合中。新增这类文件时同步更新集合。运行 `python scripts/check_build_context.py --write` 后审查 `git diff -- deploy/Dockerfile.dockerignore`，再执行上述两项检查。严禁把资料或密钥写进获准的源文件。清单只能控制路径，不能替代内容检查。

### 本地容器验证

建议从经过审查的干净检出或 Git 归档构建。容器以 audit 用户运行，需保证发布包里的程序目录可进入、程序文件可读。若本地检出受严格 umask 限制，请在隔离的发布目录中按常规 Git 权限解包，保留原工作目录的访问限制。

在仓库根目录执行构建。下方端口只监听本机回环地址，避免与默认 8732 冲突。这里只测试应用容器，不需要生产数据库凭据或模型密钥。

```sh
docker buildx build --load -f deploy/Dockerfile -t auditlens-local:check .
docker run --rm -p 127.0.0.1:8734:8000 auditlens-local:check
```

另开终端，设置 AUDIT_TEST_URL 为 `http://127.0.0.1:8734` 后运行 `npm --prefix frontend run test:e2e`。前端依赖、浏览器和大样本测试所用的 .venv 在宿主机准备。检查各工作台首次进入、模拟资料和下载，确认原行追溯、规则及评测汇总可用。容器测试不代表 HTTPS、反向代理、持久化数据库和生产访问隔离已验证。

若受控网络中的容器未信任代理签发链，请按所在环境的受信任 CA 配置处理。不要关闭 TLS 校验或提交本机证书、私钥和包管理器配置。

## 个人电脑的 DeepSeek 协作

推荐[启动窗口隐藏输入](usage.md#审迹助手)。也可把 DEEPSEEK_API_KEY 仅注入运行 FastAPI 的本机进程。不要写入仓库、命令参数、浏览器配置、NEXT_PUBLIC 变量、共享服务或 Docker 镜像。该项独立于 MODEL_KEY，不会开启旧有合同或碳核查的外部处理。默认同一台电脑的所有调用共用原有每日预算。额度限制是本机估计，实际结算以提供商为准。

配置状态仅检查格式，不会发送测试请求。同源校验针对本机直连和项目默认开发代理。共享服务和非回环访问请使用本机建议。公开网关不能代替用户身份验证，不应给面向访客的后端注入私人密钥。命令行启动器检测到输入可能回显时会放弃读取。
