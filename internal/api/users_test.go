package api

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"strings"
	"testing"
	"time"

	"relayhub/internal/model"
)

func TestUserManagementAPI(t *testing.T) {
	srv := newTestServer(t)
	ctx := context.Background()
	settings := srv.mgr.Settings()
	settings.MultiUserEnabled = true
	if err := srv.mgr.SaveSettings(ctx, settings); err != nil {
		t.Fatal(err)
	}
	login := authRequest(t, srv.Handler(), http.MethodPost, "/api/auth/login", map[string]string{"username": "admin", "password": testOwnerPassword(t, srv)}, nil, "192.0.2.20:1234")
	if login.Code != http.StatusOK {
		t.Fatalf("owner login status=%d body=%s", login.Code, login.Body.String())
	}
	ownerCookie := login.Result().Cookies()[0]

	list := authRequest(t, srv.Handler(), http.MethodGet, "/api/users", nil, ownerCookie, "")
	if list.Code != http.StatusOK || strings.Contains(list.Body.String(), "password_hash") {
		t.Fatalf("list status=%d body=%s", list.Code, list.Body.String())
	}
	var listed struct {
		Data []model.User `json:"data"`
	}
	if err := json.Unmarshal(list.Body.Bytes(), &listed); err != nil || len(listed.Data) != 1 || !listed.Data[0].Enabled {
		t.Fatalf("users=%+v err=%v", listed, err)
	}

	created := authRequest(t, srv.Handler(), http.MethodPost, "/api/users", map[string]any{"username": "managed", "password": "old-pass", "role": "member"}, ownerCookie, "")
	if created.Code != http.StatusOK || strings.Contains(created.Body.String(), "password_hash") {
		t.Fatalf("create status=%d body=%s", created.Code, created.Body.String())
	}
	var createdBody struct {
		Data model.User `json:"data"`
	}
	if err := json.Unmarshal(created.Body.Bytes(), &createdBody); err != nil || createdBody.Data.ID <= 1 || !createdBody.Data.Enabled {
		t.Fatalf("created=%+v err=%v", createdBody, err)
	}
	memberID := createdBody.Data.ID

	memberLogin := authRequest(t, srv.Handler(), http.MethodPost, "/api/auth/login", map[string]string{"username": "managed", "password": "old-pass"}, nil, "192.0.2.21:1234")
	if memberLogin.Code != http.StatusOK {
		t.Fatalf("member login=%d body=%s", memberLogin.Code, memberLogin.Body.String())
	}
	memberCookie := memberLogin.Result().Cookies()[0]
	for _, tc := range []struct{ method, path string }{{http.MethodGet, "/api/users"}, {http.MethodPost, "/api/users"}} {
		resp := authRequest(t, srv.Handler(), tc.method, tc.path, map[string]string{"username": "intruder"}, memberCookie, "")
		if resp.Code != http.StatusForbidden {
			t.Fatalf("member %s %s status=%d body=%s", tc.method, tc.path, resp.Code, resp.Body.String())
		}
	}

	updated := authRequest(t, srv.Handler(), http.MethodPut, fmt.Sprintf("/api/users/%d", memberID), map[string]any{"enabled": false}, ownerCookie, "")
	if updated.Code != http.StatusOK || !strings.Contains(updated.Body.String(), `"enabled":false`) {
		t.Fatalf("disable status=%d body=%s", updated.Code, updated.Body.String())
	}
	me := authRequest(t, srv.Handler(), http.MethodGet, "/api/auth/me", nil, memberCookie, "")
	if me.Code != http.StatusOK || !strings.Contains(me.Body.String(), `"authenticated":false`) {
		t.Fatalf("disabled session status=%d body=%s", me.Code, me.Body.String())
	}
	memberLogin = authRequest(t, srv.Handler(), http.MethodPost, "/api/auth/login", map[string]string{"username": "managed", "password": "old-pass"}, nil, "192.0.2.22:1234")
	if memberLogin.Code != http.StatusUnauthorized {
		t.Fatalf("disabled login=%d", memberLogin.Code)
	}

	updated = authRequest(t, srv.Handler(), http.MethodPut, fmt.Sprintf("/api/users/%d", memberID), map[string]any{"username": "renamed", "enabled": true}, ownerCookie, "")
	if updated.Code != http.StatusOK {
		t.Fatalf("re-enable status=%d body=%s", updated.Code, updated.Body.String())
	}
	memberLogin = authRequest(t, srv.Handler(), http.MethodPost, "/api/auth/login", map[string]string{"username": "renamed", "password": "old-pass"}, nil, "192.0.2.23:1234")
	if memberLogin.Code != http.StatusOK {
		t.Fatalf("renamed login=%d body=%s", memberLogin.Code, memberLogin.Body.String())
	}
	memberCookie = memberLogin.Result().Cookies()[0]

	bad := authRequest(t, srv.Handler(), http.MethodPut, fmt.Sprintf("/api/users/%d", memberID), map[string]any{"username": "should-not-apply", "password": ""}, ownerCookie, "")
	if bad.Code != http.StatusBadRequest {
		t.Fatalf("empty password status=%d", bad.Code)
	}
	user, err := srv.mgr.Store().GetUser(ctx, memberID)
	if err != nil || user == nil || user.Username != "renamed" {
		t.Fatalf("invalid patch partially applied user=%+v err=%v", user, err)
	}

	passwordChange := authRequest(t, srv.Handler(), http.MethodPut, fmt.Sprintf("/api/users/%d/password", memberID), map[string]string{"password": "new-pass"}, ownerCookie, "")
	if passwordChange.Code != http.StatusOK {
		t.Fatalf("password update=%d body=%s", passwordChange.Code, passwordChange.Body.String())
	}
	me = authRequest(t, srv.Handler(), http.MethodGet, "/api/auth/me", nil, memberCookie, "")
	if me.Code != http.StatusOK || !strings.Contains(me.Body.String(), `"authenticated":false`) {
		t.Fatalf("password change did not revoke session: %s", me.Body.String())
	}
	memberLogin = authRequest(t, srv.Handler(), http.MethodPost, "/api/auth/login", map[string]string{"username": "renamed", "password": "new-pass"}, nil, "192.0.2.24:1234")
	if memberLogin.Code != http.StatusOK {
		t.Fatalf("new password login=%d", memberLogin.Code)
	}

	site := &model.Site{BaseURL: "https://example.com", Account: "managed", Status: "active"}
	if _, err := srv.mgr.Store().CreateSite(ctx, memberID, site); err != nil {
		t.Fatal(err)
	}
	deleted := authRequest(t, srv.Handler(), http.MethodDelete, fmt.Sprintf("/api/users/%d", memberID), map[string]any{}, ownerCookie, "")
	if deleted.Code != http.StatusOK {
		t.Fatalf("delete status=%d body=%s", deleted.Code, deleted.Body.String())
	}
	if got, err := srv.mgr.Store().GetUser(ctx, memberID); err != nil || got != nil {
		t.Fatalf("deleted user=%+v err=%v", got, err)
	}
	if sites, err := srv.mgr.Store().ListSites(ctx, memberID); err != nil || len(sites) != 0 {
		t.Fatalf("deleted user sites=%+v err=%v", sites, err)
	}

	for _, tc := range []struct {
		path string
		want int
	}{{"/api/users/1", http.StatusBadRequest}, {"/api/users/999999", http.StatusNotFound}} {
		resp := authRequest(t, srv.Handler(), http.MethodDelete, tc.path, map[string]any{}, ownerCookie, "")
		if resp.Code != tc.want {
			t.Fatalf("protected/missing delete %s status=%d want=%d", tc.path, resp.Code, tc.want)
		}
	}
	if _, err := time.Parse(time.RFC3339, createdBody.Data.CreatedAt); err != nil {
		t.Fatalf("created_at=%q err=%v", createdBody.Data.CreatedAt, err)
	}
}
