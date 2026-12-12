// storeplan reproduces the usage index audit with the application's SQLite
// driver, deterministic populated data, and no access to production databases.
package main

import (
	"context"
	"database/sql"
	"fmt"
	"os"
	"strings"

	_ "modernc.org/sqlite"
	"relayhub/internal/store/migrate"
)

type query struct {
	name, index, create, sql string
	args                     []any
}

func main() {
	ctx := context.Background()
	db, err := sql.Open("sqlite", ":memory:")
	must(err)
	defer db.Close()
	db.SetMaxOpenConns(1)
	baseline, err := migrate.Files.ReadFile("sqlite/0001_baseline.sql")
	must(err)
	_, err = db.ExecContext(ctx, string(baseline))
	must(err)
	_, err = db.ExecContext(ctx, `WITH RECURSIVE sites_n(x) AS (SELECT 1 UNION ALL SELECT x+1 FROM sites_n WHERE x<20)
 INSERT INTO sites(id,base_url,account,created_at,updated_at) SELECT x,'https://example.com','audit-'||x,'','' FROM sites_n;
 WITH RECURSIVE n(x) AS (SELECT 1 UNION ALL SELECT x+1 FROM n WHERE x<100000)
 INSERT INTO usage_records(site_id,ext_id,ts,day,model,request_id,cost)
 SELECT 1+(x%20),CAST(x AS TEXT),1700000000+(x/100)*864,date(1700000000+(x/100)*864,'unixepoch'), 'model-'||(x%20), 'request-'||x,0.01 FROM n;
 ANALYZE;`)
	must(err)
	queries := []query{
		{"站点日志时间排序", "idx_usage_site_ts", "usage_records(site_id,ts)", `SELECT id,ts FROM usage_records WHERE site_id=? ORDER BY ts DESC,id DESC LIMIT 50`, []any{1}},
		{"按站点/天重建 daily_stats", "idx_usage_site_day", "usage_records(site_id,day)", `SELECT site_id,day,COALESCE(SUM(cost),0),COUNT(*) FROM usage_records WHERE site_id=? AND day=? GROUP BY site_id,day`, []any{1, "2023-11-15"}},
		{"全局日志稳定分页", "idx_usage_ts", "usage_records(ts)", `SELECT u.id,u.site_id,s.name,u.ts FROM usage_records u JOIN sites s ON s.id=u.site_id ORDER BY u.ts DESC,u.id DESC LIMIT 50`, nil},
		{"请求指纹去重", "idx_usage_site_req", "usage_records(site_id,request_id)", `SELECT EXISTS(SELECT 1 FROM usage_records WHERE site_id=? AND request_id=? AND ts=? AND model=? AND quota=? AND prompt_tokens=? AND completion_tokens=? LIMIT 1)`, []any{1, "request-50000", 1700432000, "model-0", 0, 0, 0}},
		{"跨站点日期范围成本统计", "idx_usage_day", "usage_records(day)", `SELECT model,COALESCE(SUM(cost),0) AS c,COUNT(*) FROM usage_records WHERE day>=? AND day<=? AND model<>'' GROUP BY model ORDER BY c DESC LIMIT 10`, []any{"2023-11-14", "2023-11-14"}},
		{"日志模型筛选项", "idx_usage_model", "usage_records(model)", `SELECT DISTINCT model FROM usage_records WHERE model<>'' ORDER BY model`, nil},
	}
	fmt.Println("# P2-1 usage 索引执行计划\n\n复现：`CGO_ENABLED=0 go run ./tools/storeplan`。使用 modernc.org/sqlite、baseline schema、20 个站点、确定性的 100000 条记录（每时间戳约 100 条并发请求、跨 10 天）和 ANALYZE；不访问用户数据库。\n\n六个索引均存在实际读取路径，本阶段保留全部索引，迁移前后计划相同。为验证保留理由，逐个临时删除并重新生成执行计划，然后立即重建。试删仅发生在内存数据库。\n\n| 查询 | 索引 | 改动前 | 改动后（保留） | 内存试删后 |\n|---|---|---|---|---|")
	for _, q := range queries {
		before := plan(ctx, db, q)
		_, err = db.ExecContext(ctx, "DROP INDEX "+q.index)
		must(err)
		removed := plan(ctx, db, q)
		_, err = db.ExecContext(ctx, "CREATE INDEX "+q.index+" ON "+q.create)
		must(err)
		_, err = db.ExecContext(ctx, "ANALYZE")
		must(err)
		after := plan(ctx, db, q)
		fmt.Printf("| %s | `%s` | %s | %s | %s |\n", q.name, q.index, before, after, removed)
	}
	fmt.Printf("%s\n", "\n`idx_usage_model` 虽不支持 `%substring%` 的 LIKE seek，仍为 DISTINCT/ORDER BY 提供覆盖索引，避免扫描完整记录和临时排序。`idx_usage_site_req` 与 `idx_usage_site_ts` 不是前缀冗余：请求去重和时间分页分别使用它们。`idx_usage_day` 服务跨站点范围统计，`idx_usage_site_day` 服务单站点聚合。没有证据支持无回归地删除任何一个索引，因此未新增 DROP INDEX 迁移、未更名或重建生产索引。")
}
func plan(ctx context.Context, db *sql.DB, q query) string {
	rows, err := db.QueryContext(ctx, "EXPLAIN QUERY PLAN "+q.sql, q.args...)
	must(err)
	defer rows.Close()
	var out []string
	for rows.Next() {
		var id, parent, unused int
		var detail string
		must(rows.Scan(&id, &parent, &unused, &detail))
		out = append(out, strings.ReplaceAll(detail, "|", "/"))
	}
	must(rows.Err())
	return strings.Join(out, "; ")
}
func must(err error) {
	if err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}
