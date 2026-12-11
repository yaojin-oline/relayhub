package api

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func authRequest(t *testing.T, h http.Handler, method, path string, body any, cookie *http.Cookie, remoteAddr string) *httptest.ResponseRecorder {
	t.Helper()
	var req *http.Request
	if body == nil {
		req = httptest.NewRequest(method, path, nil)
	} else {
		req = jsonRequest(t, method, path, body)
	}
	if cookie != nil {
		req.AddCookie(cookie)
	}
	if remoteAddr != "" {
		req.RemoteAddr = remoteAddr
	}
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	return rec
}

func jsonRequest(t *testing.T, method, path string, body any) *http.Request {
	t.Helper()
	data, err := json.Marshal(body)
	if err != nil {
		t.Fatal(err)
	}
	req := httptest.NewRequest(method, path, strings.NewReader(string(data)))
	req.Header.Set("Content-Type", "application/json")
	return req
}

func testOwnerPassword(t *testing.T, srv *Server) string {
	t.Helper()
	password, err := os.ReadFile(filepath.Join(srv.dataDir, "initial_password.txt"))
	if err != nil {
		t.Fatal(err)
	}
	return string(password)
}

func TestAuthLoginMeAndLogout(t *testing.T) {
	srv := newTestServer(t)
	password := testOwnerPassword(t, srv)
	resp := authRequest(t, srv.Handler(), http.MethodPost, "/api/auth/login", map[string]string{"username": "admin", "password": password}, nil, "192.0.2.10:1234")
	if resp.Code != http.StatusOK {
		t.Fatalf("login status=%d body=%s", resp.Code, resp.Body.String())
	}
	cookies := resp.Result().Cookies()
	if len(cookies) != 1 {
		t.Fatalf("login cookies=%d", len(cookies))
	}
	cookie := cookies[0]
	if len(cookie.Value) != 64 || time.Until(cookie.Expires) < sessionLifetime-time.Minute || strings.Contains(resp.Body.String(), "password_hash") {
		t.Fatal("invalid session token, expiry or public user")
	}
	if id, err := srv.mgr.Store().GetAuthSession(context.Background(), sessionID(cookie.Value)); err != nil || id != 1 {
		t.Fatalf("hashed token session id=%d err=%v", id, err)
	}
	if id, err := srv.mgr.Store().GetAuthSession(context.Background(), cookie.Value); err != nil || id != 0 {
		t.Fatal("raw token persisted as session ID", err)
	}
	if cookie.Name != sessionCookieName || !cookie.HttpOnly || cookie.SameSite != http.SameSiteLaxMode || cookie.Path != "/" || cookie.MaxAge != int(sessionLifetime.Seconds()) {
		t.Fatalf("unexpected cookie: %+v", cookie)
	}
	me := authRequest(t, srv.Handler(), http.MethodGet, "/api/auth/me", nil, cookie, "")
	var envelope struct {
		Data struct {
			Authenticated bool `json:"authenticated"`
			User          struct {
				ID       int64  `json:"id"`
				Username string `json:"username"`
			} `json:"user"`
		} `json:"data"`
	}
	if err := json.Unmarshal(me.Body.Bytes(), &envelope); err != nil || !envelope.Data.Authenticated || envelope.Data.User.ID != 1 || envelope.Data.User.Username != "admin" {
		t.Fatalf("me status=%d data=%+v err=%v", me.Code, envelope.Data, err)
	}
	logout := authRequest(t, srv.Handler(), http.MethodPost, "/api/auth/logout", nil, cookie, "")
	if logout.Code != http.StatusOK || len(logout.Result().Cookies()) != 1 || logout.Result().Cookies()[0].MaxAge >= 0 {
		t.Fatalf("logout status=%d cookie=%+v", logout.Code, logout.Result().Cookies())
	}
	me = authRequest(t, srv.Handler(), http.MethodGet, "/api/auth/me", nil, cookie, "")
	if me.Code != http.StatusOK || !strings.Contains(me.Body.String(), `"authenticated":false`) {
		t.Fatalf("logged-out session remains valid: status=%d body=%s", me.Code, me.Body.String())
	}
}

