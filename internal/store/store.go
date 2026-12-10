// Package store is the storage entry point. SQLite is the default implementation.
package store

import "relayhub/internal/store/sqlite"

type Store = sqlite.Store
type Options = sqlite.Options
type ModelRow = sqlite.ModelRow
type ModelPerfRow = sqlite.ModelPerfRow
type ModelHourlyPerfRow = sqlite.ModelHourlyPerfRow
type NotifyDelivery = sqlite.NotifyDelivery

var Open = sqlite.Open
var NowISO = sqlite.NowISO
var DomainOf = sqlite.DomainOf
var ErrBindingCode = sqlite.ErrBindingCode
var ErrBindingRate = sqlite.ErrBindingRate
var ErrBindingConflict = sqlite.ErrBindingConflict
var ErrQQReplyUnavailable = sqlite.ErrQQReplyUnavailable
