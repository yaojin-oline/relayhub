package api

import (
	"encoding/json"
	"net/http"
	"strings"
	"time"
)

func (s *Server) notificationRoutes(mux *http.ServeMux) {
	mux.HandleFunc("POST /api/notification/test", s.handleNotificationTest)
	mux.HandleFunc("POST /api/notifications/bind", s.handleNotifyBind)
	mux.HandleFunc("POST /api/notifications/verify", s.handleNotifyVerify)
	mux.HandleFunc("GET /api/notifications/bindings", s.handleNotifyBindings)
	mux.HandleFunc("DELETE /api/notifications/bindings/{channel}", s.handleNotifyUnbind)
}
func (s *Server) handleNotifyBind(w http.ResponseWriter, r *http.Request) {
	var in struct{ Channel, Address string }
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		writeError(w, 400, "请求格式错误")
		return
	}
	ch, err := s.manager(r).CreateNotifyBinding(r.Context(), strings.ToLower(strings.TrimSpace(in.Channel)), strings.TrimSpace(in.Address))
	if err != nil {
		writeError(w, 400, err.Error())
		return
	}
	writeOK(w, ch)
}
func (s *Server) handleNotifyVerify(w http.ResponseWriter, r *http.Request) {
	var in struct{ ID, Code string }
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		writeError(w, 400, "请求格式错误")
		return
	}
	if err := s.manager(r).VerifyNotifyEmail(r.Context(), in.ID, in.Code); err != nil {
		writeError(w, 400, err.Error())
		return
	}
	writeOK(w, map[string]any{"verified": true})
}
func (s *Server) handleNotifyBindings(w http.ResponseWriter, r *http.Request) {
	b, err := s.mgr.Store().NotifyBindings(r.Context(), requestUserID(r.Context()))
	if err != nil {
		writeError(w, 500, "读取绑定失败")
		return
	}
	writeOK(w, b)
}
func (s *Server) handleNotifyUnbind(w http.ResponseWriter, r *http.Request) {
	if err := s.mgr.Store().UnbindNotify(r.Context(), requestUserID(r.Context()), r.PathValue("channel"), time.Now()); err != nil {
		writeError(w, 500, "解绑失败")
		return
	}
	writeOK(w, map[string]bool{"ok": true})
}

func (s *Server) handleNotificationTest(w http.ResponseWriter, r *http.Request) {
	user, err := s.sessionUser(r)
	if err != nil {
		writeError(w, 500, "读取登录状态失败")
		return
	}
	if user == nil {
		writeError(w, 401, "请先登录")
		return
	}
	var in struct {
		Email string `json:"email"`
	}
	if err := decodeBody(r, &in); err != nil {
		writeError(w, 400, err.Error())
		return
	}
	mgr, err := s.mgr.ForUser(r.Context(), user.ID)
	if err != nil {
		writeError(w, 500, "读取用户配置失败")
		return
	}
	if err := mgr.TestSMTP(r.Context(), strings.TrimSpace(in.Email)); err != nil {
		writeError(w, 502, err.Error())
		return
	}
	writeOK(w, map[string]bool{"sent": true})
}
