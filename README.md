# 联枢 · RelayHub（中转站管家）

> English version: [README.en.md](README.en.md)

批量管理多个 AI API 中转站（new-api / one-api / sub2api）的本地工具。Go 单二进制 + 内嵌 Web UI，Windows 下使用原生 WebView2 窗口，Linux / macOS 以 Web 服务方式运行。

> 仅用于管理你本人拥有的中转站账号。请遵守各站点服务条款，不要用于批量注册、撞库或任何未授权操作。

---

## 功能

| 模块 | 说明 |
| --- | --- |
| 批量登录 | 地址 + 账号 + 密码登录，自动识别 new-api / sub2api，读取站点名称、Logo / favicon、账号信息；支持单行 / CSV / JSON 批量导入 |
| 余额与用量 | 每 5 分钟同步余额、今日已用、近 7 天、历史使用；按站点汇率统一换算为 ￥ |
| 调用记录 | 增量拉取消费日志，本地落库，可按站点 / 模型 / 日期检索 |
| 签到 | 登录时识别站点是否开启签到、今日是否已签到；支持手动一键签到，可开启自动签到 |
| 模型与价格 | 登录时抓取一次，之后每天 1:00 自动刷新；跨站点模型比价 |
| 模型广场 | 直接复用 New API 模型广场前端组件（独立 React 页面），按模型聚合站点报价，支持筛选、排序、卡片 / 表格视图与站点报价抽屉 |
| 仪表盘 | 今日消耗、账户总余额、近 7 天趋势、模型 TOP10、站点 TOP5、签到概览 |
| 用量画像 | 首个 7 天为基准，工作日 / 周末分开建模；偏差 < 150% 的样本计入并更新画像，异常日剔除 |
| 批量改密 | 生成 20 位强密码并写回站点；支持预览 / 多选；**默认关闭，只能手动触发，调度器永不自动改密** |
| Cloudflare | 自动检测本机 Chrome/Edge，用 Rod + stealth 完成 Cloudflare / Turnstile 并复用 cookie；tls-client 模拟指纹；FlareSolverr 可选加速；Cookie / Access Token 手动后备 |
| 域名规则 | 按域名后缀覆盖接口路径、HTTP 方法、额度单位、价格模式、请求头等，默认全部 `disabled` |

---

## 技术栈

- **Go 1.26+**，`CGO_ENABLED=0` 可编译（预编译二进制无需安装 Go）
- **net/http** + Go 1.22 路由模式，REST API
- **modernc.org/sqlite**：纯 Go SQLite，无需 CGO
- **bogdanfinn/tls-client**：uTLS 浏览器指纹模拟
- **go-rod/rod + stealth**：自动检测本机 Chrome / Edge，完成 Cloudflare / Turnstile 并取回 token 与 cookie
- **jchv/go-webview2**：Windows 原生 WebView2 窗口（纯 Go，无 CGO）
- 前端：控制台使用原生 HTML / CSS / JS + 本地 ECharts；**模型广场**为复制自 New API 的 React / Tailwind 子应用，构建产物内嵌进二进制
- 数据：SQLite（WAL）+ AES-256-GCM 加密凭据

### 模型广场前端

`web/plaza/` 是 New API `features/pricing` 模型广场页的本地副本，接口层已迁移到 RelayHub：

- 页面：`/plaza/`（控制台「模型广场」导航直接进入）
- 数据接口：`GET /api/plaza/pricing`，返回 New API `PricingData` 同构数据
- 构建：`cd web/plaza && npm install && npm run build`，产物输出到 `web/plaza-dist/` 并由 `go:embed` 内嵌

`build.ps1` / `build.sh` 会自动执行上述构建。运行时仍是单个 Go 二进制，终端用户无需 Node。

---

## 快速开始

### Windows（原生窗口）

```powershell
.\build.ps1
.\dist\RelayHub.exe
```

