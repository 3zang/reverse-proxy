# Reverse Proxy Worker

将 Docker Hub、Telegram Bot API、GitHub 三个反向代理整合为一个 Cloudflare Worker。Worker 根据请求的 `Host`，把流量分发给对应服务；域名映射完全来自 Cloudflare 运行时变量或 Secret，不在代码中写死。

## 目录结构

```text
src/
  index.js                 # Worker 入口与 Host 路由
  routes.js                # 运行时路由配置解析
  services/
    docker.js              # Docker Registry / Docker Hub 代理
    docker-page.js         # Docker 首页（自动使用当前访问域名）
    github.js              # GitHub 文件 / Release 代理
    telegram.js            # Telegram Bot API 代理
test/index.test.js         # 本地测试
wrangler.toml              # Cloudflare Worker 配置
```

## 运行时路由配置

推荐使用 Secret `ROUTE_MAP`，值为 JSON 对象，键是域名，值是服务名：

```json
{
  "docker.bilin.eu.org": "docker",
  "tg.bilin.eu.org": "telegram",
  "git.bilin.eu.org": "github"
}
```

服务名只能是：

- `docker`
- `telegram`
- `github`

也可以使用三个普通变量或 Secret，值为逗号分隔的域名列表：

```text
DOCKER_HOSTS=docker.bilin.eu.org
TELEGRAM_HOSTS=tg.bilin.eu.org
GITHUB_HOSTS=git.bilin.eu.org
```

`ROUTE_MAP` 中的映射会覆盖同一域名的 `*_HOSTS` 映射。修改 `ROUTE_MAP` 后不需要改代码；如果使用 Secret，重新设置 Secret 即可让新映射生效。

### 可选上游配置

以下变量均可省略，默认值保持原三个 Worker 的行为：

```text
DOCKER_UPSTREAM=https://registry-1.docker.io
TELEGRAM_UPSTREAM=https://api.telegram.org
TELEGRAM_WHITELIST=/bot,/file
GITHUB_ASSET_URL=https://hunshcn.github.io/gh-proxy/
GITHUB_PREFIX=/
GITHUB_JSDELIVR=0
GITHUB_WHITELIST=
```

## 通过 Git 仓库部署到 Cloudflare

1. 将本仓库推送到 GitHub。
2. 打开 Cloudflare Dashboard → **Workers & Pages** → **Create** → **Import a repository**，选择本仓库。
3. 配置：
   - Worker 名称：`reverse-proxy`
   - Build command：`npm install`（如果构建环境已自动安装依赖，可留空）
   - Deploy command：`npx wrangler deploy`
4. 在 Worker 的 **Settings → Variables and Secrets** 中添加 Secret：

   ```text
   ROUTE_MAP={"docker.bilin.eu.org":"docker","tg.bilin.eu.org":"telegram","git.bilin.eu.org":"github"}
   ```

5. 在 **Settings → Domains & Routes** 中给同一个 Worker 添加三个 Custom Domain：

   ```text
   docker.bilin.eu.org
   tg.bilin.eu.org
   git.bilin.eu.org
   ```

   如果这些域名还挂在旧的三个 Worker 上，需要先从旧 Worker 移除，再添加到 `reverse-proxy`。域名映射不写在 `wrangler.toml` 中，因此以后更换域名只需：

   - 在 Cloudflare 中给 `reverse-proxy` 添加新的 Custom Domain；
   - 更新 `ROUTE_MAP` Secret（或 `*_HOSTS` 变量）。

## 本地开发

```bash
npm install
copy .dev.vars.example .dev.vars
npm test
npm run dev
```

也可以直接通过 Wrangler 设置 Secret：

```bash
npx wrangler secret put ROUTE_MAP
```

## 验证方式

```bash
# Docker 首页
curl -I https://docker.bilin.eu.org/

# Docker Registry 挑战（应返回 401 并带有当前域名的 /v2/auth）
curl -I https://docker.bilin.eu.org/v2/

# 拉取官方 hello-world（使用镜像域名）
docker pull docker.bilin.eu.org/_/hello-world

# Telegram：把 <BOT_TOKEN> 换成实际 Bot Token
curl https://tg.bilin.eu.org/bot<BOT_TOKEN>/getMe

# GitHub Release / Archive 代理
curl -I https://git.bilin.eu.org/https://github.com/user/repo/archive/refs/heads/main.zip
```

## 安全提示

- 不要把 Cloudflare API Token、Telegram Bot Token 或 GitHub Token 写入仓库。
- 生产环境建议把 `ROUTE_MAP` 存为 Cloudflare Secret。
- 如需限制 GitHub 代理范围，可设置 `GITHUB_WHITELIST`，例如 `GITHUB_WHITELIST=/your-user/`。