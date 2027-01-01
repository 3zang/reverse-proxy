# Reverse Proxy Worker

将 Docker Hub、Telegram Bot API、GitHub、Fish Audio 四个反向代理整合为一个 Cloudflare Worker。Worker 根据请求的 `Host`，把流量分发给对应服务。

域名映射不使用 JSON map，也不放在一个 Secret 中，而是每个服务对应一个明文运行时变量：

```text
DOCKER_HOSTS=docker.bilin.eu.org
TELEGRAM_HOSTS=tg.bilin.eu.org
GITHUB_HOSTS=git.bilin.eu.org
FISH_HOSTS=fish.bilin.eu.org,audio.oaife.com
```

变量可以在 Cloudflare Worker 的 **Settings → Variables and Secrets** 中以明文变量配置。项目在 `wrangler.toml` 中启用了 `keep_vars = true`，因此通过 Git 拉取仓库重新部署时不会删除这些运行时变量。

## 目录结构

```text
src/
  index.js                 # Worker 入口与请求分发
  routes.js                # 读取每个服务对应的明文域名变量
  services/
    registry.js            # 服务注册表：服务名、变量名、处理器
    docker.js              # Docker Registry / Docker Hub 代理
    docker-page.js         # Docker 首页（自动使用当前访问域名）
    github.js              # GitHub 文件 / Release 代理
    fish.js                # Fish Audio API 代理
    telegram.js            # Telegram Bot API 代理
test/index.test.js         # 本地测试
wrangler.toml              # Cloudflare Worker 配置
```

## 运行时变量

每个服务一个变量，变量值为域名。需要绑定多个域名时，用逗号或空白分隔：

```text
DOCKER_HOSTS=docker.bilin.eu.org,docker2.bilin.eu.org
TELEGRAM_HOSTS=tg.bilin.eu.org
GITHUB_HOSTS=git.bilin.eu.org
FISH_HOSTS=fish.bilin.eu.org,audio.oaife.com
```

当前四个服务对应的变量：

| 服务 | 明文变量 | 当前值 |
| --- | --- | --- |
| Docker | `DOCKER_HOSTS` | `docker.bilin.eu.org` |
| Telegram | `TELEGRAM_HOSTS` | `tg.bilin.eu.org` |
| GitHub | `GITHUB_HOSTS` | `git.bilin.eu.org` |
| Fish Audio | `FISH_HOSTS` | `fish.bilin.eu.org,audio.oaife.com` |

同一个域名不能同时分配给两个服务，否则 Worker 会返回配置错误。

### 修改域名

在 Cloudflare Worker 的 **Settings → Variables and Secrets** 中修改对应变量即可，不需要改代码，也不需要重新部署。

例如把 Docker 域名改成 `docker.example.com`：

```text
DOCKER_HOSTS=docker.example.com
```

然后在 Worker 的 **Settings → Domains & Routes** 中给 `reverse-proxy` 添加新的 Custom Domain。

### 新增服务

后续增加第五个服务时，每个服务仍然只增加一个变量，不引入 map：

1. 在 `src/services/` 中新增服务处理器；
2. 在 `src/services/registry.js` 中注册服务名、变量名和处理器，例如 `SEARCH_HOSTS`；
3. 在 Cloudflare Worker 的 **Settings → Variables and Secrets** 中新增明文变量 `SEARCH_HOSTS`；
4. 给 `reverse-proxy` 添加该服务对应的 Custom Domain。

## 可选上游配置

以下变量均可省略，默认值保持各服务原有行为。它们也都是明文运行时变量：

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
2. 在 Cloudflare Dashboard 打开 **Workers & Pages → reverse-proxy → Settings → Builds**；
3. 连接 GitHub，选择仓库 `3zang/reverse-proxy` 和分支 `main`；
4. 配置：
   - Build command：`npm install`
   - Deploy command：`npx wrangler deploy`
5. 确认 Worker 的 **Settings → Variables and Secrets** 中已有四个明文变量：

   ```text
   DOCKER_HOSTS=docker.bilin.eu.org
   TELEGRAM_HOSTS=tg.bilin.eu.org
   GITHUB_HOSTS=git.bilin.eu.org
   FISH_HOSTS=fish.bilin.eu.org,audio.oaife.com
   ```

6. 在 **Settings → Domains & Routes** 中给 `reverse-proxy` 添加五个 Custom Domain：

   ```text
   docker.bilin.eu.org
   tg.bilin.eu.org
   git.bilin.eu.org
   fish.bilin.eu.org
   audio.oaife.com
   ```

因为 `wrangler.toml` 中设置了 `keep_vars = true`，Cloudflare 从 Git 拉取仓库部署时会保留这些明文变量。

## 本地开发

```bash
npm install
copy .dev.vars.example .dev.vars
npm test
npm run dev
```

`.dev.vars.example` 中的本地变量示例：

```text
DOCKER_HOSTS=docker.localhost
TELEGRAM_HOSTS=tg.localhost
GITHUB_HOSTS=git.localhost
FISH_HOSTS=fish.localhost,audio.localhost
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

# Fish Audio 代理（路径和查询参数会原样转发到 api.fish.audio）
curl -I https://fish.bilin.eu.org/
curl -I https://audio.oaife.com/
```

## 安全提示

- 不要把 Cloudflare API Token、Telegram Bot Token 或 GitHub Token 写入仓库。
- 域名映射本身不是密钥，按本项目的约定使用明文运行时变量。
- 如需限制 GitHub 代理范围，可新增明文变量 `GITHUB_WHITELIST`，例如 `/your-user/`。
