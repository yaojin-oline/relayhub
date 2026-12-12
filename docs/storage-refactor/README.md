# RelayHub 存储重构交付

严格按 P0-1 → P0-2 → P0-3 → P0-4 → P1-1 → P1-2 → P2-1 顺序提交。
每阶段报告列出改动文件、逐文件新增/删除行数、构建/测试结果及兼容验证。

| 阶段 | 报告 | 主要结果 |
|---|---|---|
| P0-1 | [文件拆分](P0-1.md) | 71 个函数体逐字一致，测试随 SQLite 包移动 |
| P0-2 | [迁移](P0-2.md) | baseline 与原 schema 完全一致，老库跳过 baseline，失败原子回滚 |
| P0-3 | [context](P0-3.md) | Store/service/API 传递 context，默认 10 秒超时 |
| P0-4 | [事务](P0-4.md) | 登录快照、日志批次、通知投递原子写入，嵌套 savepoint |
| P1-1 | [接口](P1-1.md) | 平铺 Store、New(Store)、3 个内存 mock service 测试 |
| P1-2 | [凭据](P1-2.md) | secure 字节 API，旧 AES-GCM 密文及密钥格式兼容 |
| P2-1 | [维护](P2-1.md) | WAL checkpoint、可选空闲 VACUUM、索引审核 |

执行：

```sh
CGO_ENABLED=0 go build ./...
CGO_ENABLED=0 go test ./...
CGO_ENABLED=0 GOOS=windows GOARCH=amd64 go build ./...
CGO_ENABLED=0 python3 docs/storage-refactor/verify_legacy.py data/relayhub.db --key data/secret.key
CGO_ENABLED=0 go run ./tools/storeplan
```

老库验证脚本用 SQLite backup API 复制包含 WAL 的一致快照，只升级临时副本，
核对已有表结构、所有表行数和逐行哈希，不输出凭据明文。实库没有站点，settings
为 2 行；其余表为 0 行，因此真实站点密码登录无法据此验证。另有非空旧库、
固定旧密文解密和迁移后登录本地 mock 站点的集成测试。

[索引执行计划](P2-1-query-plans.md)覆盖 20 站点、10 万记录。6 个 usage 索引均有
查询用途，逐个内存试删后可见降级。本次保留全部既有索引，没有 DROP INDEX 迁移。

SQLite 打开时及每 6 小时执行 checkpoint(TRUNCATE)。忙时让出，后续重试。
`-db-vacuum` 默认 false；启用后仅在连续空闲 5 分钟且存在空闲页时 VACUUM。
`-db-query-timeout` 默认 10s；代码也可用 Options.QueryTimeout 覆盖。
Options.VacuumIdleAfter 可调整空闲阈值。维护 goroutine 随 Store.Close 退出。

Store 接口与结果结构不导入具体驱动。程序组合入口显式导入 SQLite 驱动；
PostgreSQL 独立分支实现同一接口、注册自身驱动，契约见
[postgres/README.md](../../internal/store/postgres/README.md)。
