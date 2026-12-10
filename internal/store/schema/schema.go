// Package schema embeds the runtime PostgreSQL schema.
package schema

import _ "embed"

//go:embed postgres.sql
var Postgres string