func TestAuthInvalidPasswordAndIPLock(t *testing.T) {
	srv := newTestServer(t)
	for i := 0; i < 5; i++ {
		resp := authRequest(t, srv.Handler(), http.MethodPost, "/api/auth/login", map[string]string{"username": "admin", "password": "incorrect"}, nil, "192.0.2.11:1234")
		if resp.Code != http.StatusUnauthorized {
			t.Fatalf("attempt %d status=%d", i+1, resp.Code)
		}
	}
	resp := authRequest(t, srv.Handler(), http.MethodPost, "/api/auth/login", map[string]string{"username": "admin", "password": testOwnerPassword(t, srv)}, nil, "192.0.2.11:5678")
	if resp.Code != http.StatusUnauthorized || !strings.Contains(resp.Body.String(), "锁定") {
		t.Fatalf("locked login status=%d body=%s", resp.Code, resp.Body.String())
	}

	// A different IP remains usable, and the blocked IP is released after its deadline.
	resp = authRequest(t, srv.Handler(), http.MethodPost, "/api/auth/login", map[string]string{"username": "admin", "password": testOwnerPassword(t, srv)}, nil, "192.0.2.15:1234")
	if resp.Code != http.StatusOK {
		t.Fatalf("unrelated IP locked: %d", resp.Code)
	}
	srv.loginMu.Lock()
	failure := srv.loginFailures["192.0.2.11"]
	if time.Until(failure.lockedUntil) < 55*time.Second || time.Until(failure.lockedUntil) > time.Minute {
		t.Error("lock duration is not 60 seconds")
	}
	failure.lockedUntil = time.Now().Add(-time.Second)
	srv.loginFailures["192.0.2.11"] = failure
	srv.loginMu.Unlock()
	resp = authRequest(t, srv.Handler(), http.MethodPost, "/api/auth/login", map[string]string{"username": "admin", "password": testOwnerPassword(t, srv)}, nil, "192.0.2.11:9999")
	if resp.Code != http.StatusOK {
		t.Fatalf("lock did not expire: %d", resp.Code)
	}
}

func TestAuthExpiredSession(t *testing.T) {
	srv := newTestServer(t)
	ctx := context.Background()
	token := strings.Repeat("ab", 32)
	if err := srv.mgr.Store().CreateAuthSession(ctx, sessionID(token), 1, time.Now().Add(-2*time.Hour).UTC().Format(time.RFC3339), time.Now().Add(-time.Hour).UTC().Format(time.RFC3339), "test", "192.0.2.12"); err != nil {
		t.Fatal(err)
	}
	cookie := &http.Cookie{Name: sessionCookieName, Value: token}
	resp := authRequest(t, srv.Handler(), http.MethodGet, "/api/auth/me", nil, cookie, "")
	if resp.Code != http.StatusOK || !strings.Contains(resp.Body.String(), `"authenticated":false`) {
		t.Fatalf("expired me status=%d body=%s", resp.Code, resp.Body.String())
	}
}

func TestAuthGuardDefaultOffAndEnabled(t *testing.T) {
	srv := newTestServer(t)
	resp := authRequest(t, srv.Handler(), http.MethodGet, "/api/sites", nil, nil, "")
	if resp.Code != http.StatusOK {
		t.Fatalf("default-off API access status=%d body=%s", resp.Code, resp.Body.String())
	}
	settings := srv.mgr.Settings()
	settings.MultiUserEnabled = true
	if err := srv.mgr.SaveSettings(context.Background(), settings); err != nil {
		t.Fatal(err)
	}
	resp = authRequest(t, srv.Handler(), http.MethodGet, "/api/sites", nil, nil, "")
	if resp.Code != http.StatusUnauthorized {
		t.Fatalf("enabled API access status=%d body=%s", resp.Code, resp.Body.String())
	}
	me := authRequest(t, srv.Handler(), http.MethodGet, "/api/auth/me", nil, nil, "")
	if me.Code != http.StatusOK || !strings.Contains(me.Body.String(), `"authenticated":false`) {
		t.Fatalf("unauthenticated me status=%d body=%s", me.Code, me.Body.String())
	}
}

func TestMultiUserCannotBeDisabledWithoutLogin(t *testing.T) {
	srv := newTestServer(t)
	settings := srv.mgr.Settings()
	settings.MultiUserEnabled = true
	if err := srv.mgr.SaveSettings(context.Background(), settings); err != nil {
		t.Fatal(err)
	}
	resp := authRequest(t, srv.Handler(), http.MethodPost, "/api/settings/multi-user", map[string]bool{"enabled": false}, nil, "")
	if resp.Code != http.StatusUnauthorized || !srv.mgr.Settings().MultiUserEnabled {
		t.Fatalf("disable without login status=%d settings=%+v", resp.Code, srv.mgr.Settings())
	}
	password := testOwnerPassword(t, srv)
	login := authRequest(t, srv.Handler(), http.MethodPost, "/api/auth/login", map[string]string{"username": "admin", "password": password}, nil, "192.0.2.13:1234")
	if login.Code != http.StatusOK {
		t.Fatalf("login status=%d", login.Code)
	}
	resp = authRequest(t, srv.Handler(), http.MethodPost, "/api/settings/multi-user", map[string]bool{"enabled": false}, login.Result().Cookies()[0], "")
	if resp.Code != http.StatusOK || srv.mgr.Settings().MultiUserEnabled {
		t.Fatalf("authenticated disable status=%d settings=%+v body=%s", resp.Code, srv.mgr.Settings(), resp.Body.String())
	}
	// The flag is persisted in the existing settings store and survives reload.
	persisted, err := srv.mgr.Store().GetSettings(context.Background(), 1)
	if err != nil || persisted.MultiUserEnabled {
		t.Fatalf("multi-user setting persistence: enabled=%v err=%v", persisted.MultiUserEnabled, err)
	}
}

