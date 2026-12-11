package api

import (
	"bufio"
	"context"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/http/httptest"
	"net/mail"
	"net/textproto"
	"strconv"
	"strings"
	"testing"
	"time"
)

// Exercise the public handler through the real SMTP encoder and transport.
func registrationSMTP(t *testing.T) (string, int, <-chan string) {
	t.Helper()
	listener, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = listener.Close() })
	messages := make(chan string, 8)
	go func() {
		for {
			conn, err := listener.Accept()
			if err != nil {
				return
			}
			func() {
				defer conn.Close()
				_ = conn.SetDeadline(time.Now().Add(5 * time.Second))
				reader := textproto.NewReader(bufio.NewReader(conn))
				_, _ = fmt.Fprint(conn, "220 test SMTP\r\n")
				for {
					line, err := reader.ReadLine()
					if err != nil {
						return
					}
					switch {
					case strings.HasPrefix(line, "EHLO"), strings.HasPrefix(line, "HELO"):
						_, _ = fmt.Fprint(conn, "250 test\r\n")
					case strings.HasPrefix(line, "MAIL FROM:"), strings.HasPrefix(line, "RCPT TO:"):
						_, _ = fmt.Fprint(conn, "250 OK\r\n")
					case line == "DATA":
						_, _ = fmt.Fprint(conn, "354 data\r\n")
						raw, err := reader.ReadDotBytes()
						if err != nil {
							return
						}
						messages <- string(raw)
						_, _ = fmt.Fprint(conn, "250 accepted\r\n")
					case line == "QUIT":
						_, _ = fmt.Fprint(conn, "221 bye\r\n")
						return
					default:
						return
					}
				}
			}()
		}
	}()
	host, port, _ := net.SplitHostPort(listener.Addr().String())
	number, _ := strconv.Atoi(port)
	return host, number, messages
}