默认打开 WebView2 原生窗口，同时在本机 `127.0.0.1:8787` 启动 HTTP 服务。WebView2 Runtime 在 Win10/11 通常已内置；若不可用会自动回退到默认浏览器。

开发模式：

```powershell
go run ./cmd/relayhub --web --open
```

### Linux（Web 服务）

```bash
./build.sh
./dist/relayhub --web --addr 127.0.0.1:8787
```

浏览器访问 `http://127.0.0.1:8787`。服务默认只监听回环地址，远程访问请用 SSH 隧道或带认证的反向代理。

### macOS

当前以 Web 服务方式运行，已验证 `GOOS=darwin` 纯 Go 交叉编译：

```bash
CGO_ENABLED=0 GOOS=darwin GOARCH=arm64 go build -o dist/relayhub ./cmd/relayhub
```

原生窗口后续接入。

### 启动参数

```text
--web            只启动 Web 服务，不打开原生窗口
--addr           监听地址，默认 127.0.0.1:8787
--data-dir       数据目录，默认 ./data
--open           启动后打开默认浏览器
```

### 预编译产物

`dist/` 中已包含：

```text
RelayHub.exe             Windows 原生窗口（WebView2）
relayhub-server.exe      Windows 控制台 / Web 服务
relayhub-linux-amd64     Linux x86_64 Web 服务
relayhub-linux-arm64     Linux ARM64 Web 服务
relayhub-darwin-arm64    macOS Apple Silicon Web 服务
```

Linux / macOS 产物以 `--web` 方式运行；Windows 的 `RelayHub.exe` 直接双击即可打开原生窗口。跨平台拷贝后如无执行权限，请先 `chmod +x`。

---

## 第一次使用

1. 点击「添加中转站」，填写：
   - 站点地址（如 `https://relay.example.com`）
   - 账号 / 邮箱
   - 密码
   - 货币汇率（可选，默认 `1`，表示站点金额 1:1 换算为 ￥）
   - 备注（可选）
2. 保存后立即执行一次完整流程：登录 → 读取站点名称 / 头像 → 读取余额与用量 → 签到状态 → 模型与价格 → 回填 30 天调用记录。
3. 如果站点有 Cloudflare / Turnstile / 2FA：
   - Cloudflare / Turnstile 会自动使用本机 Chrome / Edge 完成，无需选择或配置验证码服务；
   - 本机没有浏览器时，才需要在「设置 → 网络与 Cloudflare → 高级后备」配置 FlareSolverr / 2Captcha / CapSolver；
   - 2FA 或腾讯 / 阿里云验证码，请在添加站点的「高级」中导入浏览器 Cookie / Access Token。

---

## 数据与目录

```text
data/
  relayhub.db          SQLite 主库
  secret.key           AES-256-GCM 主密钥（请备份，丢失后无法解密已保存密码）
  domain_rules.json    域名规则
  relayhub.log         运行日志
  webview2/            Windows WebView2 缓存
```

- 密码、Cookie、Access Token、验证码 API Key 均以 AES-256-GCM 加密后入库；旧版明文 Access Token 会在启动时自动并入加密会话并清除。
- 站点列表 API 不返回密码 / 会话。
- 「导出数据 JSON」不包含密码与会话。
- 建议定期备份整个 `data/` 目录。

---

## 调度

| 任务 | 默认频率 | 说明 |
| --- | --- | --- |
| 全量同步 | 每 5 分钟 | 余额、用量、签到状态、增量日志；可在设置中调整 |
| 模型价格 | 每天 1:00 | 若启动时已过 1:00 且当天未执行，会补跑一次 |
| 数据清理 | 启动时 | 清理 90 天前的快照与同步记录 |
| 改密 | 不自动 | 仅手动选择站点并二次确认 |

单个站点同步失败不会影响其他站点；失败原因写入站点状态和「同步记录」。

---

## 用量画像规则

