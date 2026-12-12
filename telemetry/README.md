# 遥测接收端 / Telemetry backend

接收端（Cloudflare Worker + D1）放在独立仓库，方便单独审计：

**https://github.com/yaojin-oline/relayhub-telemetry**

分开的理由只有一个：**审计方便**。想知道 RelayHub 到底上报了什么，不用把整个 Go/安卓工程 clone 下来，只需要看那个仓库的三个文件：

- `src/index.ts` —— `POST /v1/beat` / `GET /v1/config` / `GET /v1/stats` 的全部实现
- `schema.sql` —— D1 里到底建了哪些表、存了哪些列
- `README.md` —— 每个字段的来源、地理精度说明、部署步骤

客户端（心跳、退避、远程规则合并）在本仓库的 `internal/telemetry/`。
允许上报的字段清单与说明见根目录 `README.md` 的「遥测与隐私」一节。
