package main

import (
	"crypto/subtle"
	"errors"
	"net/http"
	"strings"
)

// basicAuth 为整个 HTTP 服务加一层 Basic Auth。
//
// 凭据来自环境变量 RELAYHUB_AUTH，格式 "user:pass"。
// 仅空字符串禁用认证；任何非法配置均返回错误。
// 使用 subtle.ConstantTimeCompare 避免时序侧信道。
func basicAuth(credential string, next http.Handler) (http.Handler, error) {
	if credential == "" {
		return next, nil
	}
	user, pass, ok := strings.Cut(credential, ":")
	if !ok || strings.TrimSpace(user) == "" || strings.TrimSpace(pass) == "" {
		return nil, errors.New("RELAYHUB_AUTH 必须为非空用户名和密码，格式 user:pass")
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
	}), nil
}