1. 以有数据的前 7 个自然日中**有日志覆盖的日期**为初始基准；完全缺失日志的日期不计为 0 用量，也不参与画像更新。
2. 分别计算工作日、周末的日均消耗。
3. 之后的每一天与同类型历史画像比较：
   - 偏差 `< 150%`（可通过 `profile_threshold` 调整）→ 计入画像；
   - 偏差过大 → 标记为异常日并剔除，不参与画像更新。
4. 计入的样本使用指数加权平均更新，样本越多越稳定。
5. 画像在每次读取时按同一规则重算，不会因为重复打开页面而重复累计。

仪表盘和「用量画像」页会展示基准、当前画像、近 7 天偏差、计入 / 剔除天数及每日明细。

---

## 模型标签与比价

默认正则：

```regex
^\s*\[([^\]]+)\]\s*(.+?)\s*$
```

- 第 1 个捕获组 = 标签，第 2 个捕获组 = 模型名。
- `[Claude]claude-sonnet-4` → 标签 `Claude`，模型 `claude-sonnet-4`。
- 跨站点按「模型名」聚合；标签不同的同名模型会在标签列展示。
- 价格单位：`￥ / 1M tokens`；按次计费模型显示 `￥ / 次`。
- new-api 的 `model_ratio`、`completion_ratio`、`group_ratio`、`quota_per_unit` 会参与计算。
- 站点「货币汇率」用于把站点金额换算为 ￥。

---

## 域名规则（预留，默认关闭）

用于适配大量二改 fork。编辑 `data/domain_rules.json` 或在「设置 → 域名规则」中修改。键为域名，支持后缀匹配，最长匹配优先；`enabled` 为 `true` 才生效。

```json
{
  "relay.example.com": {
    "enabled": false,
    "adapter": "newapi",
    "login_path": "/api/user/login",
    "login_method": "POST",
    "self_path": "/api/user/self",
    "pricing_path": "/api/pricing",
    "logs_path": "/api/log/self",
    "stat_path": "/api/log/self/stat",
    "checkin_path": "/api/user/checkin",
    "checkin_do_path": "/api/user/checkin",
    "checkin_method": "POST",
    "password_path": "/api/user/self",
    "password_method": "PUT",
    "quota_per_unit": 500000,
    "price_mode": "ratio",
    "price_multiplier": 1,
    "headers": {},
    "login_extra": {},
    "note": "二改站点示例"
  }
}
```

- `price_mode`：`ratio`（new-api 默认，按 quota 换算）或 `direct`（把返回数字直接视为 ￥ / 1M）。
- `price_multiplier`：对最终价格再乘系数。
- `headers`：附加到该站点所有请求。
- `login_extra`：合并进登录请求体。
- 未启用的规则完全不会影响自动识别。

---

## Cloudflare 说明

- 默认使用 `tls-client` 的 Chrome uTLS 指纹，并**自动检测本机 Chrome / Edge**。遇到 Cloudflare / Turnstile 时，程序会用 Rod + stealth 在后台打开页面、完成挑战、取回 token 与 `cf_clearance`，再继续登录。
- 不需要用户选择验证码服务，也不需要 API Key。
- FlareSolverr 仍是可选加速/备用，不是必填项：

```bash
docker run -d --name flaresolverr -p 8191:8191 \
  ghcr.io/flaresolverr/flaresolverr:latest
```

- 本机没有 Chrome / Edge 时，可在「设置 → 网络与 Cloudflare → 高级后备」配置 FlareSolverr / 2Captcha / CapSolver；或者导入浏览器 Cookie。
- 站点 2FA、腾讯 / 阿里云验证码无法自动完成，需导入 Cookie 或手动处理。
- 当前 new-api 的改密 step-up 会通过 `GET /api/verify/methods` + `POST /api/verify` 自动获取 `X-Security-Proof`；仅支持密码验证方式，启用 2FA / Passkey 的账号仍需手动改密。
- 站点若关闭了日志接口，调用记录无法获取；余额、历史总额仍会通过用户信息接口同步，仪表盘站点 TOP5 会回退到站点快照。

---

## 适配器

### new-api / one-api 系

