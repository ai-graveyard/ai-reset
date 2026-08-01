<p align="center">
  <img src="public/logo.svg" alt="AI Reset logo" width="108" height="108">
</p>

<h1 align="center">AI Reset</h1>

<p align="center">
  <a href="https://ai-reset.v2ai.org/">在线预览</a> ·
  <a href="https://github.com/ai-graveyard/ai-reset">源码仓库</a> ·
  <a href="LICENSE">MIT 协议</a>
</p>

<p align="center">
  <a href="README.md">English</a> · 中文
</p>

> 别再错过免费的 AI 额度重置。

AI Reset 持续追踪 Codex、Claude Code 等 AI 编程产品关于额度重置、临时提升用量、限额规则变更的公开消息。一旦有权威信源确认了值得关注的额度事件,订阅者就会收到一封提醒邮件。

AI Reset **不会**登录用户账号、读取私人用量数据,也不预测每个人自己的五小时或每周重置节点。它只针对官方账号、产品负责人、官方帮助中心公开发布的全局性事件采取行动,发送提醒前会按[信源可信度](docs/PRODUCT_PLAN.md)分级。

订阅只需要一个邮箱地址:一封带签名的确认链接会激活订阅,每封邮件里也都带有带签名的一键退订链接。完整的产品范围、信源策略和事件类型定义见 [docs/PRODUCT_PLAN.md](docs/PRODUCT_PLAN.md)。

## 本地数据库

AI Reset 用 SQLite 存储事件、信源、证据、订阅者和邮件投递记录。开发环境默认文件路径是 `./data/ai-reset.db`,可通过 `AI_RESET_DATABASE_PATH` 覆盖。数据库会在首次使用时自动创建并迁移。表结构和审计查询见 [docs/DATABASE.md](docs/DATABASE.md)。

### 本地开发

将 `.env.example` 复制为 `.env.local` 并配置:

- `AI_RESET_SITE_URL`:站点公开访问的源地址,末尾不带斜杠;
- `AI_RESET_PORT`:Docker 使用的宿主机端口,默认为 `30040`;
- `AI_RESET_TOKEN_SECRET`:一个至少 32 个字符的随机密钥;
- `AI_RESET_INGEST_SECRET`:`POST /api/ingest` 需要的 bearer token;
- `RESEND_API_KEY`:拥有邮件和联系人完整权限的 Resend API Key;
- `AI_RESET_FROM_EMAIL`:发件地址,域名需已在 Resend 完成验证;
- `RESEND_SEGMENT_ID`:可选,AI Reset 订阅者所属的 Resend Segment;
- `AI_RESET_DATABASE_PATH`:SQLite 文件路径,默认为 `./data/ai-reset.db`。

然后运行:

```bash
pnpm dev
```

未配置必需的环境变量时,页面表单仍会正常渲染,但提交会返回配置错误。

## 事件采集

采集跑在应用内部:`src/instrumentation.ts` 会在服务器启动时拉起一个调度器,每 `AI_RESET_INGEST_INTERVAL_MINUTES` 分钟跑一轮(默认 10 分钟,设为 `0` 关闭)。不需要外部 cron,也不需要秘钥。每轮结果都记入 `ingest_runs` 表。

两层是有意分开的:

- **发现层**向 [codex-resets.com](https://codex-resets.com/) 的 JSON 接口询问该看哪些推文。这是第三方站点的未公开接口,所以它说的话本身不作数——要预期它随时会消失,连续几轮空结果就该去查一下。
- **核验层**从 X 的嵌入 CDN 重新拉取每条推文,确认作者能对上已登记的信源、时间戳与发现层的差异在一分钟以内。只有通过的才会发布,其余以 `published_at` 为 NULL 落库等待人工复核。

Claude Code 的重置目前还没覆盖:`@ClaudeDevs` 没有对等的免费信源,那半边仍需人工录入。

新采集到的事件会在下一次缓存重新验证时进入时间线,大约一分钟以内。调度器自己没法让缓存失效,因为 `revalidateTag` 需要请求上下文。

事件发布与订阅者提醒入队会在同一个 SQLite 事务中完成。每轮采集后,通知 worker 会通过 Resend 发送待处理提醒,按“事件 + 订阅者”使用稳定的幂等键,并对临时失败最多重试三次。服务启动后还会恢复最近 24 小时内自动采集事件的漏发任务,但不会给事件发布后才订阅的人补发旧提醒。

想手动触发一轮(回填,或者改完管线后验证),配置 `AI_RESET_INGEST_SECRET` 后走接口,它会立即让时间线缓存失效:

```bash
make ingest
```

不配置这个变量时,该路由一律返回 `401`,只有调度器会采集。

注意盯 `ingest_runs` 表里的 `dropped_count`:非零意味着发现层给出了分类器看不懂的公告,漏掉的重置就长这个样子。

### Docker 部署

将 `.env.example` 复制为 `.env`,填入必要的密钥后运行:

```bash
AI_RESET_PORT=30040

docker build \
  --build-arg AI_RESET_SITE_URL=https://ai-reset.v2ai.org \
  -t ai-reset:latest .

mkdir -p data
docker run --rm --user root \
  -v "$(pwd)/data:/data" \
  ai-reset:latest chown -R 1001:1001 /data

docker run -d \
  --name ai-reset \
  --restart unless-stopped \
  --env-file .env \
  -e AI_RESET_DATABASE_PATH=/data/ai-reset.db \
  -p "${AI_RESET_PORT}:3000" \
  -v "$(pwd)/data:/data" \
  ai-reset:latest
```

应用只需要这一个容器,监听 `3000` 端口,映射到 `AI_RESET_PORT`。更新或替换容器时请保留挂载的 `./data` 目录——里面存放着 SQLite 数据库和 WAL 文件。

备份数据库时不要在应用运行期间直接复制文件(WAL 模式下复制出来的文件可能不一致),改用 SQLite 自带的在线备份:

```bash
sqlite3 ./data/ai-reset.db ".backup ./backups/ai-reset-$(date +%F).db"
```

### 自动部署

`Deploy` 这个 GitHub Actions 工作流会在每次推送到 `main` 时通过 SSH 部署到生产服务器,也可以手动触发运行。需要配置以下仓库 secrets:`EC2_HOST`、`EC2_PORT`、`EC2_USER`、`EC2_SSH_KEY`、`EC2_KNOWN_HOSTS`,以及 `DEPLOY_PATH`(服务器上代码检出目录的绝对路径)。

开启自动部署前,先在服务器上完成一次性准备:

```bash
git clone git@github.com:ai-graveyard/ai-reset.git /srv/ai-reset
cd /srv/ai-reset
cp .env.example .env
# 填入生产环境的实际值,然后执行首次部署。
make deploy-ci
```

服务器需要具备 GitHub 读取权限、Docker 和 GNU Make。每次部署会构建并替换唯一的 `ai-reset` 容器,保留 `./data` 中的 SQLite 数据库,并等待新容器进入健康状态——如果启动失败,会打印容器日志并回滚到旧容器。
