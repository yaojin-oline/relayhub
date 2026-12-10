package api

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"strconv"
	"strings"
	"testing"
	"time"

	"relayhub/internal/model"
)

func TestUserScopedSitesAndSettingsAPI(t *testing.T) {
	srv := newTestServer(t)
	t.Cleanup(srv.mgr.Close)
	ctx := context.Background()
	st := srv.mgr.Store()
	otherID, err := st.CreateUser(ctx, "other", "!", "member")
	if err != nil {
		t.Fatal(err)
	}
	ownerSettings := srv.mgr.Settings()
	ownerSettings.MultiUserEnabled = true
	ownerSettings.SyncConcurrency = 7
	if err := srv.mgr.SaveSettings(ctx, ownerSettings); err != nil {
		t.Fatal(err)
	}
	cookies := map[int64]*http.Cookie{}
	sites := map[int64]*model.Site{}
	for _, userID := range []int64{1, otherID} {
		token := fmt.Sprintf("%064x", userID)
		now := time.Now().UTC()
		if err := st.CreateAuthSession(ctx, sessionID(token), userID, now.Format(time.RFC3339), now.Add(time.Hour).Format(time.RFC3339), "test", "test"); err != nil {
			t.Fatal(err)
		}
		cookies[userID] = &http.Cookie{Name: sessionCookieName, Value: token}
		site := &model.Site{BaseURL: "https://example.com", Account: strconv.FormatInt(userID, 10), Status: "active"}
		if _, err := st.CreateSite(ctx, userID, site); err != nil {
			t.Fatal(err)
		}
		sites[userID] = site
	}
	for _, userID := range []int64{1, otherID} {
		resp := authRequest(t, srv.Handler(), http.MethodGet, "/api/sites", nil, cookies[userID], "")
		var body struct {
			Data []struct{ ID int64 }
		}
		if err := json.Unmarshal(resp.Body.Bytes(), &body); err != nil || resp.Code != http.StatusOK || len(body.Data) != 1 || body.Data[0].ID != sites[userID].ID {
			t.Fatalf("user %d sites status=%d body=%s err=%v", userID, resp.Code, resp.Body.String(), err)
		}
		otherUserID := otherID
		if userID == otherID {
			otherUserID = 1
		}
		path := fmt.Sprintf("/api/sites/%d", sites[otherUserID].ID)
		resp = authRequest(t, srv.Handler(), http.MethodGet, path, nil, cookies[userID], "")
		if resp.Code != http.StatusNotFound {
			t.Fatalf("cross-user get status=%d body=%s", resp.Code, resp.Body.String())
		}
		resp = authRequest(t, srv.Handler(), http.MethodPut, path, map[string]string{"remark": "intruder"}, cookies[userID], "")
		if resp.Code == http.StatusOK {
			t.Fatal("cross-user update accepted")
		}
		resp = authRequest(t, srv.Handler(), http.MethodDelete, path, map[string]any{}, cookies[userID], "")
		got, err := st.GetSite(ctx, otherUserID, sites[otherUserID].ID)
		if err != nil || got == nil || got.Remark != "" {
			t.Fatalf("cross-user mutation changed site: %+v err=%v, status=%d", got, err, resp.Code)
		}
	}

	resp := authRequest(t, srv.Handler(), http.MethodPut, "/api/settings", map[string]any{"sync_concurrency": 9, "captcha_api_key": "member-secret"}, cookies[otherID], "")
	if resp.Code != http.StatusOK || strings.Contains(resp.Body.String(), "member-secret") {
		t.Fatalf("member save status=%d body=%s", resp.Code, resp.Body.String())
	}
	for userID, want := range map[int64]int{1: 7, otherID: 9} {
		resp := authRequest(t, srv.Handler(), http.MethodGet, "/api/settings", nil, cookies[userID], "")
		var body struct{ Data model.Settings }
		if err := json.Unmarshal(resp.Body.Bytes(), &body); err != nil || resp.Code != http.StatusOK || body.Data.SyncConcurrency != want || body.Data.CaptchaAPIKeyConfigured != (userID == otherID) {
			t.Fatalf("user %d settings status=%d body=%s err=%v", userID, resp.Code, resp.Body.String(), err)
		}
		stored, err := st.GetSettings(ctx, userID)
		if err != nil || stored.SyncConcurrency != want {
			t.Fatalf("user %d persisted settings=%+v err=%v", userID, stored, err)
		}
	}

	// With multi-user mode off, even a member's cookie keeps the owner behavior.
	ownerSettings.MultiUserEnabled = false
	if err := srv.mgr.SaveSettings(ctx, ownerSettings); err != nil {
		t.Fatal(err)
	}
	resp = authRequest(t, srv.Handler(), http.MethodGet, "/api/sites", nil, cookies[otherID], "")
	var body struct{ Data []model.Site }
	if err := json.Unmarshal(resp.Body.Bytes(), &body); err != nil || resp.Code != http.StatusOK || len(body.Data) != 1 || body.Data[0].ID != sites[1].ID {
		t.Fatalf("single-user fallback status=%d body=%s err=%v", resp.Code, resp.Body.String(), err)
	}
}
