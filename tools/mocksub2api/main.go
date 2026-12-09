package main

import (
	"encoding/json"
	"fmt"
	"log"
	"net/http"
	"strconv"
	"sync"
	"time"
)

var (
	mu       sync.Mutex
	password = "subpass123"
)

func writeJSON(w http.ResponseWriter, v any) {
	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(v)
}

func ok(w http.ResponseWriter, data any) {
	writeJSON(w, map[string]any{"code": 0, "message": "success", "data": data})
}

func fail(w http.ResponseWriter, status int, msg string) {
	w.WriteHeader(status)
	writeJSON(w, map[string]any{"code": status, "message": msg})
}

func authed(r *http.Request) bool {
	return r.Header.Get("Authorization") == "Bearer sub-token"
}

func user() map[string]any {
	return map[string]any{"id": 7, "email": "sub@example.com", "username": "sub-user", "balance": 12.5}
}

func main() {
	mux := http.NewServeMux()
	mux.HandleFunc("/", func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/" {
			http.NotFound(w, r)
			return
		}
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		fmt.Fprint(w, `<html><head><title>Mock Sub2API · 订阅站</title></head><body>Mock Sub2API</body></html>`)
	})
	mux.HandleFunc("/api/status", func(w http.ResponseWriter, r *http.Request) {
		http.NotFound(w, r)
	})
	mux.HandleFunc("/api/v1/auth/login", func(w http.ResponseWriter, r *http.Request) {
		var body map[string]any
		_ = json.NewDecoder(r.Body).Decode(&body)
		mu.Lock()
		defer mu.Unlock()
		if body["email"] != "sub@example.com" || body["password"] != password {
			fail(w, 401, "邮箱或密码错误")
			return
		}
		ok(w, map[string]any{"access_token": "sub-token", "token_type": "Bearer", "user": user()})
	})
	mux.HandleFunc("/api/v1/user/profile", func(w http.ResponseWriter, r *http.Request) {
		if !authed(r) {
			fail(w, 401, "unauthorized")
			return
		}
		ok(w, user())
	})
	mux.HandleFunc("/api/v1/user/password", func(w http.ResponseWriter, r *http.Request) {
		if !authed(r) {
			fail(w, 401, "unauthorized")
			return
		}
		var body map[string]any
		_ = json.NewDecoder(r.Body).Decode(&body)
		mu.Lock()
		defer mu.Unlock()
		if body["old_password"] != password {
			fail(w, 400, "old password incorrect")
			return
		}
		if np, _ := body["new_password"].(string); np != "" {
			password = np
		}
		ok(w, map[string]any{"message": "ok"})
	})
	mux.HandleFunc("/api/v1/usage/dashboard/stats", func(w http.ResponseWriter, r *http.Request) {
		if !authed(r) {
			fail(w, 401, "unauthorized")
			return
		}
		ok(w, map[string]any{
			"today_actual_cost": 1.2, "today_cost": 1.5, "total_actual_cost": 30.0,
			"total_cost": 35.0, "total_requests": 100, "today_requests": 4,
		})
	})
	mux.HandleFunc("/api/v1/usage/dashboard/trend", func(w http.ResponseWriter, r *http.Request) {
		if !authed(r) {
			fail(w, 401, "unauthorized")
			return
		}
		var trend []map[string]any
		for i := 6; i >= 0; i-- {
			day := time.Now().AddDate(0, 0, -i).Format("2006-01-02")
			trend = append(trend, map[string]any{"date": day, "cost": 2.5, "actual_cost": 2.0, "requests": 3})
		}
		ok(w, map[string]any{"trend": trend})
	})
	mux.HandleFunc("/api/v1/usage", func(w http.ResponseWriter, r *http.Request) {
		if !authed(r) {
			fail(w, 401, "unauthorized")
			return
		}
		page, _ := strconv.Atoi(r.URL.Query().Get("page"))
		if page <= 0 {
			page = 1
		}
		size, _ := strconv.Atoi(r.URL.Query().Get("page_size"))
		if size <= 0 {
			size = 100
		}
		var items []map[string]any
		for i := 0; i < 5; i++ {
			items = append(items, map[string]any{
				"id": 100 + i, "created_at": time.Now().Add(-time.Duration(i) * time.Hour).Format(time.RFC3339),
				"model": "claude-sonnet-4", "actual_cost": 0.25, "total_cost": 0.3,
				"input_tokens": 1000, "output_tokens": 500, "request_id": fmt.Sprintf("subreq-%d", i),
			})
		}
		ok(w, map[string]any{"items": items, "total": len(items), "page": page, "page_size": size})
	})
	mux.HandleFunc("/api/v1/model-plaza", func(w http.ResponseWriter, r *http.Request) {
		// sub2api prices are USD per token (LiteLLM style). 3e-6 = $3/MTok.
		ok(w, map[string]any{"description": "mock", "groups": []map[string]any{{
			"id": 1, "name": "default", "rate_multiplier": 1.0,
			"models": []map[string]any{
				{"name": "claude-sonnet-4", "platform": "claude", "pricing": map[string]any{"input_price": 3e-6, "output_price": 15e-6}},
				{"name": "[Gemini]gemini-2.5-pro", "platform": "gemini", "pricing": map[string]any{"input_price": 1.25e-6, "output_price": 10e-6}},
				{"name": "gpt-image-1", "platform": "openai", "pricing": map[string]any{"per_request_price": 0.04}},
			},
		}}})
	})
	log.Printf("mock sub2api listening on http://127.0.0.1:18081")
	log.Fatal(http.ListenAndServe("127.0.0.1:18081", mux))
}
