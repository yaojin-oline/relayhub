package api

import (
	"context"
	"net/http"

	"relayhub/internal/service"
)

type managerContextKey struct{}

func requestUserID(ctx context.Context) int64 {
	if userID, ok := UserIDFromContext(ctx); ok && userID > 0 {
		return userID
	}
	return 1
}

func (s *Server) manager(r *http.Request) *service.Manager {
	if mgr, ok := r.Context().Value(managerContextKey{}).(*service.Manager); ok {
		return mgr
	}
	return s.mgr
}

func (s *Server) scopeManager(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		userID := requestUserID(r.Context())
		if userID == 1 || s.mgr == nil {
			next.ServeHTTP(w, r)
			return
		}
		mgr, err := s.mgr.ForUser(r.Context(), userID)
		if err != nil {
			writeError(w, http.StatusInternalServerError, "读取用户设置失败")
			return
		}
		ctx := context.WithValue(r.Context(), managerContextKey{}, mgr)
		next.ServeHTTP(w, r.WithContext(ctx))
	})
}
