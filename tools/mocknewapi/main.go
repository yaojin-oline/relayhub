package main

import (
	"encoding/json"
	"fmt"
	"log"
	"math/rand"
	"net/http"
	"os"
	"strconv"
	"strings"
	"sync"
	"time"
)

type logItem struct {
	ID               int64  `json:"id"`
	CreatedAt        int64  `json:"created_at"`
	Type             int    `json:"type"`
	ModelName        string `json:"model_name"`
	Quota            int64  `json:"quota"`
	PromptTokens     int64  `json:"prompt_tokens"`
	CompletionTokens int64  `json:"completion_tokens"`
	TokenName        string `json:"token_name"`
	RequestID        string `json:"request_id"`
}

var (
	mu             sync.Mutex
	password       = "oldpass123"
	checkedIn      bool
	quota          = int64(5_000_000)
	usedQuota      = int64(12_000_000)
	requestCnt     = int64(432)
	logs           []logItem
	securityProofs = map[string]bool{}
	proofSeq       int64
	// MOCK_LEGACY=1 simulates an older fork without /api/verify step-up.
	stepUpRequired = os.Getenv("MOCK_LEGACY") != "1"
)

func initLogs() {
	r := rand.New(rand.NewSource(42))
	models := []string{"[Claude]claude-sonnet-4", "gpt-4o", "[OpenAI]gpt-4.1", "gemini-2.5-pro"}
	now := time.Now()
	id := int64(1)
	for d := 13; d >= 0; d-- {
		day := now.AddDate(0, 0, -d)
		count := 2 + r.Intn(5)
		if d < 3 {
			count += 2
		}
		for i := 0; i < count; i++ {
			model := models[r.Intn(len(models))]
			q := int64(20_000 + r.Intn(280_000))
			ts := time.Date(day.Year(), day.Month(), day.Day(), 9+r.Intn(12), r.Intn(60), 0, 0, time.Local).Unix()
			logs = append(logs, logItem{
				ID: id, CreatedAt: ts, Type: 2, ModelName: model, Quota: q,
				PromptTokens: int64(100 + r.Intn(3000)), CompletionTokens: int64(50 + r.Intn(1500)),
				TokenName: "default", RequestID: fmt.Sprintf("req_%d", id),
			})
			id++
		}
	}
}

func writeJSON(w http.ResponseWriter, v any) {
	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(v)
}

func asString(v any) string {
	s, _ := v.(string)
	return s
}

func ok(w http.ResponseWriter, data any) {
	writeJSON(w, map[string]any{"success": true, "message": "", "data": data})
}

func fail(w http.ResponseWriter, msg string) {
	writeJSON(w, map[string]any{"success": false, "message": msg})
}

func authed(r *http.Request) bool {
	if c, err := r.Cookie("session"); err == nil && c.Value == "test-session" {
		return true
	}
	return strings.HasPrefix(r.Header.Get("Authorization"), "Bearer test-token")
}

func userData() map[string]any {
	return map[string]any{
		"id": 1, "username": "demo@example.com", "display_name": "Demo 用户",
		"email": "demo@example.com", "group": "default", "quota": quota,
		"used_quota": usedQuota, "request_count": requestCnt, "role": 1,
	}
}

