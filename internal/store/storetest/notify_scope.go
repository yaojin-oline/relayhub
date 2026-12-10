package storetest

import (
	"context"
	"errors"
	"fmt"
	"testing"
	"time"

	"relayhub/internal/model"
	"relayhub/internal/store"
)

func bindNotifyUser(t *testing.T, st store.Store, uid int64, channel, address, group string, now time.Time) {
	t.Helper()
	id := fmt.Sprintf("%d-%s-%s", uid, channel, address)
	if err := st.CreateNotifyChallenge(context.Background(), id, uid, channel, address, id, now); err != nil {
		t.Fatal(err)
	}
	if got, err := st.VerifyNotifyCode(context.Background(), channel, id, id, address, group, address, uid, now); err != nil || got != uid {
		t.Fatalf("bind user=%d got=%d err=%v", uid, got, err)
	}
}

func testNotificationsScopedByUser(t *testing.T, open Opener) {
	ctx := context.Background()
	st := open(t)
	now := time.Date(2026, 12, 10, 12, 0, 0, 0, time.UTC)
	cfg := model.DefaultSettings()
	cfg.SMTPEnabled = true
	cfg.NotifyDailyLimit = 1
	event := model.Notification{UserID: 99, Event: model.ProfileEvent{Day: "2026-12-10", Level: "warning", Category: "spike"}}
	for _, uid := range []int64{1, 2} {
		address := fmt.Sprintf("user%d@example.com", uid)
		bindNotifyUser(t, st, uid, "email", address, "", now)
		bindings, err := st.NotifyBindings(ctx, uid)
		if err != nil || len(bindings) != 1 || bindings[0].UserID != uid || bindings[0].Address != address {
			t.Fatalf("bindings=%+v err=%v", bindings, err)
		}
		if reason, err := st.ReserveNotification(ctx, uid, event, cfg, now); err != nil || reason != "queued" {
			t.Fatalf("user=%d reserve=%s err=%v", uid, reason, err)
		}
		if reason, err := st.ReserveNotification(ctx, uid, event, cfg, now); err != nil || reason != "duplicate" {
			t.Fatalf("duplicate=%s err=%v", reason, err)
		}
		extra := event
		extra.Event.Category = "drop"
		if reason, err := st.ReserveNotification(ctx, uid, extra, cfg, now); err != nil || reason != "daily_limit" {
			t.Fatalf("daily limit=%s err=%v", reason, err)
		}
	}
	due, err := st.DueNotifications(ctx, now)
	if err != nil || len(due) != 2 {
		t.Fatalf("global due=%+v err=%v", due, err)
	}
	for _, d := range due {
		if d.UserID != d.Notification.UserID || d.Address != fmt.Sprintf("user%d@example.com", d.UserID) {
			t.Fatalf("wrong delivery owner=%+v", d)
		}
		if bound, err := st.DeliveryStillBound(ctx, d.UserID, d); err != nil || !bound {
			t.Fatalf("own bound=%v err=%v", bound, err)
		}
		other := int64(3) - d.UserID
		if bound, err := st.DeliveryStillBound(ctx, other, d); err != nil || bound {
			t.Fatalf("foreign bound=%v err=%v", bound, err)
		}
		if err := st.FinishNotification(ctx, other, d.ID, "sent", "intruder", 99, now); err != nil {
			t.Fatal(err)
		}
	}
	due, err = st.DueNotifications(ctx, now)
	if err != nil || len(due) != 2 || due[0].Attempts != 0 || due[1].Attempts != 0 {
		t.Fatalf("foreign finish changed deliveries=%+v err=%v", due, err)
	}
	if err := st.UnbindNotify(ctx, 1, "email", now); err != nil {
		t.Fatal(err)
	}
	bindings, err := st.NotifyBindings(ctx, 2)
	if err != nil || len(bindings) != 1 {
		t.Fatalf("other binding lost=%+v err=%v", bindings, err)
	}
	due, err = st.DueNotifications(ctx, now)
	if err != nil || len(due) != 1 || due[0].UserID != 2 {
		t.Fatalf("unbind affected other user=%+v err=%v", due, err)
	}
	d := due[0]
	if err := st.FinishNotification(ctx, 2, d.ID, "pending", "retry", 1, now.Add(time.Minute)); err != nil {
		t.Fatal(err)
	}
	if due, err := st.DueNotifications(ctx, now); err != nil || len(due) != 0 {
		t.Fatalf("retry scheduled too early=%+v err=%v", due, err)
	}
	if err := st.FinishNotification(ctx, 2, d.ID, "sent", "", 2, now); err != nil {
		t.Fatal(err)
	}
	if due, err := st.DueNotifications(ctx, now.Add(time.Minute)); err != nil || len(due) != 0 {
		t.Fatalf("sent delivery remains=%+v err=%v", due, err)
	}
}

