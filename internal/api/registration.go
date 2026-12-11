package api

import (
	"errors"
	"net/http"

	"relayhub/internal/service"
	"relayhub/internal/store"
)

func (s *Server) handleRegistrationCode(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Email string `json:"email"`
	}
	if err := decodeBody(r, &in); err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}
	challenge, err := s.mgr.CreateRegistrationChallenge(r.Context(), in.Email, clientIP(r))
	if err != nil {
		writeRegistrationError(w, err)
		return
	}
	writeOK(w, challenge)
}

func (s *Server) handleAuthRegister(w http.ResponseWriter, r *http.Request) {
	var in struct {
		ID       string `json:"id"`
		Email    string `json:"email"`
		Code     string `json:"code"`
		Username string `json:"username"`
		Password string `json:"password"`
	}
	if err := decodeBody(r, &in); err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}
	user, err := s.mgr.RegisterUser(r.Context(), in.ID, in.Email, in.Code, in.Username, in.Password, clientIP(r))
	if err != nil {
		writeRegistrationError(w, err)
		return
	}
	writeOK(w, user)
}

func writeRegistrationError(w http.ResponseWriter, err error) {
	writeAccountError(w, err, "注册失败")
}

func writeAccountError(w http.ResponseWriter, err error, fallback string) {
	switch {
	case errors.Is(err, service.ErrRegistrationUnavailable), errors.Is(err, service.ErrPasswordResetUnavailable):
		writeError(w, http.StatusForbidden, err.Error())
	case errors.Is(err, service.ErrRegistrationInput):
		writeError(w, http.StatusBadRequest, err.Error())
	case errors.Is(err, store.ErrRegistrationCode):
		writeError(w, http.StatusBadRequest, store.ErrRegistrationCode.Error())
	case errors.Is(err, store.ErrBindingRate):
		w.Header().Set("Retry-After", "60")
		writeError(w, http.StatusTooManyRequests, store.ErrBindingRate.Error())
	case errors.Is(err, store.ErrRegistrationConflict):
		writeError(w, http.StatusConflict, store.ErrRegistrationConflict.Error())
	case errors.Is(err, service.ErrNotifyTransport):
		writeError(w, http.StatusBadGateway, service.ErrNotifyTransport.Error())
	default:
		writeError(w, http.StatusInternalServerError, fallback)
	}
}