- 登录：`POST /api/user/login`（支持明文 / RSA-OAEP legacy / v2 信封）
- 用户信息：`GET /api/user/self`
- 签到：`GET/POST /api/user/checkin`
- 价格：`GET /api/pricing`
- 日志：`GET /api/log/self`、`GET /api/log/self/stat`
- 改密：`GET /api/verify/methods` + `POST /api/verify` 获取 step-up proof，再 `PUT /api/user/self`（兼容旧 fork 的 `password` + `original_password`）

### sub2api

- 登录：`POST /api/v1/auth/login`（JWT；支持 Turnstile 自动解题）
- 模型广场：`GET /api/v1/model-plaza`，per-token 价格会换算为 ￥ / 1M tokens 并按分组倍率折算
- 用户信息：`GET /api/v1/user/profile`
- 用量：`/api/v1/usage/dashboard/*`
- 日志：`GET /api/v1/usage`
- 模型：`GET /api/v1/model-plaza`
- 改密：`PUT /api/v1/user/password`

自动识别优先探测 `/api/status`，失败后探测 `/api/v1/model-plaza`；也可在添加站点时手动指定类型。

---

## REST API

```text
GET    /api/health
GET    /api/meta
GET    /api/sites
POST   /api/sites
POST   /api/sites/bulk
GET    /api/sites/{id}
PUT    /api/sites/{id}
DELETE /api/sites/{id}
POST   /api/sites/{id}/login
POST   /api/sites/{id}/sync
POST   /api/sites/{id}/checkin
POST   /api/sites/{id}/models
POST   /api/sites/sync-all
POST   /api/sites/checkin-all
POST   /api/sites/password-change

GET    /api/dashboard?days=14&top=10
GET    /api/models?q=&tag=&site_id=&sort=&priced=1
GET    /api/plaza/pricing
GET    /api/logs?site_id=&model=&from=&to=&page=&size=
GET    /api/logs/models
GET    /api/analysis

GET    /api/settings
PUT    /api/settings
GET    /api/rules
PUT    /api/rules
GET    /api/sync-runs
GET    /api/export
```

---

## 测试

```bash
go test ./...
```

本地 mock 站点（开发用）：

```bash
go run ./tools/mocknewapi
```

然后添加：

```text
地址：http://127.0.0.1:18080
账号：demo@example.com
密码：oldpass123
```

mock 实现了 new-api 的登录、用户信息、签到、价格、日志、改密接口，可用于验证完整链路。

sub2api mock：

```bash
go run ./tools/mocksub2api
```

```text
地址：http://127.0.0.1:18081
账号：sub@example.com
密码：subpass123
```

---

## 安全提醒

- 默认只监听 `127.0.0.1`，且没有内置登录认证。**不要直接把端口暴露到公网。**
- 远程访问建议：SSH 隧道，或 Nginx / Caddy 反向代理 + Basic Auth / OIDC。
- `secret.key` 与 `relayhub.db` 同等敏感，请妥善备份与保护。
- 批量改密不可撤销；执行前建议先备份 `data/`，并先用「仅预览」确认。
- 导入 Cookie / Access Token 等同于把该账号的会话交给本工具，请仅在可信机器上使用。

---

## 目录结构

```text
cmd/relayhub/          入口、Windows 原生窗口
internal/model/        数据模型与设置
internal/store/        SQLite 存储
internal/secure/       加密、RSA 登录信封、强密码
internal/netx/         uTLS 客户端、Cloudflare、Cookie / 品牌信息
internal/browserauto/  本机 Chrome/Edge 自动完成 Cloudflare / Turnstile
internal/captcha/      无浏览器时的第三方验证码后备（2Captcha / CapSolver）
internal/adapters/     new-api / sub2api / 域名规则
internal/service/      登录、同步、调度、画像、改密
internal/api/          REST API 与静态资源
web/static/            内嵌 Web UI
web/plaza/             New API 同款模型广场（React 源码）
web/plaza-dist/        模型广场构建产物（go:embed）
tools/mocknewapi/      开发用 mock 站点
```

