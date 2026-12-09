package main

import (
	"crypto/subtle"
	"net/http"
	"strings"
)

// basicAuth 为整个 HTTP 服务加一层 Basic Auth。
//
// 凭据来自环境变量 RELAYHUB_AUTH，格式 "user:pass"。
// 为空或格式不合法时不启用（便于纯本机使用）。
// 使用 subtle.ConstantTimeCompare 避免时序侧信道。
func basicAuth(credential string, next http.Handler) http.Handler {
	credential = strings.TrimSpace(credential)
	if credential == "" {
		return next
	}
	user, pass, ok := strings.Cut(credential, ":")
	if !ok || strings.TrimSpace(user) == "" || pass == "" {
		return next
	}

	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		gotUser, gotPass, hasAuth := r.BasicAuth()
		userOK := subtle.ConstantTimeCompare([]byte(gotUser), []byte(user)) == 1
		passOK := subtle.ConstantTimeCompare([]byte(gotPass), []byte(pass)) == 1
		if !hasAuth || !userOK || !passOK {
			w.Header().Set("WWW-Authenticate", `Basic realm="RelayHub", charset="UTF-8"`)
			w.Header().Set("Cache-Control", "no-store")
			http.Error(w, "需要登录", http.StatusUnauthorized)
			return
		}
		next.ServeHTTP(w, r)
	})
}
