package api

import (
	"database/sql"
	"errors"
	"net/http"
	"strconv"
	"strings"

	"relayhub/internal/model"
	"relayhub/internal/secure"
	"relayhub/internal/store"
)

func (s *Server) requireOwner(w http.ResponseWriter, r *http.Request) (*model.User, bool) {
	user, err := s.sessionUser(r)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "读取登录状态失败")
		return nil, false
	}
	if user == nil {
		writeError(w, http.StatusUnauthorized, "请先登录")
		return nil, false
	}
	if user.Role != "owner" {
		writeError(w, http.StatusForbidden, "只有管理员可以管理用户")
		return nil, false
	}
	return user, true
}

func parseUserID(r *http.Request) (int64, bool) {
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
	return id, err == nil && id > 0
}

func validUsername(username string) bool {
	return username != "" && len(username) <= 64 && !strings.ContainsAny(username, "\r\n\t")
}

func validRole(role string) bool { return role == "owner" || role == "member" }

func (s *Server) handleUsersList(w http.ResponseWriter, r *http.Request) {
	if _, ok := s.requireOwner(w, r); !ok {
		return
	}
	users, err := s.mgr.Store().ListUsers(r.Context())
	if err != nil {
		writeError(w, http.StatusInternalServerError, "读取用户失败")
		return
	}
	writeOK(w, users)
}

func (s *Server) handleUserCreate(w http.ResponseWriter, r *http.Request) {
	if _, ok := s.requireOwner(w, r); !ok {
		return
	}
	var in struct {
		Username string `json:"username"`
		Password string `json:"password"`
		Role     string `json:"role"`
		Enabled  *bool  `json:"enabled"`
	}
	if err := decodeBody(r, &in); err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}
	in.Username = strings.TrimSpace(in.Username)
	if !validUsername(in.Username) {
		writeError(w, http.StatusBadRequest, "用户名不能为空且不能超过 64 个字符")
		return
	}
	if in.Password == "" {
		writeError(w, http.StatusBadRequest, "密码不能为空")
		return
	}
	if in.Role == "" {
		in.Role = "member"
	}
	if !validRole(in.Role) {
		writeError(w, http.StatusBadRequest, "角色必须为 owner 或 member")
		return
	}
	hash, err := secure.HashPassword(in.Password)
	if err != nil {
		writeError(w, http.StatusBadRequest, "密码格式无效")
		return
	}
	var id int64
	enabled := in.Enabled == nil || *in.Enabled
	err = s.mgr.Store().WithTx(r.Context(), func(tx store.Store) error {
		var err error
		id, err = tx.CreateUser(r.Context(), in.Username, hash, in.Role)
		if err != nil {
			return err
		}
		if !enabled {
			return tx.UpdateUser(r.Context(), id, in.Username, in.Role, false)
		}
		return nil
	})
	if err != nil {
		writeUserStoreError(w, err, "创建用户失败")
		return
	}
	user, err := s.mgr.Store().GetUser(r.Context(), id)
	if err != nil || user == nil {
		writeError(w, http.StatusInternalServerError, "读取新用户失败")
		return
	}
	writeOK(w, user)
}