---

## 已知限制

- 本机没有 Chrome / Edge，且未配置 FlareSolverr / 第三方验证码后备时，Turnstile 无法自动完成，需要导入 Cookie / Access Token。
- 极少数站点的 Turnstile 会要求人工交互或升级风控，自动浏览器仍可能失败；此时可导入 Cookie 或站点后台手动处理。
- 站点启用 2FA / 腾讯验证码 / 阿里云验证码时，仍需手动登录后导入 Cookie。
- 批量改密遇到 2FA / Passkey 账号会明确失败，不会尝试绕过。
- 部分二改 fork 的改密接口要求 step-up 验证，自动改密会失败并提示手动处理。
- sub2api 的日志字段与 new-api 不同，已按公开字段尽力解析；特殊 fork 可通过域名规则适配。
- 日志接口关闭或日志保留期很短的站点，历史调用记录可能不完整。
- macOS 原生窗口暂未接入，Web 服务可用。

---

## 开源协议

本项目以 **MIT License** 发布，全文见 [`LICENSE`](LICENSE)。

简单说：

- ✅ 可以商用、可以修改、可以再发布、可以私有化部署，不需要公开你的修改。
- ✅ 唯一义务是：再分发时保留版权声明与许可声明。
- ❌ 不提供任何担保，作者不对使用后果负责。

> 本项目仅用于管理**你本人拥有**的中转站账号。使用者需自行遵守各站点的服务条款与当地法律法规；用于批量注册、撞库、盗号、绕过风控等行为与本项目无关，也不被许可。

### 关于第三方代码

| 范围 | 许可 | 说明 |
| --- | --- | --- |
| `web/plaza/`（模型广场 React 子应用） | MIT（New API） | 复制自 New API `features/pricing`，**原始版权归 New API 作者**，再分发时必须保留其版权与许可声明 |
| `tools/cfsolve/challenge`（Cloudflare 求解器二进制） | 随原作者 | 仓库内不含其源码与许可文件，条款归原作者；介意可分发包中移除，仅影响 Turnstile 后备路径 |
| Go / 前端依赖 | 各自许可 | 完整清单与署名见 [`THIRD-PARTY.md`](THIRD-PARTY.md) |

---

## 鸣谢与引用

这个项目站在一整片开源生态上，特此致谢。

### 直接来源与接口参考

