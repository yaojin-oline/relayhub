package api

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"net"
	"net/http"
	"strings"
	"time"

	"relayhub/internal/model"
	"relayhub/internal/secure"
)

const sessionCookieName = "rh_session"
const sessionLifetime = 7 * 24 * time.Hour

type userIDContextKey struct{}

func UserIDFromContext(ctx context.Context) (int64, bool) {
	id, ok := ctx.Value(userIDContextKey{}).(int64)
	return id, ok
}

func sessionID(token string) string {
	hash := sha256.Sum256([]byte(token))
	return hex.EncodeToString(hash[:16])
}

func sessionToken(r *http.Request) string {
	cookie, err := r.Cookie(sessionCookieName)
	if err != nil || len(cookie.Value) != 64 {
		return ""
	}
	if _, err := hex.DecodeString(cookie.Value); err != nil {
		return ""
	}
	return cookie.Value
}

func (s *Server) sessionUser(r *http.Request) (*model.User, error) {
	token := sessionToken(r)
	if token == "" {
		return nil, nil
	}
	id, err := s.mgr.Store().GetAuthSession(r.Context(), sessionID(token))
	if err != nil || id == 0 {
		return nil, err
	}
	user, err := s.mgr.Store().GetUser(r.Context(), id)
	if err != nil || user == nil || !user.Enabled {
		return nil, err
	}
	return user, nil
}

func (s *Server) requireSession(w http.ResponseWriter, r *http.Request) bool {
	user, err := s.sessionUser(r)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "读取登录状态失败")
		return false
	}
	if user == nil {
		writeError(w, http.StatusUnauthorized, "请先登录")
		return false
	}
	return true
}

func (s *Server) authGuard(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if s.mgr == nil {
			next.ServeHTTP(w, r)
			return
		}
		path := r.URL.Path
		publicAuth := path == "/api/auth/login" || path == "/api/auth/me" || path == "/api/auth/logout" || path == "/api/auth/password/reset/code" || path == "/api/auth/password/reset"
		protected := strings.HasPrefix(path, "/api/") || strings.HasPrefix(path, "/v1/")
		var user *model.User
		if protected && !publicAuth {
			owner, err := s.mgr.Store().GetUser(r.Context(), 1)
			if err != nil {
				writeError(w, 500, "读取初始密码状态失败")
				return
			}
			user, err = s.sessionUser(r)
			if err != nil {
				writeError(w, 500, "读取登录状态失败")
				return
			}
			if (owner != nil && owner.MustChangePassword) || (user != nil && user.MustChangePassword) {
				if user == nil {
					writeError(w, 401, "请先登录并修改初始密码")
					return
				}
				if path != "/api/auth/password" || r.Method != http.MethodPut {
					writeError(w, 403, "请先修改初始密码")
					return
				}
				ctx := context.WithValue(r.Context(), userIDContextKey{}, user.ID)
				next.ServeHTTP(w, r.WithContext(ctx))
				return
			}
		}
		if !s.mgr.Settings().MultiUserEnabled {
			next.ServeHTTP(w, r)
			return
		}
		if publicAuth || path == "/api/auth/register" || path == "/api/auth/register/code" || path == "/" || path == "/index.html" || path == "/favicon.ico" || strings.HasPrefix(path, "/static/") || strings.HasPrefix(path, "/v1/") || !strings.HasPrefix(path, "/api/") {
			next.ServeHTTP(w, r)
			return
		}
		if user == nil {
			writeError(w, http.StatusUnauthorized, "请先登录")
			return
		}
		ctx := context.WithValue(r.Context(), userIDContextKey{}, user.ID)
		next.ServeHTTP(w, r.WithContext(ctx))
	})
}

type loginFailure struct {
	count       int
	lockedUntil time.Time
}

func clientIP(r *http.Request) string {
	// Forwarded headers are client-controlled unless a trusted proxy is configured.
	ip, _, err := net.SplitHostPort(r.RemoteAddr)
	if err == nil {
		return ip
	}
	return r.RemoteAddr
}

func (s *Server) loginLocked(ip string, now time.Time) bool {
	s.loginMu.Lock()
	defer s.loginMu.Unlock()
	failure := s.loginFailures[ip]
	if !failure.lockedUntil.IsZero() && !now.Before(failure.lockedUntil) {
		delete(s.loginFailures, ip)
		return false
	}
	return now.Before(failure.lockedUntil)
}

