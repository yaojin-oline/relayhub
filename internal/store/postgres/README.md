# PostgreSQL storage

The `postgres` driver implements the complete `store.Store` contract with
`database/sql` and pgx stdlib. The application imports both drivers; omitting
`-db-driver` continues to select SQLite.

```sh
go run ./cmd/relayhub -web -db-driver postgres \
  -db-dsn 'postgres://relayhub:password@localhost:5432/relayhub?sslmode=disable'
```

Create the database before starting the application. `Open` executes the embedded
`internal/store/schema/postgres.sql` atomically and idempotently. The configured
search path determines the schema. The initial administrator password is written
to `initial_password.txt` in `-data-dir`, as with SQLite. All instances sharing a
store must also share the credential encryption key from that data directory.

ISO8601 timestamps and encrypted v1 credentials retain their TEXT representation;
Unix-second fields remain BIGINT. Inserts that return an identifier use
`RETURNING id`. Transactions use savepoints for nested operations. Usage batches use pgx
`CopyFrom` on the transaction's pinned connection, then merge a temporary table
with external-ID and request-fingerprint deduplication. The connection pool
allows 16 open connections, keeps 4 idle, and retires connections after 30 minutes. A transaction
advisory lock scoped to the database and schema serializes transactional batches,
including usage deduplication, daily summaries, notification quotas and password
initialization, across instances. Readers and individual SQL writes can proceed
concurrently. `-db-query-timeout` applies to PostgreSQL operations; `-db-vacuum`
is SQLite-only (PostgreSQL manages vacuuming itself).

Run the shared behavior suite and PostgreSQL integration tests with a disposable
test database whose user can create schemas:

```sh
RELAYHUB_TEST_POSTGRES_DSN='postgres://postgres:password@localhost:5432/relayhub_test?sslmode=disable' \
  go test ./internal/store/...
```

Tests create and drop isolated schemas. Without this environment variable,
PostgreSQL integration tests skip; the same behavior suite still runs on SQLite.
An explicitly configured but unavailable PostgreSQL database fails the tests.
