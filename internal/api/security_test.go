package api

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"io"
	"net/http"
	"net/mail"
	"strings"
	"testing"
	"time"

	"relayhub/internal/secure"
)

func securityLogin(t *testing.T, s *Server, name, password string) *http.Cookie {
	t.Helper()
	r := authRequest(t, s.Handler(), "POST", "/api/auth/login", map[string]string{"username": name, "password": password}, nil, "")
	if r.Code != 200 {
		t.Fatalf("login: %d %s", r.Code, r.Body.String())
	}
	return r.Result().Cookies()[0]
}

func TestInitialPasswordGateAndSelfChange(t *testing.T) {
	s := newTestServerWithInitialPassword(t, true)
	password := testOwnerPassword(t, s)
	cookie := securityLogin(t, s, "admin", password)
	for _, enabled := range []bool{false, true} {
		cfg := s.mgr.Settings()
		cfg.MultiUserEnabled = enabled
		if err := s.mgr.SaveSettings(context.Background(), cfg); err != nil {
			t.Fatal(err)
		}
		for _, path := range []string{"/api/sites", "/api/settings", "/api/export", "/v1/chat/completions"} {
			r := authRequest(t, s.Handler(), "GET", path, nil, cookie, "")
			if r.Code != 403 {
				t.Fatalf("initial password gate %s: %d %s", path, r.Code, r.Body.String())
			}
			r = authRequest(t, s.Handler(), "GET", path, nil, nil, "")
			if r.Code != 401 {
				t.Fatalf("anonymous bootstrap %s: %d", path, r.Code)
			}
		}
	}
	for _, in := range []map[string]string{
		{"old_password": "wrong", "new_password": "replacement"},
		{"old_password": password, "new_password": password},
		{"new_password": "replacement"},
	} {
		r := authRequest(t, s.Handler(), "PUT", "/api/auth/password", in, cookie, "")
		if r.Code != 400 {
			t.Fatalf("invalid change: %d %s", r.Code, r.Body.String())
		}
	}
	r := authRequest(t, s.Handler(), "PUT", "/api/auth/password", map[string]string{"old_password": password, "new_password": "replacement"}, cookie, "")
	if r.Code != 200 {
		t.Fatalf("change: %d %s", r.Code, r.Body.String())
	}
	user, err := s.mgr.Store().GetUser(context.Background(), 1)
	if err != nil || user.MustChangePassword || !secure.CheckPassword(user.PasswordHash, "replacement") {
		t.Fatalf("flag/hash: %+v %v", user, err)
	}
	r = authRequest(t, s.Handler(), "GET", "/api/sites", nil, cookie, "")
	if r.Code != 401 {
		t.Fatalf("old session survived: %d", r.Code)
	}
	cookie = securityLogin(t, s, "admin", "replacement")
	if r = authRequest(t, s.Handler(), "GET", "/api/sites", nil, cookie, ""); r.Code != 200 {
		t.Fatalf("new session: %d", r.Code)
	}
}

func TestMemberCannotMutateGlobalsAndRulesReload(t *testing.T) {
	s := newTestServer(t)
	ctx := context.Background()
	cfg := s.mgr.Settings()
	cfg.MultiUserEnabled = true
	if err := s.mgr.SaveSettings(ctx, cfg); err != nil {
		t.Fatal(err)
	}
	hash, err := secure.HashPassword("member-pass")
	if err != nil {
		t.Fatal(err)
	}
	id, err := s.mgr.Store().CreateUser(ctx, "member", hash, "member")
	if err != nil {
		t.Fatal(err)
	}
	member := securityLogin(t, s, "member", "member-pass")
	owner := securityLogin(t, s, "admin", testOwnerPassword(t, s))
	scoped, err := s.mgr.ForUser(ctx, id)
	if err != nil {
		t.Fatal(err)
	}
	for _, tc := range []struct {
		method, path string
		body         any
	}{
		{"POST", "/api/settings/multi-user", map[string]bool{"enabled": false}},
		{"PUT", "/api/settings", map[string]bool{"multi_user_enabled": false}},
		{"PUT", "/api/settings", map[string]string{"telemetry_endpoint": "http://example.invalid"}},
		{"PUT", "/api/settings", map[string]bool{"telemetry_enabled": !cfg.TelemetryEnabled}},
		{"PUT", "/api/rules", map[string]string{"json": "{}"}},
		{"POST", "/api/telemetry/toggle", map[string]bool{"enabled": true}},
		{"POST", "/api/telemetry/reset-id", map[string]string{}},
	} {
		r := authRequest(t, s.Handler(), tc.method, tc.path, tc.body, member, "")
		if r.Code != 403 {
			t.Fatalf("member %s: %d %s", tc.path, r.Code, r.Body.String())
		}
	}
	if !s.mgr.Settings().MultiUserEnabled {
		t.Fatal("member disabled multi-user")
	}
	r := authRequest(t, s.Handler(), "PUT", "/api/settings", map[string]int{"request_timeout": 32}, member, "")
	if r.Code != 200 {
		t.Fatalf("member ordinary settings: %d %s", r.Code, r.Body.String())
	}
	rules := `{"example.com":{"enabled":true,"adapter":"newapi","self_path":"/new-self"}}`
	r = authRequest(t, s.Handler(), "PUT", "/api/rules", map[string]string{"json": rules}, owner, "")
	if r.Code != 200 {
		t.Fatalf("rules: %d %s", r.Code, r.Body.String())
	}
	if s.mgr.Rules().Match("example.com").SelfPath != "/new-self" || scoped.Rules().Match("example.com").SelfPath != "/new-self" {
		t.Fatal("rules diverged between managers")
	}
	// A member can change only their own password, and must supply the old one.
	r = authRequest(t, s.Handler(), "PUT", "/api/auth/password", map[string]string{"old_password": "member-pass", "new_password": "member-new"}, member, "")
	if r.Code != 200 {
		t.Fatalf("member self password: %d %s", r.Code, r.Body.String())
	}
	securityLogin(t, s, "member", "member-new")
}

