package service

import (
	"context"
	"errors"
	"strings"
	"testing"
	"time"

	"relayhub/internal/model"
	"relayhub/internal/secure"
	"relayhub/internal/store"
)

type failedRegistrationMail struct{}

type registrationCaptureStore struct {
	store.Store
	id, code string
}

func (s *registrationCaptureStore) CreateRegistrationChallenge(ctx context.Context, id, email, code, ip string, now time.Time) error {
	s.id, s.code = id, code
	return s.Store.CreateRegistrationChallenge(ctx, id, email, code, ip, now)
}

func (failedRegistrationMail) Name() string { return "email" }
func (failedRegistrationMail) Send(context.Context, NotifyMessage) error {
	return errors.New("smtp secret details")
}

func TestRegistrationService(t *testing.T) {
	ctx := context.Background()
	st, err := store.Open(ctx, store.Options{Path: t.TempDir() + "/registration.db"})
	if err != nil {
		t.Fatal(err)
	}
	defer st.Close(ctx)
	m := New(st)
	if _, err := m.CreateRegistrationChallenge(ctx, "user@example.com", "ip"); !errors.Is(err, ErrRegistrationUnavailable) {
		t.Fatalf("disabled: %v", err)
	}
	m.settings.MultiUserEnabled = true
	m.settings.SMTPEnabled = true
	m.settings.SMTPHost = "smtp.example.com"
	m.settings.SMTPFrom = "from@example.com"
	now := time.Now().Truncate(time.Minute)
	m.notifications.now = func() time.Time { return now }
	var code string
	m.notifications.makeNotifier = func(_ string, _ model.Settings) Notifier {
		return captureNotification{send: func(msg NotifyMessage) {
			if msg.Delivery.Address != "user@example.com" || !strings.Contains(msg.Subject, "注册") {
				t.Fatalf("mail: %+v", msg)
			}
			code = strings.Split(strings.Split(msg.Text, "：")[1], "\n")[0]
		}}
	}
	if _, err := m.CreateRegistrationChallenge(ctx, "Display <user@example.com>", "ip"); !errors.Is(err, ErrRegistrationInput) {
		t.Fatalf("invalid email: %v", err)
	}
	challenge, err := m.CreateRegistrationChallenge(ctx, " USER@EXAMPLE.COM ", "ip")
	if err != nil || code == "" || challenge.Code != "" || challenge.ExpiresAt != now.Add(10*time.Minute).Unix() {
		t.Fatalf("challenge=%+v err=%v", challenge, err)
	}
	user, err := m.RegisterUser(ctx, challenge.ID, "User@example.com", strings.ToLower(code), " user ", "password", "ip")
	if err != nil || user == nil || user.Username != "user" || user.Role != "member" || !secure.CheckPassword(user.PasswordHash, "password") {
		t.Fatalf("user=%+v err=%v", user, err)
	}
	m.notifications.makeNotifier = func(_ string, _ model.Settings) Notifier { return failedRegistrationMail{} }
	captured := &registrationCaptureStore{Store: st}
	m.store = captured
	now = now.Add(time.Minute)
	if _, err := m.CreateRegistrationChallenge(ctx, "fail@example.com", "fail"); !errors.Is(err, ErrNotifyTransport) || strings.Contains(err.Error(), "secret") {
		t.Fatalf("send error=%v", err)
	}
	if _, err := st.RegisterUser(ctx, captured.id, "fail@example.com", captured.code, "failed", "hash", "fail", now); !errors.Is(err, store.ErrRegistrationCode) {
		t.Fatalf("send failure left active challenge: %v", err)
	}
}