func (s *Server) handleUserUpdate(w http.ResponseWriter, r *http.Request) {
	actor, ok := s.requireOwner(w, r)
	if !ok {
		return
	}
	id, ok := parseUserID(r)
	if !ok {
		writeError(w, http.StatusBadRequest, "用户 ID 无效")
		return
	}
	current, err := s.mgr.Store().GetUser(r.Context(), id)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "读取用户失败")
		return
	}
	if current == nil {
		writeError(w, http.StatusNotFound, "用户不存在")
		return
	}
	var in struct {
		Username *string `json:"username"`
		Role     *string `json:"role"`
		Password *string `json:"password"`
		Enabled  *bool   `json:"enabled"`
	}
	if err := decodeBody(r, &in); err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}
	username, role, enabled := current.Username, current.Role, current.Enabled
	if in.Username != nil {
		username = strings.TrimSpace(*in.Username)
		if !validUsername(username) {
			writeError(w, http.StatusBadRequest, "用户名不能为空且不能超过 64 个字符")
			return
		}
	}
	if in.Role != nil {
		role = *in.Role
		if !validRole(role) {
			writeError(w, http.StatusBadRequest, "角色必须为 owner 或 member")
			return
		}
	}
	if in.Enabled != nil {
		enabled = *in.Enabled
	}
	if actor.ID == id && (role != "owner" || !enabled) {
		writeError(w, http.StatusBadRequest, "不能降级或停用当前管理员")
		return
	}
	if id == 1 && (role != "owner" || !enabled) {
		writeError(w, http.StatusBadRequest, "不能降级或停用初始管理员")
		return
	}
	var passwordHash string
	if in.Password != nil {
		if *in.Password == "" {
			writeError(w, http.StatusBadRequest, "密码不能为空")
			return
		}
		passwordHash, err = secure.HashPassword(*in.Password)
		if err != nil {
			writeError(w, http.StatusBadRequest, "密码格式无效")
			return
		}
	}
	err = s.mgr.Store().WithTx(r.Context(), func(tx store.Store) error {
		if err := tx.UpdateUser(r.Context(), id, username, role, enabled); err != nil {
			return err
		}
		if in.Password != nil {
			return tx.UpdateUserPassword(r.Context(), id, passwordHash)
		}
		return nil
	})
	if err != nil {
		writeUserStoreError(w, err, "更新用户失败")
		return
	}
	user, err := s.mgr.Store().GetUser(r.Context(), id)
	if err != nil || user == nil {
		writeError(w, http.StatusInternalServerError, "读取用户失败")
		return
	}
	writeOK(w, user)
}

func (s *Server) handleUserPassword(w http.ResponseWriter, r *http.Request) {
	if _, ok := s.requireOwner(w, r); !ok {
		return
	}
	id, ok := parseUserID(r)
	if !ok {
		writeError(w, http.StatusBadRequest, "用户 ID 无效")
		return
	}
	var in struct {
		Password string `json:"password"`
	}
	if err := decodeBody(r, &in); err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}
	if in.Password == "" {
		writeError(w, http.StatusBadRequest, "密码不能为空")
		return
	}
	hash, err := secure.HashPassword(in.Password)
	if err != nil {
		writeError(w, http.StatusBadRequest, "密码格式无效")
		return
	}
	if err := s.mgr.Store().UpdateUserPassword(r.Context(), id, hash); err != nil {
		writeUserStoreError(w, err, "更新密码失败")
		return
	}
	user, err := s.mgr.Store().GetUser(r.Context(), id)
	if err != nil || user == nil {
		writeError(w, http.StatusInternalServerError, "读取用户失败")
		return
	}
	writeOK(w, user)
}

func (s *Server) handleUserDelete(w http.ResponseWriter, r *http.Request) {
	actor, ok := s.requireOwner(w, r)
	if !ok {
		return
	}
	id, ok := parseUserID(r)
	if !ok {
		writeError(w, http.StatusBadRequest, "用户 ID 无效")
		return
	}
	if actor.ID == id || id == 1 {
		writeError(w, http.StatusBadRequest, "不能删除当前或初始管理员")
		return
	}
	user, err := s.mgr.Store().GetUser(r.Context(), id)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "读取用户失败")
		return
	}
	if user == nil {
		writeError(w, http.StatusNotFound, "用户不存在")
		return
	}
	if err := s.mgr.Store().DeleteUser(r.Context(), id); err != nil {
		writeUserStoreError(w, err, "删除用户失败")
		return
	}
	writeOK(w, map[string]any{"deleted": id})
}

func writeUserStoreError(w http.ResponseWriter, err error, fallback string) {
	if errors.Is(err, sql.ErrNoRows) {
		writeError(w, http.StatusNotFound, "用户不存在")
		return
	}
	lower := strings.ToLower(err.Error())
	if strings.Contains(lower, "unique") || strings.Contains(lower, "duplicate") {
		writeError(w, http.StatusConflict, "用户名已存在")
		return
	}
	writeError(w, http.StatusInternalServerError, fallback)
}