func (s *Server) recordLoginFailure(ip string, now time.Time) {
	s.loginMu.Lock()
	defer s.loginMu.Unlock()
	if s.loginFailures == nil {
		s.loginFailures = make(map[string]loginFailure)
	}
	failure := s.loginFailures[ip]
	failure.count++
	if failure.count == 5 {
		failure.lockedUntil = now.Add(time.Minute)
	}
	s.loginFailures[ip] = failure
}

func (s *Server) handleAuthLogin(w http.ResponseWriter, r *http.Request) {
	ip := clientIP(r)
	if s.loginLocked(ip, time.Now()) {
		writeError(w, http.StatusUnauthorized, "登录已锁定，请在 60 秒后重试")
		return
	}
	var in struct {
		Username string `json:"username"`
		Password string `json:"password"`
	}
	if err := decodeBody(r, &in); err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}
	user, err := s.mgr.Store().GetUserByUsername(r.Context(), in.Username)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "读取用户失败")
		return
	}
	if user == nil || !user.Enabled || !secure.CheckPassword(user.PasswordHash, in.Password) {
		s.recordLoginFailure(ip, time.Now())
		writeError(w, http.StatusUnauthorized, "用户名或密码错误")
		return
	}
	// A concurrent failed login may have locked this IP during password verification.
	if s.loginLocked(ip, time.Now()) {
		writeError(w, http.StatusUnauthorized, "登录已锁定，请在 60 秒后重试")
		return
	}
	random := make([]byte, 32)
	if _, err := rand.Read(random); err != nil {
		writeError(w, http.StatusInternalServerError, "生成会话失败")
		return
	}
	token := hex.EncodeToString(random)
	now := time.Now().UTC()
	expires := now.Add(sessionLifetime)
	if err := s.mgr.Store().CreateAuthSession(r.Context(), sessionID(token), user.ID, now.Format(time.RFC3339), expires.Format(time.RFC3339), r.UserAgent(), ip); err != nil {
		writeError(w, http.StatusInternalServerError, "保存会话失败")
		return
	}
	s.loginMu.Lock()
	delete(s.loginFailures, ip)
	s.loginMu.Unlock()
	http.SetCookie(w, &http.Cookie{
		Name: sessionCookieName, Value: token, Path: "/", HttpOnly: true,
		SameSite: http.SameSiteLaxMode, Expires: expires, MaxAge: int(sessionLifetime.Seconds()),
	})
	writeOK(w, map[string]any{"authenticated": true, "user": user})
}

func (s *Server) handleAuthLogout(w http.ResponseWriter, r *http.Request) {
	if token := sessionToken(r); token != "" {
		if err := s.mgr.Store().DeleteAuthSession(r.Context(), sessionID(token)); err != nil {
			writeError(w, http.StatusInternalServerError, "退出登录失败")
			return
		}
	}
	http.SetCookie(w, &http.Cookie{
		Name: sessionCookieName, Value: "", Path: "/", HttpOnly: true,
		SameSite: http.SameSiteLaxMode, Expires: time.Unix(1, 0), MaxAge: -1,
	})
	writeOK(w, map[string]bool{"authenticated": false})
}

func (s *Server) handleAuthMe(w http.ResponseWriter, r *http.Request) {
	user, err := s.sessionUser(r)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "读取登录状态失败")
		return
	}
	if user == nil {
		writeOK(w, map[string]bool{"authenticated": false})
		return
	}
	writeOK(w, map[string]any{"authenticated": true, "user": user})
}

func (s *Server) handleMultiUserToggle(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Enabled *bool `json:"enabled"`
	}
	if err := decodeBody(r, &in); err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}
	if in.Enabled == nil {
		writeError(w, http.StatusBadRequest, "缺少 enabled")
		return
	}
	if _, ok := s.requireOwner(w, r); !ok {
		return
	}
	settings := s.mgr.Settings()
	settings.MultiUserEnabled = *in.Enabled
	if err := s.mgr.SaveSettings(r.Context(), settings); err != nil {
		writeError(w, http.StatusInternalServerError, "保存设置失败")
		return
	}
	writeOK(w, s.publicSettings(r))
}
