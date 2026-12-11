// Package store defines the shared contract for independent storage drivers.
package store

import (
	"context"
	"errors"
	"fmt"
	"relayhub/internal/model"
	"sync"
	"time"
)

// Store keeps the existing methods flat. Context cancellation, return values,
// ordering and atomic writes are part of the contract for every driver.
// WithTx callbacks use the supplied Store and must not retain it or use it
// concurrently. Nested transactions must not commit their parent.
type Store interface {
	CreateAuthSession(ctx context.Context, id string, userID int64, createdAt, expiresAt, userAgent, ip string) error
	GetAuthSession(ctx context.Context, id string) (int64, error)
	DeleteAuthSession(ctx context.Context, id string) error
	PruneAuthSessions(ctx context.Context, before string) error
	CreateRegistrationChallenge(ctx context.Context, id, email, code, ip string, now time.Time) error
	RevokeRegistrationChallenge(ctx context.Context, id string) error
	RegisterUser(ctx context.Context, id, email, code, username, passwordHash, ip string, now time.Time) (int64, error)
	RevokePasswordResetChallenge(ctx context.Context, id string) error
	CreatePasswordResetChallenge(ctx context.Context, id, email, code, ip string, now time.Time) (bool, error)
	ResetUserPassword(ctx context.Context, id, email, code, passwordHash, ip string, now time.Time) error
	CreateUser(ctx context.Context, username, passwordHash, role string) (int64, error)
	ListUsers(ctx context.Context) ([]model.User, error)
	UpdateUser(ctx context.Context, id int64, username, role string, enabled bool) error
	UpdateUserPassword(ctx context.Context, id int64, passwordHash string) error
	DeleteUser(ctx context.Context, id int64) error
	GetUserByUsername(ctx context.Context, username string) (*model.User, error)
	GetUser(ctx context.Context, id int64) (*model.User, error)
	CountUsers(ctx context.Context) (int, error)
	CreateNotifyChallenge(ctx context.Context, id string, userID int64, channel, address, code string, now time.Time) error
	RevokeNotifyChallenge(ctx context.Context, userID int64, channel string, now time.Time) error
	VerifyNotifyCode(ctx context.Context, channel, id, code, address, group, actor string, userID int64, now time.Time) (int64, error)
	NotifyBindings(ctx context.Context, userID int64) ([]model.NotifyBinding, error)
	UnbindNotify(ctx context.Context, userID int64, channel string, now time.Time) error
	ReserveNotification(ctx context.Context, userID int64, n model.Notification, cfg model.Settings, now time.Time) (string, error)
	DueNotifications(ctx context.Context, now time.Time) ([]NotifyDelivery, error)
	DeliveryStillBound(ctx context.Context, userID int64, d NotifyDelivery) (bool, error)
	FinishNotification(ctx context.Context, userID, id int64, status, reason string, attempts int, next time.Time) error
	RememberQQReply(ctx context.Context, userID int64, address, group, msgID string, expires time.Time) error
	ReserveQQReply(ctx context.Context, userID int64, d *NotifyDelivery, now time.Time) error
	InsertSnapshot(ctx context.Context, userID int64, snap *model.Snapshot) error
	LatestSnapshots(ctx context.Context, userID int64) (map[int64]model.Snapshot, error)
	LatestSnapshot(ctx context.Context, userID int64, siteID int64) (*model.Snapshot, error)
	PruneSnapshots(ctx context.Context, userID int64, beforeISO string) error
	Close(ctx context.Context) error
	GetSettings(ctx context.Context, userID int64) (model.Settings, error)
	SaveSettings(ctx context.Context, userID int64, settings model.Settings) error
	GetKV(ctx context.Context, key string) (string, bool)
	SetKV(ctx context.Context, key, value string) error
	ReplaceModels(ctx context.Context, userID int64, siteID int64, models []model.ModelPrice) error
	CountModels(ctx context.Context, userID int64) (int, error)
	HasSiteModels(ctx context.Context, userID int64, siteID int64) (bool, error)
	ListModels(ctx context.Context, userID int64) ([]ModelRow, error)
	ModelPerfStats(ctx context.Context, userID int64, sinceTS int64) ([]ModelPerfRow, error)
	ModelUsageHourlyStats(ctx context.Context, userID int64, sinceTS int64) ([]ModelHourlyPerfRow, error)
	WithTx(ctx context.Context, fn func(Store) error) error
	CreateSite(ctx context.Context, userID int64, site *model.Site) (int64, error)
	UpdateSite(ctx context.Context, userID int64, site *model.Site) error
	UpdateSitePublicMeta(ctx context.Context, userID int64, id int64, name, avatar string, quotaPerUnit float64) error
	UpdateSiteAdapter(ctx context.Context, userID int64, id int64, adapter string) error
	UpdateSitePassword(ctx context.Context, userID int64, id int64, passwordEnc []byte) error
	SaveSession(ctx context.Context, userID int64, id int64, sessionEnc []byte, tokenType string) error
	UpdateSiteAfterLogin(ctx context.Context, userID int64, id int64, adapter, name, avatar string, quotaPerUnit float64) error
	UpdateSiteSyncState(ctx context.Context, userID int64, id int64, status, lastError string, checkinEnabled, checkedIn bool, lastCheckinDay string) error
	UpdateSiteLastError(ctx context.Context, userID int64, id int64, lastError string) error
	GetSite(ctx context.Context, userID int64, id int64) (*model.Site, error)
	ListSites(ctx context.Context, userID int64) ([]model.Site, error)
	DeleteSite(ctx context.Context, userID int64, id int64) error
	SiteCountByStatus(ctx context.Context, userID int64) (map[string]int, error)
	BackupSites(ctx context.Context, userID int64) ([]map[string]any, error)
	DebugCounts(ctx context.Context) (map[string]int, error)
	PruneSyncRuns(ctx context.Context, userID int64, beforeISO string) error
	StartSyncRun(ctx context.Context, userID int64, kind string, siteID *int64) (int64, error)
	FinishSyncRun(ctx context.Context, userID int64, id int64, status, message string) error
	ListSyncRuns(ctx context.Context, userID int64, limit int) ([]model.SyncRun, error)
	UpdateLastLogTS(ctx context.Context, userID int64, id int64, ts int64) error
	GetLogCursor(ctx context.Context, userID int64, siteID int64) (*model.LogCursor, error)
	SaveLogCursor(ctx context.Context, userID int64, c *model.LogCursor) error
	ResetLogCursor(ctx context.Context, userID int64, siteID int64) error
	InsertUsage(ctx context.Context, userID int64, siteID int64, records []model.UsageRecord) (int, error)
	DailyTotals(ctx context.Context, userID int64, fromDay, toDay string) ([]model.DailyTotal, error)
	DailyBySite(ctx context.Context, userID int64, fromDay, toDay string) ([]model.SiteDaily, error)
	AllDailyTotals(ctx context.Context, userID int64) ([]model.DailyTotal, error)
	SumCost(ctx context.Context, userID int64, fromDay, toDay string) (float64, error)
	TopModels(ctx context.Context, userID int64, fromDay, toDay string, limit int) ([]model.ModelUsage, error)
	TopSites(ctx context.Context, userID int64, fromDay, toDay string, limit int) ([]model.SiteUsage, error)
	FirstUsageDay(ctx context.Context, userID int64) (string, error)
	Logs(ctx context.Context, userID int64, filter model.LogFilter) ([]model.LogEntry, int, error)
	DistinctLogModels(ctx context.Context, userID int64) ([]string, error)
}

