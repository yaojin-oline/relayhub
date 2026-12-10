# P2-1 usage 索引执行计划

复现：`CGO_ENABLED=0 go run ./tools/storeplan`。使用 modernc.org/sqlite、baseline schema、20 个站点、确定性的 100000 条记录（每时间戳约 100 条并发请求、跨 10 天）和 ANALYZE；不访问用户数据库。

六个索引均存在实际读取路径，本阶段保留全部索引，迁移前后计划相同。为验证保留理由，逐个临时删除并重新生成执行计划，然后立即重建。试删仅发生在内存数据库。

| 查询 | 索引 | 改动前 | 改动后（保留） | 内存试删后 |
|---|---|---|---|---|
| 站点日志时间排序 | `idx_usage_site_ts` | SEARCH usage_records USING COVERING INDEX idx_usage_site_ts (site_id=?) | SEARCH usage_records USING COVERING INDEX idx_usage_site_ts (site_id=?) | SEARCH usage_records USING INDEX idx_usage_site_req (site_id=?); USE TEMP B-TREE FOR ORDER BY |
| 按站点/天重建 daily_stats | `idx_usage_site_day` | SEARCH usage_records USING INDEX idx_usage_site_day (site_id=? AND day=?) | SEARCH usage_records USING INDEX idx_usage_site_day (site_id=? AND day=?) | SEARCH usage_records USING INDEX idx_usage_site_ts (site_id=?) |
| 全局日志稳定分页 | `idx_usage_ts` | SCAN u USING INDEX idx_usage_ts; SEARCH s USING INTEGER PRIMARY KEY (rowid=?) | SCAN u USING INDEX idx_usage_ts; SEARCH s USING INTEGER PRIMARY KEY (rowid=?) | SCAN s; SEARCH u USING COVERING INDEX idx_usage_site_ts (site_id=?); USE TEMP B-TREE FOR ORDER BY |
| 请求指纹去重 | `idx_usage_site_req` | SCAN CONSTANT ROW; SCALAR SUBQUERY 1; SEARCH usage_records USING INDEX idx_usage_site_req (site_id=? AND request_id=?) | SCAN CONSTANT ROW; SCALAR SUBQUERY 1; SEARCH usage_records USING INDEX idx_usage_site_req (site_id=? AND request_id=?) | SCAN CONSTANT ROW; SCALAR SUBQUERY 1; SEARCH usage_records USING INDEX idx_usage_site_ts (site_id=? AND ts=?) |
| 跨站点日期范围成本统计 | `idx_usage_day` | SEARCH usage_records USING INDEX idx_usage_day (day>? AND day<?); USE TEMP B-TREE FOR GROUP BY; USE TEMP B-TREE FOR ORDER BY | SEARCH usage_records USING INDEX idx_usage_day (day>? AND day<?); USE TEMP B-TREE FOR GROUP BY; USE TEMP B-TREE FOR ORDER BY | SEARCH usage_records USING INDEX idx_usage_site_day (ANY(site_id) AND day>? AND day<?); USE TEMP B-TREE FOR GROUP BY; USE TEMP B-TREE FOR ORDER BY |
| 日志模型筛选项 | `idx_usage_model` | SCAN usage_records USING COVERING INDEX idx_usage_model | SCAN usage_records USING COVERING INDEX idx_usage_model | SCAN usage_records; USE TEMP B-TREE FOR DISTINCT |

`idx_usage_model` 虽不支持 `%substring%` 的 LIKE seek，仍为 DISTINCT/ORDER BY 提供覆盖索引，避免扫描完整记录和临时排序。`idx_usage_site_req` 与 `idx_usage_site_ts` 不是前缀冗余：请求去重和时间分页分别使用它们。`idx_usage_day` 服务跨站点范围统计，`idx_usage_site_day` 服务单站点聚合。没有证据支持无回归地删除任何一个索引，因此未新增 DROP INDEX 迁移、未更名或重建生产索引。
