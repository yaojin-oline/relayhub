package service

import (
	"context"
	"errors"
	"path/filepath"
	"testing"
	"time"

	"relayhub/internal/model"
	"relayhub/internal/store"
)

type resetCaptureStore struct {
	store.Store
	id, code string
}

func (s *resetCaptureStore) CreatePasswordResetChallenge(ctx context.Context, id, email, code, ip string, now time.Time) (bool, error) {
	s.id, s.code = id, code
	return s.Store.CreatePasswordResetChallenge(ctx, id, email, code, ip, now)
}

func TestPasswordResetFailedMailRevokesCode(t *testing.T) {
	ctx := context.Background()
	st, err := store.Open(ctx, store.Options{Path: filepath.Join(t.TempDir(), "reset.db")})
	if err != nil {
		t.Fatal(err)
	}
	defer st.Close(ctx)
	now := time.Now()
	if err := st.CreateRegistrationChallenge(ctx, "reg", "user@example.com", "REG", "reg-ip", now); err != nil {
		t.Fatal(err)
	}
	if _, err := st.RegisterUser(ctx, "reg", "user@example.com", "REG", "reset-user", "hash", "reg-ip", now); err != nil {
		t.Fatal(err)
	}
	capture := &resetCaptureStore{Store: st}
	m := New(capture)
	if _, err := m.CreatePasswordResetChallenge(ctx, "user@example.com", "ip"); !errors.Is(err, ErrPasswordResetUnavailable) {
		t.Fatalf("unconfigured reset: %v", err)
	}
	m.settings.SMTPEnabled = true
	m.settings.SMTPHost, m.settings.SMTPFrom = "smtp.example.com", "from@example.com"
	// Reset works in single-user mode and without the business notification switch.
	m.notifications.makeNotifier = func(string, model.Settings) Notifier { return failedRegistrationMail{} }
	if _, err := m.CreatePasswordResetChallenge(ctx, "user@example.com", "ip"); !errors.Is(err, ErrNotifyTransport) || err.Error() != ErrNotifyTransport.Error() {
		t.Fatalf("mail error leaked: %v", err)
	}
	if err := st.ResetUserPassword(ctx, capture.id, "user@example.com", capture.code, "attacker", "verify-ip", now); !errors.Is(err, store.ErrRegistrationCode) {
		t.Fatalf("failed mail left live code: %v", err)
	}
}
