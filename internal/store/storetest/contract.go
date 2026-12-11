// Package storetest runs the same behavior checks against every storage driver.
package storetest

import (
	"context"
	"relayhub/internal/model"
	"relayhub/internal/store"
	"testing"
)

type Opener func(*testing.T) store.Store

func Run(t *testing.T, open Opener) {
	t.Helper()
	for _, tc := range []struct {
		name string
		run  func(*testing.T, Opener)
	}{
		{"SitesScopedByUser", testSitesScopedByUser},
		{"SettingsScopedByUser", testSettingsScopedByUser},
		{"UsageScopedByUser", testUsageScopedByUser},
		{"HistoryAndModelsScopedByUser", testHistoryAndModelsScopedByUser},
		{"NotificationsScopedByUser", testNotificationsScopedByUser},
		{"NotificationDedupeScopedByUser", testNotificationDedupeScopedByUser},
		{"QQBindingAndRepliesScopedByUser", testQQBindingAndRepliesScopedByUser},
		{"NotifyChallengesAndRateScopedByUser", testNotifyChallengesAndRateScopedByUser},
		{"WithTxRollbackAndNestedMethods", testWithTxRollbackAndNestedMethods},
		{"WithTxPanicRollback", testWithTxPanicRollback},
		{"LatestSnapshotsAndStableLogPagination", testLatestSnapshotsAndStableLogPagination},
		{"ConcurrentUsageInserts", testConcurrentUsageInserts},
		{"UsageBatchDeduplication", testUsageBatchDeduplication},

		{"UsersAndAuthSessions", testUsersAndAuthSessions},
		{"Registration", testRegistration},
		{"PasswordReset", testPasswordReset},
		{"RegistrationLimitsAndConcurrency", testRegistrationLimitsAndConcurrency},
		{"SiteLifecycleAndCredentials", testSiteLifecycleAndCredentials},
		{"NestedSavepointRecovery", testNestedSavepointRecovery},
		{"ConcurrentUsageSameSite", testConcurrentUsageSameSite},
		{"ConcurrentNotificationQuota", testConcurrentNotificationQuota},
	} {
		t.Run(tc.name, func(t *testing.T) { tc.run(t, open) })
	}
}

func testSite(t *testing.T, st store.Store, account string) *model.Site {
	t.Helper()
	site := &model.Site{BaseURL: "https://example.com", Account: account, CurrencyRate: 1, QuotaPerUnit: 500000, Status: "active"}
	if _, err := st.CreateSite(context.Background(), 1, site); err != nil {
		t.Fatal(err)
	}
	return site
}