func main() {
	initLogs()
	mux := http.NewServeMux()
	mux.HandleFunc("/", func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/" {
			http.NotFound(w, r)
			return
		}
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		fmt.Fprint(w, `<html><head><title>Mock Relay · 测试中转站</title><link rel="icon" href="/favicon.ico"></head><body>Mock Relay</body></html>`)
	})
	mux.HandleFunc("/favicon.ico", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "image/svg+xml")
		fmt.Fprint(w, `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="#123"/><circle cx="32" cy="32" r="16" fill="#78f2c2"/></svg>`)
	})
	mux.HandleFunc("/api/status", func(w http.ResponseWriter, r *http.Request) {
		ok(w, map[string]any{
			"version": "mock-1.0", "system_name": "Mock Relay · 测试中转站", "logo": "/favicon.ico",
			"quota_per_unit": 500000, "checkin_enabled": true, "password_login_enabled": true,
			"password_login_encryption_enabled": false, "turnstile_check": false,
		})
	})
	mux.HandleFunc("/api/user/login", func(w http.ResponseWriter, r *http.Request) {
		var body map[string]any
		_ = json.NewDecoder(r.Body).Decode(&body)
		mu.Lock()
		defer mu.Unlock()
		if body["username"] != "demo@example.com" || body["password"] != password {
			fail(w, "用户名或密码错误")
			return
		}
		http.SetCookie(w, &http.Cookie{Name: "session", Value: "test-session", Path: "/"})
		ok(w, map[string]any{"access_token": "test-token", "token_type": "Bearer", "user": userData()})
	})
	mux.HandleFunc("/api/verify/methods", func(w http.ResponseWriter, r *http.Request) {
		if !authed(r) {
			w.WriteHeader(http.StatusUnauthorized)
			writeJSON(w, map[string]any{"success": false, "message": "Unauthorized"})
			return
		}
		if !stepUpRequired {
			http.NotFound(w, r)
			return
		}
		if r.URL.Query().Get("scope") != "account.password.change" {
			writeJSON(w, map[string]any{"success": false, "code": "SECURITY_ACTION_FORBIDDEN", "message": "unsupported scope"})
			return
		}
		ok(w, map[string]any{
			"scope":                       "account.password.change",
			"methods":                     []map[string]any{{"method": "password", "available": true}},
			"password_encryption_enabled": false,
		})
	})
	mux.HandleFunc("/api/verify", func(w http.ResponseWriter, r *http.Request) {
		if !authed(r) {
			w.WriteHeader(http.StatusUnauthorized)
			writeJSON(w, map[string]any{"success": false, "message": "Unauthorized"})
			return
		}
		var body map[string]any
		_ = json.NewDecoder(r.Body).Decode(&body)
		mu.Lock()
		defer mu.Unlock()
		if asString(body["method"]) != "password" || asString(body["scope"]) != "account.password.change" {
			writeJSON(w, map[string]any{"success": false, "code": "SECURITY_PROOF_METHOD_MISMATCH", "message": "verification method not allowed"})
			return
		}
		if asString(body["password"]) != password {
			writeJSON(w, map[string]any{"success": false, "code": "SECURITY_VERIFICATION_FAILED", "message": "Verification failed. Please try again."})
			return
		}
		proofSeq++
		token := fmt.Sprintf("proof-%d", proofSeq)
		securityProofs[token] = true
		ok(w, map[string]any{
			"proof_token": token, "expires_at": time.Now().Add(5 * time.Minute).Unix(),
			"method": "password", "scope": "account.password.change",
		})
	})
	mux.HandleFunc("/api/user/self", func(w http.ResponseWriter, r *http.Request) {
		if !authed(r) {
			w.WriteHeader(http.StatusUnauthorized)
			writeJSON(w, map[string]any{"success": false, "message": "Unauthorized"})
			return
		}
		mu.Lock()
		defer mu.Unlock()
		if r.Method == http.MethodPut {
			if stepUpRequired {
				proof := r.Header.Get("X-Security-Proof")
				if proof == "" || !securityProofs[proof] {
					writeJSON(w, map[string]any{"success": false, "code": "SECURITY_PROOF_REQUIRED", "message": "Additional verification required"})
					return
				}
				delete(securityProofs, proof)
			}
			var body map[string]any
			_ = json.NewDecoder(r.Body).Decode(&body)
			if old, _ := body["original_password"].(string); old != password {
				fail(w, "原密码错误")
				return
			}
			if np, _ := body["password"].(string); np != "" {
				password = np
			}
			ok(w, map[string]any{})
			return
		}
		ok(w, userData())
	})
	mux.HandleFunc("/api/user/checkin", func(w http.ResponseWriter, r *http.Request) {
		if !authed(r) {
			w.WriteHeader(http.StatusUnauthorized)
			return
		}
		mu.Lock()
		defer mu.Unlock()
		if r.Method == http.MethodPost {
			checkedIn = true
			quota += 100000
			ok(w, map[string]any{"quota_awarded": 100000, "checkin_date": time.Now().Format("2006-01-02")})
			return
		}
		ok(w, map[string]any{"enabled": true, "min_quota": 1000, "max_quota": 200000,
			"stats": map[string]any{"checked_in_today": checkedIn, "total_checkins": 8, "total_quota": 800000}})
	})
	mux.HandleFunc("/api/pricing", func(w http.ResponseWriter, r *http.Request) {
		ok(w, []map[string]any{
			{"model_name": "[Claude]claude-sonnet-4", "quota_type": 0, "model_ratio": 3, "completion_ratio": 5, "enable_groups": []string{"default"}},
			{"model_name": "gpt-4o", "quota_type": 0, "model_ratio": 2.5, "completion_ratio": 4, "enable_groups": []string{"default"}},
			{"model_name": "[OpenAI]gpt-4.1", "quota_type": 0, "model_ratio": 1.8, "completion_ratio": 4, "enable_groups": []string{"default"}},
			{"model_name": "gemini-2.5-pro", "quota_type": 0, "model_ratio": 1.25, "completion_ratio": 8, "enable_groups": []string{"default"}},
			{"model_name": "dall-e-3", "quota_type": 1, "model_price": 0.04, "completion_ratio": 1, "enable_groups": []string{"default"}},
		})
		_ = r
	})
	mux.HandleFunc("/api/log/self/stat", func(w http.ResponseWriter, r *http.Request) {
		if !authed(r) {
			w.WriteHeader(http.StatusUnauthorized)
			return
		}
		start, _ := strconv.ParseInt(r.URL.Query().Get("start_timestamp"), 10, 64)
		end, _ := strconv.ParseInt(r.URL.Query().Get("end_timestamp"), 10, 64)
		mu.Lock()
		var sum int64
		for _, l := range logs {
			if l.CreatedAt >= start && l.CreatedAt <= end {
				sum += l.Quota
			}
		}
		mu.Unlock()
		ok(w, map[string]any{"quota": sum, "rpm": 3, "tpm": 1200})
	})
	mux.HandleFunc("/api/log/self", func(w http.ResponseWriter, r *http.Request) {
		if !authed(r) {
			w.WriteHeader(http.StatusUnauthorized)
			return
		}
		page, _ := strconv.Atoi(r.URL.Query().Get("p"))
		if page <= 0 {
			page = 1
		}
		size, _ := strconv.Atoi(r.URL.Query().Get("page_size"))
		if size <= 0 {
			size = 100
		}
		start, _ := strconv.ParseInt(r.URL.Query().Get("start_timestamp"), 10, 64)
		end, _ := strconv.ParseInt(r.URL.Query().Get("end_timestamp"), 10, 64)
		mu.Lock()
		var filtered []logItem
		for _, l := range logs {
			if l.CreatedAt >= start && l.CreatedAt <= end {
				filtered = append(filtered, l)
			}
		}
		mu.Unlock()
		total := len(filtered)
		begin := (page - 1) * size
		if begin > total {
			begin = total
		}
		finish := begin + size
		if finish > total {
			finish = total
		}
		ok(w, map[string]any{"items": filtered[begin:finish], "total": total, "page": page, "page_size": size})
	})
	log.Printf("mock new-api listening on http://127.0.0.1:18080")
	log.Fatal(http.ListenAndServe("127.0.0.1:18080", mux))
}