func testNotificationDedupeScopedByUser(t *testing.T, open Opener) {
	ctx := context.Background()
	st := open(t)
	now := time.Now()
	cfg := model.DefaultSettings()
	cfg.SMTPEnabled = true
	for _, uid := range []int64{1, 2} {
		bindNotifyUser(t, st, uid, "email", fmt.Sprintf("u%d@example.com", uid), "", now)
	}
	event := model.Notification{Event: model.ProfileEvent{Day: "2026-12-10", Level: "warning", Category: "spike"}}
	for _, uid := range []int64{1, 2} {
		if reason, err := st.ReserveNotification(ctx, uid, event, cfg, now); err != nil || reason != "queued" {
			t.Fatalf("user=%d reason=%s err=%v", uid, reason, err)
		}
		older := event
		older.Event.Day = "2026-12-09"
		if reason, err := st.ReserveNotification(ctx, uid, older, cfg, now); err != nil || reason != "dedupe_window" {
			t.Fatalf("dedupe=%s err=%v", reason, err)
		}
	}
}

func testQQBindingAndRepliesScopedByUser(t *testing.T, open Opener) {
	ctx := context.Background()
	st := open(t)
	now := time.Now()
	// The older challenge must still work while another user's challenge is newer.
	for _, uid := range []int64{1, 2} {
		code := fmt.Sprintf("qq-%d", uid)
		if err := st.CreateNotifyChallenge(ctx, code, uid, "qq", "", code, now.Add(time.Duration(uid)*time.Second)); err != nil {
			t.Fatal(err)
		}
	}
	for _, uid := range []int64{1, 2} {
		address := fmt.Sprintf("open-%d", uid)
		code := fmt.Sprintf("qq-%d", uid)
		if got, err := st.VerifyNotifyCode(ctx, "qq", "", code, address, "", address, 0, now.Add(3*time.Second)); err != nil || got != uid {
			t.Fatalf("gateway bind user=%d got=%d err=%v", uid, got, err)
		}
		if got, err := st.VerifyNotifyCode(ctx, "qq", "", code, address, "", address, uid, now.Add(3*time.Second)); err != nil || got != uid {
			t.Fatalf("idempotent bind user=%d got=%d err=%v", uid, got, err)
		}
	}
	if _, err := st.VerifyNotifyCode(ctx, "qq", "", "qq-1", "open-2", "", "open-2", 2, now); !errors.Is(err, store.ErrBindingCode) {
		t.Fatalf("foreign challenge accepted: %v", err)
	}
	if _, err := st.VerifyNotifyCode(ctx, "qq", "", "qq-1", "open-2", "", "open-2", 0, now); !errors.Is(err, store.ErrBindingCode) {
		t.Fatalf("consumed code moved recipient: %v", err)
	}
	cfg := model.DefaultSettings()
	cfg.QQBotEnabled = true
	event := model.Notification{Event: model.ProfileEvent{Day: "2026-12-10", Level: "warning", Category: "spike"}}
	for _, uid := range []int64{1, 2} {
		if reason, err := st.ReserveNotification(ctx, uid, event, cfg, now); err != nil || reason != "queued" {
			t.Fatalf("reserve=%s err=%v", reason, err)
		}
		address := fmt.Sprintf("open-%d", uid)
		if err := st.RememberQQReply(ctx, uid, address, "", fmt.Sprintf("msg-%d", uid), now.Add(time.Hour)); err != nil {
			t.Fatal(err)
		}
	}
	due, err := st.DueNotifications(ctx, now)
	if err != nil || len(due) != 2 {
		t.Fatalf("due=%+v err=%v", due, err)
	}
	for _, d := range due {
		original := d
		if err := st.ReserveQQReply(ctx, 3-d.UserID, &d, now); err == nil {
			t.Fatal("foreign delivery reserved QQ quota")
		}
		if err := st.ReserveQQReply(ctx, d.UserID, &d, now); err != nil {
			t.Fatal(err)
		}
		if d.ReplyID != fmt.Sprintf("msg-%d", d.UserID) || d.ReplySeq != 1 {
			t.Fatalf("reply=%+v", d)
		}
		if err := st.ReserveQQReply(ctx, original.UserID, &original, now); err != nil || original.ReplyID != d.ReplyID || original.ReplySeq != d.ReplySeq {
			t.Fatalf("stale retry=%+v err=%v", original, err)
		}
	}
	// Remembering the same address for another user cannot overwrite a credential.
	if err := st.RememberQQReply(ctx, 2, "open-1", "", "foreign-msg", now.Add(time.Hour)); err != nil {
		t.Fatal(err)
	}
	d := due[0]
	if err := st.ReserveQQReply(ctx, 1, &d, now); err != nil || d.ReplyID != "msg-1" || d.ReplySeq != 1 {
		t.Fatalf("credential overwritten=%+v err=%v", d, err)
	}
	if err := st.RememberQQReply(ctx, 1, "open-1", "", "next-msg", now.Add(time.Hour)); err != nil {
		t.Fatal(err)
	}
	if err := st.ReserveQQReply(ctx, 1, &d, now); err != nil || d.ReplyID != "next-msg" || d.ReplySeq != 1 {
		t.Fatalf("new message=%+v err=%v", d, err)
	}
	if err := st.RememberQQReply(ctx, 1, "open-1", "", "next-msg", now.Add(time.Hour)); err != nil {
		t.Fatal(err)
	}
	if err := st.ReserveQQReply(ctx, 1, &d, now.Add(2*time.Hour)); !errors.Is(err, store.ErrQQReplyUnavailable) {
		t.Fatalf("expired reply accepted: %v", err)
	}
}