func TestAnonymousRegistrationFlow(t *testing.T) {
	srv := newTestServer(t)
	host, port, messages := registrationSMTP(t)
	cfg := srv.mgr.Settings()
	cfg.MultiUserEnabled = true
	cfg.NotifyEnabled = false // Registration mail is independent of usage alerts.
	cfg.SMTPEnabled = true
	cfg.SMTPHost, cfg.SMTPPort, cfg.SMTPFrom, cfg.SMTPTLSMode = host, port, "from@example.com", "plain"
	if err := srv.mgr.SaveSettings(context.Background(), cfg); err != nil {
		t.Fatal(err)
	}
	h := srv.Handler()
	request := func(path string, body any) *httptest.ResponseRecorder {
		return authRequest(t, h, http.MethodPost, path, body, nil, "192.0.2.100:1234")
	}
	denied := authRequest(t, h, http.MethodGet, "/api/users", nil, nil, "")
	if denied.Code != http.StatusUnauthorized {
		t.Fatalf("users exposed: %d", denied.Code)
	}
	resp := request("/api/auth/register/code", map[string]string{"email": " USER@EXAMPLE.COM "})
	if resp.Code != http.StatusOK {
		t.Fatalf("issue status=%d body=%s", resp.Code, resp.Body.String())
	}
	var challenge struct {
		Data struct {
			ID        string `json:"id"`
			ExpiresAt int64  `json:"expires_at"`
		}
	}
	if err := json.Unmarshal(resp.Body.Bytes(), &challenge); err != nil {
		t.Fatal(err)
	}
	if challenge.Data.ID == "" || challenge.Data.ExpiresAt <= time.Now().Unix() || strings.Contains(resp.Body.String(), `"code"`) {
		t.Fatalf("challenge: %s", resp.Body.String())
	}
	var raw string
	select {
	case raw = <-messages:
	case <-time.After(5 * time.Second):
		t.Fatal("no registration mail")
	}
	message, err := mail.ReadMessage(strings.NewReader(raw))
	if err != nil {
		t.Fatal(err)
	}
	text, err := io.ReadAll(base64.NewDecoder(base64.StdEncoding, message.Body))
	if err != nil {
		t.Fatal(err)
	}
	code := strings.Split(strings.Split(string(text), "：")[1], "\n")[0]
	body := map[string]any{"id": challenge.Data.ID, "email": "user@example.com", "code": "WRONG", "username": "member", "password": "password", "role": "owner", "enabled": false}
	resp = request("/api/auth/register", body)
	if resp.Code != http.StatusBadRequest {
		t.Fatalf("wrong code: %d %s", resp.Code, resp.Body.String())
	}
	if count, err := srv.mgr.Store().CountUsers(context.Background()); err != nil || count != 1 {
		t.Fatalf("partial user count=%d err=%v", count, err)
	}
	body["code"] = code
	resp = request("/api/auth/register", body)
	if resp.Code != http.StatusOK || strings.Contains(resp.Body.String(), "password_hash") {
		t.Fatalf("register: %d %s", resp.Code, resp.Body.String())
	}
	user, err := srv.mgr.Store().GetUserByUsername(context.Background(), "member")
	if err != nil || user == nil || user.Role != "member" || !user.Enabled {
		t.Fatalf("user=%+v err=%v", user, err)
	}
	resp = request("/api/auth/register", body)
	if resp.Code != http.StatusBadRequest {
		t.Fatalf("replay: %d %s", resp.Code, resp.Body.String())
	}
	resp = request("/api/auth/login", map[string]string{"username": "member", "password": "password"})
	if resp.Code != http.StatusOK || len(resp.Result().Cookies()) != 1 {
		t.Fatalf("login: %d %s", resp.Code, resp.Body.String())
	}
	me := authRequest(t, h, http.MethodGet, "/api/auth/me", nil, resp.Result().Cookies()[0], "")
	if me.Code != http.StatusOK || !strings.Contains(me.Body.String(), `"authenticated":true`) {
		t.Fatalf("me: %d %s", me.Code, me.Body.String())
	}
	// Only exact registration routes bypass the session guard.
	resp = request("/api/auth/register/anything", map[string]string{})
	if resp.Code != http.StatusUnauthorized {
		t.Fatalf("broad auth bypass: %d", resp.Code)
	}
}

func TestRegistrationValidationAndAvailability(t *testing.T) {
	srv := newTestServer(t)
	for _, path := range []string{"/api/auth/register/code", "/api/auth/register"} {
		resp := authRequest(t, srv.Handler(), http.MethodPost, path, map[string]string{}, nil, "")
		if resp.Code != http.StatusForbidden {
			t.Fatalf("disabled %s: %d %s", path, resp.Code, resp.Body.String())
		}
	}
	cfg := srv.mgr.Settings()
	cfg.MultiUserEnabled, cfg.SMTPEnabled = true, true
	cfg.SMTPHost, cfg.SMTPFrom = "127.0.0.1", "from@example.com"
	if err := srv.mgr.SaveSettings(context.Background(), cfg); err != nil {
		t.Fatal(err)
	}
	for _, email := range []string{"", "invalid", "Name <user@example.com>", "user@example.com\r\nBcc: x@example.com"} {
		resp := authRequest(t, srv.Handler(), http.MethodPost, "/api/auth/register/code", map[string]string{"email": email}, nil, "")
		if resp.Code != http.StatusBadRequest {
			t.Fatalf("email=%q: %d %s", email, resp.Code, resp.Body.String())
		}
	}
	for _, body := range []string{"{", `{} {}`, `{"email":123}`} {
		req := httptest.NewRequest(http.MethodPost, "/api/auth/register/code", strings.NewReader(body))
		req.Header.Set("Content-Type", "application/json")
		rec := httptest.NewRecorder()
		srv.Handler().ServeHTTP(rec, req)
		if rec.Code != http.StatusBadRequest {
			t.Fatalf("malformed: %d", rec.Code)
		}
	}
}
