package service

import (
	"context"
	_ "relayhub/internal/store/sqlite"
	"strings"
	"testing"
	"time"

	"relayhub/internal/model"
	"relayhub/internal/store"
)

func TestNotificationBackoff(t *testing.T) {
	if notificationBackoff(1) != 5*time.Second || notificationBackoff(2) != 10*time.Second || notificationBackoff(20) > 30*time.Minute {
		t.Fatal("unexpected backoff")
	}
}
func TestBuildNotificationMailNoNetwork(t *testing.T) {
	raw, err := buildNotificationMail("RelayHub <from@example.com>", "to@example.com", NotifyMessage{Subject: "[RelayHub] warning", Text: "hello"}, time.Unix(0, 0))
	if err != nil {
		t.Fatal(err)
	}
	s := string(raw)
	if !strings.Contains(s, "Content-Type: text/plain") || !strings.Contains(s, "aGVsbG8=") {
		t.Fatalf("bad mail: %s", s)
	}
}
func TestNotificationReserveDedupLimitAndUnbound(t *testing.T) {
	st, err := store.Open(context.Background(), store.Options{Path: t.TempDir() + "/n.db"})
	if err != nil {
		t.Fatal(err)
	}
	defer st.Close(context.Background())
	cfg := model.DefaultSettings()
	cfg.NotifyDailyLimit = 1
	now := time.Date(2026, 12, 9, 10, 0, 0, 0, time.Local)
	ev := model.Notification{UserID: 1, Event: model.ProfileEvent{Day: "2026-12-09", Level: "warning", Category: "spike"}}
	reason, err := st.ReserveNotification(context.Background(), 1, ev, cfg, now)
	if err != nil || reason != "unbound" {
		t.Fatalf("want unbound, got %q %v", reason, err)
	}
	if _, err = st.ReserveNotification(context.Background(), 1, ev, cfg, now); err != nil {
		t.Fatal(err)
	}
}
func TestNotificationBindingCode(t *testing.T) {
	st, err := store.Open(context.Background(), store.Options{Path: t.TempDir() + "/b.db"})
	if err != nil {
		t.Fatal(err)
	}
	defer st.Close(context.Background())
	now := time.Now()
	if err = st.CreateNotifyChallenge(context.Background(), "x", 1, "qq", "open", "CODE", now); err != nil {
		t.Fatal(err)
	}
	if _, err = st.VerifyNotifyCode(context.Background(), "qq", "", "bad", "open", "", "open", 1, now); err == nil {
		t.Fatal("wrong code accepted")
	}
	if _, err = st.VerifyNotifyCode(context.Background(), "qq", "", "CODE", "open", "", "open", 1, now); err != nil {
		t.Fatal(err)
	}
	if _, err = st.VerifyNotifyCode(context.Background(), "qq", "", "CODE", "open", "", "open", 1, now); err != nil {
		t.Fatal("idempotency failed")
	}
	if err = st.CreateNotifyChallenge(context.Background(), "expired", 1, "qq", "open2", "OLD", now.Add(-11*time.Minute)); err != nil {
		t.Fatal(err)
	}
	if _, err = st.VerifyNotifyCode(context.Background(), "qq", "", "OLD", "open2", "", "open2", 1, now); err == nil {
		t.Fatal("expired code accepted")
	}
}

var _ = context.Background

func TestSMTPNotifierUsesInjectedFake(t *testing.T) {
	s := model.DefaultSettings()
	s.SMTPTimeoutSeconds = 2
	s.SMTPFrom = "from@example.com"
	called := false
	n := &smtpNotifier{settings: s, deliver: func(ctx context.Context, got model.Settings, to string, raw []byte) error {
		called = true
		if to != "to@example.com" || !strings.Contains(string(raw), "Content-Type: text/plain") {
			t.Fatal("unexpected fake SMTP message")
		}
		return nil
	}}
	err := n.Send(context.Background(), NotifyMessage{Delivery: store.NotifyDelivery{Address: "to@example.com"}, Text: "fake"})
	if err != nil || !called {
		t.Fatalf("fake SMTP failed: %v called=%v", err, called)
	}
}

type captureNotification struct {
	send func(NotifyMessage)
}

func (c captureNotification) Name() string { return "email" }
func (c captureNotification) Send(_ context.Context, msg NotifyMessage) error {
	c.send(msg)
	return nil
}

func TestNotificationDispatchUsesDeliveryUser(t *testing.T) {
	ctx := context.Background()
	st, err := store.Open(ctx, store.Options{Path: t.TempDir() + "/dispatch.db"})
	if err != nil {
		t.Fatal(err)
	}
	defer st.Close(ctx)
	now := time.Now()
	cfg := model.DefaultSettings()
	cfg.NotifyEnabled = true
	cfg.SMTPEnabled = true
	cfg.SMTPFrom = "member@example.com"
	if err := st.SaveSettings(ctx, 2, cfg); err != nil {
		t.Fatal(err)
	}
	if err := st.CreateNotifyChallenge(ctx, "member-email", 2, "email", "member@example.com", "CODE", now); err != nil {
		t.Fatal(err)
	}
	if _, err := st.VerifyNotifyCode(ctx, "email", "member-email", "CODE", "", "", "member", 2, now); err != nil {
		t.Fatal(err)
	}
	event := model.Notification{Event: model.ProfileEvent{Day: model.LocalDay(now), Level: "warning", Category: "spike"}}
	if reason, err := st.ReserveNotification(ctx, 2, event, cfg, now); err != nil || reason != "queued" {
		t.Fatalf("reserve=%s err=%v", reason, err)
	}
	// The owner's disabled notifications must not block a member's due delivery.
	m := New(st)
	n := m.notifications
	n.now = func() time.Time { return now }
	sent := 0
	n.makeNotifier = func(channel string, settings model.Settings) Notifier {
		if channel != "email" || settings.SMTPFrom != "member@example.com" {
			t.Fatalf("wrong user's settings: %s %+v", channel, settings)
		}
		return captureNotification{send: func(msg NotifyMessage) {
			sent++
			if msg.Delivery.UserID != 2 || msg.Delivery.Notification.UserID != 2 || msg.Delivery.Address != "member@example.com" {
				t.Fatalf("wrong recipient: %+v", msg.Delivery)
			}
		}}
	}
	n.dispatch(ctx)
	if sent != 1 {
		t.Fatalf("sent=%d", sent)
	}
	due, err := st.DueNotifications(ctx, now)
	if err != nil || len(due) != 0 {
		t.Fatalf("finish used wrong owner: %+v err=%v", due, err)
	}
}

func TestNotificationPublishUsesManagerUser(t *testing.T) {
	m := New(nil)
	m.userID = 2
	m.settings.NotifyEnabled = true
	now := time.Now()
	m.notifications.now = func() time.Time { return now }
	m.notifications.publish(model.ProfileState{Events: []model.ProfileEvent{{Day: model.LocalDay(now), Level: "warning", Category: "spike"}}})
	select {
	case event := <-m.notifications.queue:
		if event.UserID != 2 {
			t.Fatalf("published for user=%d", event.UserID)
		}
	default:
		t.Fatal("notification not published")
	}
}