func testNotifyChallengesAndRateScopedByUser(t *testing.T, open Opener) {
	ctx := context.Background()
	st := open(t)
	now := time.Now()
	for _, uid := range []int64{1, 2} {
		for i := 0; i < 3; i++ {
			code := fmt.Sprintf("%d-%d", uid, i)
			if err := st.CreateNotifyChallenge(ctx, code, uid, "email", fmt.Sprintf("u%d@example.com", uid), code, now); err != nil {
				t.Fatal(err)
			}
		}
		if err := st.CreateNotifyChallenge(ctx, fmt.Sprintf("extra-%d", uid), uid, "email", "", "extra", now); !errors.Is(err, store.ErrBindingRate) {
			t.Fatalf("issue rate=%v", err)
		}
	}
	if err := st.RevokeNotifyChallenge(ctx, 1, "email", now); err != nil {
		t.Fatal(err)
	}
	for i := 0; i < 5; i++ {
		_, _ = st.VerifyNotifyCode(ctx, "email", "1-2", "wrong", "", "", "shared-actor", 1, now)
	}
	if _, err := st.VerifyNotifyCode(ctx, "email", "2-2", "2-2", "", "", "shared-actor", 2, now); err != nil {
		t.Fatalf("other user's rate/revoke affected verification: %v", err)
	}
	if _, err := st.VerifyNotifyCode(ctx, "email", "2-2", "2-2", "", "", "other", 1, now); !errors.Is(err, store.ErrBindingCode) {
		t.Fatalf("foreign email challenge accepted: %v", err)
	}
}
