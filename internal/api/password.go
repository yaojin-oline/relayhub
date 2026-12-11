package api

import (
	"net/http"

	"relayhub/internal/secure"
	"relayhub/internal/store"
)

func (s *Server) handleSelfPassword(w http.ResponseWriter, r *http.Request) {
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
		OldPassword string `json:"old_password"`
		NewPassword string `json:"new_password"`
	}
	if err := decodeBody(r, &in); err != nil {
		writeError(w, 400, err.Error())
		return
	}
	if !secure.CheckPassword(user.PasswordHash, in.OldPassword) {
		writeError(w, 400, "旧密码错误")
		return
	}
	if in.NewPassword == "" || in.NewPassword == in.OldPassword {
		writeError(w, 400, "新密码不能为空或与旧密码相同")
		return
	}
	hash, err := secure.HashPassword(in.NewPassword)
	if err != nil {
		writeError(w, 400, "密码格式无效")
		return
	}
	// Recheck inside the write transaction to reject concurrent password changes.
	err = s.mgr.Store().WithTx(r.Context(), func(tx store.Store) error {
		current, err := tx.GetUser(r.Context(), user.ID)
		if err != nil {
			return err
		}
		if current == nil || !current.Enabled || current.PasswordHash != user.PasswordHash {
			return store.ErrRegistrationCode
		}
		return tx.UpdateUserPassword(r.Context(), user.ID, hash)
	})
	if err != nil {
		writeError(w, 409, "密码已变更或更新失败，请重新登录")
		return
	}
	writeOK(w, map[string]bool{"changed": true, "reauthenticate": true})
}

func (s *Server) handlePasswordResetCode(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Email string `json:"email"`
	}
	if err := decodeBody(r, &in); err != nil {
		writeError(w, 400, err.Error())
		return
	}
	challenge, err := s.mgr.CreatePasswordResetChallenge(r.Context(), in.Email, clientIP(r))
	if err != nil {
		writeAccountError(w, err, "重置密码失败")
		return
	}
	writeOK(w, challenge)
}

func (s *Server) handlePasswordReset(w http.ResponseWriter, r *http.Request) {
	var in struct {
		ID       string `json:"id"`
		Email    string `json:"email"`
		Code     string `json:"code"`
		Password string `json:"password"`
	}
	if err := decodeBody(r, &in); err != nil {
		writeError(w, 400, err.Error())
		return
	}
	if err := s.mgr.ResetPassword(r.Context(), in.ID, in.Email, in.Code, in.Password, clientIP(r)); err != nil {
		writeAccountError(w, err, "重置密码失败")
		return
	}
	writeOK(w, map[string]bool{"changed": true, "reauthenticate": true})
}
