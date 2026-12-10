package sqlite

import (
	"context"
	"testing"
	"time"

	"relayhub/internal/model"
)

func TestNotificationDeliveryFailureRollsBackEvent(t *testing.T) {
	st := testStore(t)
	ctx := context.Background()
	now := time.Now()
	if _, err := st.db.ExecContext(ctx, `INSERT INTO user_notify_binding(user_id,channel,address,verified_at,created_at) VALUES(1,'email','a@example.com',1,1); CREATE TRIGGER refuse_delivery BEFORE INSERT ON notify_delivery BEGIN SELECT RAISE(ABORT,'blocked'); END`); err != nil {
		t.Fatal(err)
	}
	cfg := model.DefaultSettings()
	cfg.SMTPEnabled = true
	cfg.NotifyDailyLimit = 100
	n := model.Notification{UserID: 1}
	n.Event.Day = "2026-12-09"
	n.Event.Level = "warning"
	n.Event.Category = "quota"
	if _, err := st.ReserveNotification(ctx, 1, n, cfg, now); err == nil {
		t.Fatal("expected delivery failure")
	}
	var count int
	if err := st.db.QueryRowContext(ctx, `SELECT count(*) FROM notify_event`).Scan(&count); err != nil {
		t.Fatal(err)
	}
	if count != 0 {
		t.Fatal("event survived failed delivery")
	}
}
