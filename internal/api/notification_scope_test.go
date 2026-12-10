package api

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"testing"
	"time"

	"relayhub/internal/model"
)

func TestNotificationAPIScopedByUser(t *testing.T) {
	srv := newTestServer(t)
	t.Cleanup(srv.mgr.Close)
	ctx := context.Background()
	st := srv.mgr.Store()
	otherID, err := st.CreateUser(ctx, "notify-member", "!", "member")
	if err != nil {
		t.Fatal(err)
	}
	settings := srv.mgr.Settings()
	settings.MultiUserEnabled = true
	settings.NotifyEnabled = true
	settings.QQBotEnabled = true
	if err := srv.mgr.SaveSettings(ctx, settings); err != nil {
		t.Fatal(err)
	}
	if err := st.SaveSettings(ctx, otherID, settings); err != nil {
		t.Fatal(err)
	}
	cookies := map[int64]*http.Cookie{}
	now := time.Now().UTC()
	for _, uid := range []int64{1, otherID} {
		token := fmt.Sprintf("%064x", uid)
		if err := st.CreateAuthSession(ctx, sessionID(token), uid, now.Format(time.RFC3339), now.Add(time.Hour).Format(time.RFC3339), "test", "test"); err != nil {
			t.Fatal(err)
		}
		cookies[uid] = &http.Cookie{Name: sessionCookieName, Value: token}
		// QQ challenge creation does not require contacting the transport.
		resp := authRequest(t, srv.Handler(), http.MethodPost, "/api/notifications/bind", map[string]string{"channel": "qq"}, cookies[uid], "")
		var challenge struct{ Data struct{ Code string } }
		if err := json.Unmarshal(resp.Body.Bytes(), &challenge); err != nil || resp.Code != http.StatusOK || challenge.Data.Code == "" {
			t.Fatalf("bind user=%d status=%d body=%s err=%v", uid, resp.Code, resp.Body.String(), err)
		}
		address := fmt.Sprintf("open-%d", uid)
		if got, err := st.VerifyNotifyCode(ctx, "qq", "", challenge.Data.Code, address, "", address, 0, now); err != nil || got != uid {
			t.Fatalf("challenge belongs to user=%d want=%d err=%v", got, uid, err)
		}
		resp = authRequest(t, srv.Handler(), http.MethodGet, "/api/notifications/bindings", nil, cookies[uid], "")
		var bindings struct{ Data []model.NotifyBinding }
		if err := json.Unmarshal(resp.Body.Bytes(), &bindings); err != nil || resp.Code != http.StatusOK || len(bindings.Data) != 1 || bindings.Data[0].UserID != uid || bindings.Data[0].Address != address {
			t.Fatalf("bindings user=%d status=%d body=%s err=%v", uid, resp.Code, resp.Body.String(), err)
		}
	}
	resp := authRequest(t, srv.Handler(), http.MethodDelete, "/api/notifications/bindings/qq", map[string]any{}, cookies[otherID], "")
	if resp.Code != http.StatusOK {
		t.Fatalf("unbind status=%d body=%s", resp.Code, resp.Body.String())
	}
	for uid, want := range map[int64]int{1: 1, otherID: 0} {
		bindings, err := st.NotifyBindings(ctx, uid)
		if err != nil || len(bindings) != want {
			t.Fatalf("unbind affected user=%d bindings=%+v err=%v", uid, bindings, err)
		}
	}
}