type Options struct {
	Driver          string // Empty selects SQLite. Import the driver package to register it.
	DSN             string // PostgreSQL connection string.
	Path            string
	QueryTimeout    time.Duration // Zero selects 10 seconds.
	VacuumEnabled   bool          // Off by default. Runs only while this store is idle.
	VacuumIdleAfter time.Duration // Zero selects 5 minutes.
}

var ErrRegistrationCode = errors.New("注册验证码无效、过期、已使用或尝试过多")
var ErrRegistrationConflict = errors.New("用户名或邮箱已注册")

var ErrBindingCode = errors.New("绑定码无效、过期、已撤销或尝试过多")
var ErrBindingRate = errors.New("尝试过于频繁，请稍后再试")
var ErrBindingConflict = errors.New("该通知对象已绑定其他用户")
var ErrQQReplyUnavailable = errors.New("等待用户消息以获得被动回复凭据")
var ErrDriverUnavailable = errors.New("storage driver unavailable")

type Opener func(context.Context, Options) (Store, error)

var drivers = struct {
	sync.RWMutex
	open map[string]Opener
}{open: map[string]Opener{}}

// Register is called by driver packages at init. Repeated registration is a
// configuration error; drivers remain peers and service never imports them.
func Register(name string, open Opener) {
	drivers.Lock()
	defer drivers.Unlock()
	if name == "" || open == nil || drivers.open[name] != nil {
		panic("invalid storage driver registration: " + name)
	}
	drivers.open[name] = open
}

func Open(ctx context.Context, options Options) (Store, error) {
	if options.Driver == "" {
		options.Driver = "sqlite"
	}
	drivers.RLock()
	open := drivers.open[options.Driver]
	drivers.RUnlock()
	if open == nil {
		return nil, fmt.Errorf("%w: %s", ErrDriverUnavailable, options.Driver)
	}
	return open(ctx, options)
}
