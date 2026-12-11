package main

import (
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestBasicAuthRejectsInvalidConfiguration(t *testing.T) {
	next := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { t.Fatal("unprotected handler invoked") })
	for _, credential := range []string{"user", ":pass", "user:", " :pass", "user:  ", "  ", ":"} {
		t.Run(credential, func(t *testing.T) {
			handler, err := basicAuth(credential, next)
			if err == nil || handler != nil {
				t.Fatal("invalid credentials must fail closed")
			}
		})
	}
}

func TestBasicAuthProtectsWholeHandler(t *testing.T) {
	next := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { w.WriteHeader(http.StatusNoContent) })
	handler, err := basicAuth("user:pass:with:colons", next)
	if err != nil {
		t.Fatal(err)
	}
	for _, tc := range []struct {
		user, pass string
		status     int
	}{
		{"", "", http.StatusUnauthorized}, {"user", "wrong", http.StatusUnauthorized},
		{"wrong", "pass:with:colons", http.StatusUnauthorized}, {"user", "pass:with:colons", http.StatusNoContent},
	} {
		req := httptest.NewRequest(http.MethodGet, "/api/health", nil)
		if tc.user != "" {
			req.SetBasicAuth(tc.user, tc.pass)
		}
		rec := httptest.NewRecorder()
		handler.ServeHTTP(rec, req)
		if rec.Code != tc.status {
			t.Fatalf("status=%d want=%d", rec.Code, tc.status)
		}
		if tc.status == http.StatusUnauthorized && rec.Header().Get("WWW-Authenticate") == "" {
			t.Fatal("missing challenge")
		}
	}
	disabled, err := basicAuth("", next)
	if err != nil {
		t.Fatal(err)
	}
	rec := httptest.NewRecorder()
	disabled.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/", nil))
	if rec.Code != http.StatusNoContent {
		t.Fatal("empty configuration should permit local use")
	}
}
