package service

import (
	"context"
	"relayhub/internal/store"
	"testing"
	"time"
)

type sessionPruneStore struct {
	store.Store
	before string
}

func (s *sessionPruneStore) PruneAuthSessions(_ context.Context, before string) error {
	s.before = before
	return nil
}
func (*sessionPruneStore) PruneSnapshots(context.Context, int64, string) error { return nil }
func (*sessionPruneStore) PruneSyncRuns(context.Context, int64, string) error  { return nil }

func TestScheduledMaintenancePrunesExpiredSessions(t *testing.T) {
	st := &sessionPruneStore{}
	m := New(st)
	m.pruneOldData(context.Background())
	cutoff, err := time.Parse(time.RFC3339, st.before)
	if err != nil || time.Since(cutoff) < 0 || time.Since(cutoff) > 2*time.Second {
		t.Fatalf("session prune cutoff %q: %v", st.before, err)
	}
}