func TestSMTPTestAndAnonymousPasswordReset(t *testing.T) {
	s := newTestServer(t)
	ctx := context.Background()
	host, port, messages := registrationSMTP(t)
	cfg := s.mgr.Settings()
	cfg.MultiUserEnabled = true
	cfg.SMTPEnabled = true
	cfg.SMTPHost, cfg.SMTPPort, cfg.SMTPFrom, cfg.SMTPTLSMode = host, port, "from@example.com", "plain"
	if err := s.mgr.SaveSettings(ctx, cfg); err != nil {
		t.Fatal(err)
	}
	owner := securityLogin(t, s, "admin", testOwnerPassword(t, s))
	r := authRequest(t, s.Handler(), "POST", "/api/notification/test", map[string]string{"email": "test@example.com"}, owner, "")
	if r.Code != 200 {
		t.Fatalf("smtp test: %d %s", r.Code, r.Body.String())
	}
	select {
	case <-messages:
	case <-time.After(time.Second):
		t.Fatal("SMTP test did not send")
	}
	r = authRequest(t, s.Handler(), "PUT", "/api/settings", map[string]string{"smtp_tls_mode": "startls"}, owner, "")
	if r.Code != 400 || s.mgr.Settings().SMTPTLSMode != "plain" {
		t.Fatalf("TLS typo saved: %d %s", r.Code, r.Body.String())
	}
	// A plain test server has no STARTTLS: surface the actual protocol failure.
	cfg.SMTPTLSMode = "starttls"
	if err := s.mgr.SaveSettings(ctx, cfg); err != nil {
		t.Fatal(err)
	}
	r = authRequest(t, s.Handler(), "POST", "/api/notification/test", map[string]string{}, owner, "")
	if r.Code != 502 || !strings.Contains(r.Body.String(), "SMTP 测试发送失败") {
		t.Fatalf("SMTP failure hidden: %d %s", r.Code, r.Body.String())
	}
	cfg.SMTPTLSMode = "plain"
	if err := s.mgr.SaveSettings(ctx, cfg); err != nil {
		t.Fatal(err)
	}
	now := time.Now()
	if err := s.mgr.Store().CreateRegistrationChallenge(ctx, "register-reset", "reset@example.com", "REGISTER", "ip", now); err != nil {
		t.Fatal(err)
	}
	hash, err := secure.HashPassword("old-password")
	if err != nil {
		t.Fatal(err)
	}
	id, err := s.mgr.Store().RegisterUser(ctx, "register-reset", "reset@example.com", "REGISTER", "reset-user", hash, "ip", now)
	if err != nil {
		t.Fatal(err)
	}
	member := securityLogin(t, s, "reset-user", "old-password")
	// Reset uses the stable registration identity after notification unbinding.
	if err := s.mgr.Store().UnbindNotify(ctx, id, "email", now); err != nil {
		t.Fatal(err)
	}
	r = authRequest(t, s.Handler(), "POST", "/api/auth/password/reset/code", map[string]string{"email": "reset@example.com"}, nil, "")
	if r.Code != 200 {
		t.Fatalf("reset code: %d %s", r.Code, r.Body.String())
	}
	var result struct {
		Data struct {
			ID string `json:"id"`
		}
	}
	if err := json.Unmarshal(r.Body.Bytes(), &result); err != nil {
		t.Fatal(err)
	}
	var raw string
	select {
	case raw = <-messages:
	case <-time.After(time.Second):
		t.Fatal("reset mail absent")
	}
	mailMsg, err := mail.ReadMessage(strings.NewReader(raw))
	if err != nil {
		t.Fatal(err)
	}
	body, err := io.ReadAll(base64.NewDecoder(base64.StdEncoding, mailMsg.Body))
	if err != nil {
		t.Fatal(err)
	}
	code := strings.TrimSpace(strings.Split(strings.Split(string(body), "：")[1], "\n")[0])
	input := map[string]string{"id": result.Data.ID, "email": "reset@example.com", "code": "WRONG", "password": "new-password"}
	r = authRequest(t, s.Handler(), "POST", "/api/auth/password/reset", input, nil, "")
	if r.Code != 400 {
		t.Fatalf("wrong code: %d", r.Code)
	}
	input["code"] = code
	r = authRequest(t, s.Handler(), "POST", "/api/auth/password/reset", input, nil, "")
	if r.Code != 200 {
		t.Fatalf("reset: %d %s (code %q)", r.Code, r.Body.String(), code)
	}
	r = authRequest(t, s.Handler(), "GET", "/api/sites", nil, member, "")
	if r.Code != 401 {
		t.Fatalf("reset left old session valid: %d", r.Code)
	}
	securityLogin(t, s, "reset-user", "new-password")
	r = authRequest(t, s.Handler(), "POST", "/api/auth/password/reset", input, nil, "different-ip:1234")
	if r.Code != 400 {
		t.Fatalf("reset replay: %d", r.Code)
	}
}