- **New API**（[`github.com/Calcium-Ion/new-api`](https://github.com/Calcium-Ion/new-api)，MIT）
  模型广场前端（`web/plaza/`）直接复制自其 `features/pricing` 页面；本站适配器的接口形态、字段语义大量参照它。
- **one-api**（[`github.com/songquanpeng/one-api`](https://github.com/songquanpeng/one-api)，MIT）
  中转站 API 形态的起点，整个生态的接口约定几乎都由它而来。
- **sub2api**
  提供了另一套日志与额度字段语义，是本项目适配层能做成“双方言”的原因。

### 关键基础设施

- **bogdanfinn/tls-client · utls · fhttp**（BSD-3-Clause）—— 让 Go 也能像真实浏览器一样谈 TLS，是绕开指纹级风控的前提。
- **go-rod/rod · go-rod/stealth**（MIT）—— 驱动你本机的 Chrome / Edge 完成 Cloudflare / Turnstile，不必打包 Chromium。
- **modernc.org/sqlite**（BSD-3-Clause）—— 纯 Go SQLite，`CGO_ENABLED=0` 单二进制的成立前提。
- **jchv/go-webview2**（MIT）—— Windows 下不用 Electron 也能有原生窗口。
- **golang.org/x/crypto · net · sync · text**（BSD-3-Clause）—— 标准库的延伸。

### 前端

- **React · Vite · TypeScript · Tailwind CSS** —— 模型广场的运行与构建基础。
- **ECharts**（Apache-2.0）—— 控制台图表。
- **@tanstack/react-query · zustand · i18next · @base-ui/react · lucide-react · @lobehub/icons** —— 数据、状态、国际化与图标。

### 特别鸣谢

- **Cloudflare 挑战求解器与 profile 作者** —— `tools/cfsolve/` 中的求解器二进制与 `profiles/safari-26-ios` 解算样本，来自这个方向上长期公开的积累；没有它们，“无浏览器环境下的 Turnstile 后备路径”无法实现。
- **所有提交 issue、复现 bug、写适配规则的人** —— 每一个怪异 fork 的兼容，都是一次具体的问题推动出来的。

### 引用方式

如果这个项目对你的工作有帮助，可以这样引用：

```bibtex
@misc{lianshu_relayhub,
  title        = {LianShu (RelayHub): A Local Control Center for AI API Relay Sites},
  author       = {{LianShu contributors}},
  year         = {2026},
  howpublished = {\url{https://github.com/<your-org>/relayhub}},
  note         = {MIT License}
}
```

> 本项目与上述任何上游项目**没有官方关联**，也未获得其背书。上表中项目名称与商标归各自所有者。
## 遥测与隐私

RelayHub 默认启用匿名遥测，用于了解版本、平台和适配器兼容性。遥测请求只发送下表字段；客户端永不发送站点域名、账号、密码、token、cookie、金额、模型名称、IP 明文、机器名、用户名、文件路径或错误堆栈。安装 ID 是随机 UUIDv4，仅保存在本地 `data/install_id`（权限 0644），可在设置页重置。首次启动日志会提示开关位置。

| 字段 | 类型 | 用途 | 可关闭 |
| --- | --- | --- | --- |
| `install_id` | UUIDv4 字符串 | 匿名区分安装实例 | 是 |
| `first_seen` | UTC 时间字符串 | 计算安装留存 | 是 |
| `version` | 字符串 | 版本分布与兼容性 | 是 |
| `os` | `linux\|windows\|darwin` | 平台兼容性 | 是 |
| `arch` | `amd64\|arm64` | 架构兼容性 | 是 |
| `site_total` | 非负整数 | 统计站点规模 | 是 |
| `site_ok` | 非负整数 | 统计成功站点数量 | 是 |
| `site_err` | 非负整数 | 统计异常站点数量 | 是 |
| `adapters` | 对象（`new-api`、`one-api`、`sub2api`、`unknown` 为整数） | 适配器兼容性 | 是 |
| `features` | 对象（`notification`、`auto_checkin`、`proxy`、`cfsolve` 为布尔值） | 功能使用比例 | 是 |
| `db_bucket` | `<1k\|1k-10k\|10k-100k\|>100k` | 仅统计数据库规模区间 | 是 |
| `sync_ok_bucket` | `<50\|50-90\|90-100` | 仅统计同步成功比例区间 | 是 |
| `first_sync_bucket` | `<1m\|1m-5m\|5m-1h\|>1h\|never` | 仅统计首次同步耗时区间 | 是 |
| `uptime_days_bucket` | `<1\|1-7\|8-30\|>30` | 仅统计运行天数区间 | 是 |

除上表字段外，接收端会从 Cloudflare 边缘的请求本身推断地理位置（国家、省/一级行政区、城市、ASN 与运营商），仅用于观察用户分布。客户端不发送任何位置信息，也无法指定或覆盖这些值。城市级精度约 70–85%，使用 VPN、代理或企业出口时会落在出口节点所在城市，因此地域数据只作分布参考。接收端不保存 IP 明文，IP 只在限流计数时瞬时使用。接收端代码公开在 [relayhub-telemetry](https://github.com/yaojin-oline/relayhub-telemetry) 仓库，可单独审计。

在「设置 → 网络与验证 → 匿名遥测」关闭开关即可立即停止 `/v1/beat` 心跳；关闭后仍会拉取不含用户数据的 `/v1/config`，用于远程版本和域名规则配置。安装 ID 可在同一卡片复制或重置。遥测请求有 5 秒超时，失败不会影响主流程。