func TestLoginSentinelPasswordCannotAuthenticate(t *testing.T) {
	srv := newTestServer(t)
	if _, err := srv.mgr.Store().CreateUser(context.Background(), "disabled", "!", "member"); err != nil {
		t.Fatal(err)
	}
	resp := authRequest(t, srv.Handler(), http.MethodPost, "/api/auth/login", map[string]string{"username": "disabled", "password": "!"}, nil, "192.0.2.14:1234")
	if resp.Code != http.StatusUnauthorized || len(resp.Result().Cookies()) != 0 {
		t.Fatalf("sentinel login status=%d", resp.Code)
	}
}

func TestAuthGuardPassesEveryAPIWhenDisabled(t *testing.T) {
	srv := newTestServer(t)
	called := 0
	guard := srv.authGuard(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		called++
		if _, ok := UserIDFromContext(r.Context()); ok {
			t.Error("disabled guard injected a user")
		}
		w.WriteHeader(http.StatusNoContent)
	}))
	for _, path := range []string{"/api/sites", "/api/settings", "/api/notifications/bind", "/api/export", "/api/unknown"} {
		// A malformed cookie must also be ignored in legacy mode.
		rec := authRequest(t, guard, http.MethodPost, path, nil, &http.Cookie{Name: sessionCookieName, Value: "invalid"}, "")
		if rec.Code != http.StatusNoContent {
			t.Fatalf("disabled guard blocked %s: %d", path, rec.Code)
		}
	}
	if called != 5 {
		t.Fatalf("handler calls=%d", called)
	}
}

func TestAuthGuardContextAndWhitelist(t *testing.T) {
	srv := newTestServer(t)
	ctx := context.Background()
	settings := srv.mgr.Settings()
	settings.MultiUserEnabled = true
	if err := srv.mgr.SaveSettings(ctx, settings); err != nil {
		t.Fatal(err)
	}
	token := strings.Repeat("cd", 32)
	if err := srv.mgr.Store().CreateAuthSession(ctx, sessionID(token), 1, time.Now().UTC().Format(time.RFC3339), time.Now().Add(time.Hour).UTC().Format(time.RFC3339), "", ""); err != nil {
		t.Fatal(err)
	}
	guard := srv.authGuard(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/api/sites" {
			if id, ok := UserIDFromContext(r.Context()); !ok || id != 1 {
				t.Errorf("user context=(%d,%v)", id, ok)
			}
		}
		w.WriteHeader(http.StatusNoContent)
	}))
	if rec := authRequest(t, guard, http.MethodGet, "/api/sites", nil, &http.Cookie{Name: sessionCookieName, Value: token}, ""); rec.Code != http.StatusNoContent {
		t.Fatalf("session access status=%d", rec.Code)
	}
	for _, path := range []string{"/api/auth/login", "/api/auth/me", "/", "/index.html", "/static/app.js", "/favicon.ico", "/v1/chat/completions"} {
		if rec := authRequest(t, guard, http.MethodGet, path, nil, nil, ""); rec.Code != http.StatusNoContent {
			t.Errorf("whitelisted %s status=%d", path, rec.Code)
		}
	}
}

func TestMultiUserEnableAndSettingsCompatibility(t *testing.T) {
	srv := newTestServer(t)
	resp := authRequest(t, srv.Handler(), http.MethodPut, "/api/settings", map[string]any{"request_timeout": 31}, nil, "")
	if resp.Code != http.StatusOK || srv.mgr.Settings().MultiUserEnabled {
		t.Fatalf("legacy settings status=%d", resp.Code)
	}
	login := authRequest(t, srv.Handler(), http.MethodPost, "/api/auth/login", map[string]string{"username": "admin", "password": testOwnerPassword(t, srv)}, nil, "")
	resp = authRequest(t, srv.Handler(), http.MethodPost, "/api/settings/multi-user", map[string]bool{"enabled": true}, login.Result().Cookies()[0], "")
	if resp.Code != http.StatusOK || !strings.Contains(resp.Body.String(), `"multi_user_enabled":true`) {
		t.Fatalf("enable status=%d body=%s", resp.Code, resp.Body.String())
	}
	if err := srv.mgr.ReloadSettings(context.Background()); err != nil {
		t.Fatal(err)
	}
	if !srv.mgr.Settings().MultiUserEnabled {
		t.Fatal("enabled setting not persisted")
	}
	resp = authRequest(t, srv.Handler(), http.MethodPut, "/api/settings", map[string]bool{"multi_user_enabled": false}, nil, "")
	if resp.Code != http.StatusUnauthorized || !srv.mgr.Settings().MultiUserEnabled {
		t.Fatalf("unauthenticated settings disabled multi-user: %d", resp.Code)
	}
}
