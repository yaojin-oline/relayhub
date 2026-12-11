package service

import (
	"context"
	"errors"
	"fmt"
	"net/mail"
	"strings"
	"time"

	"relayhub/internal/model"
	"relayhub/internal/secure"
)

var ErrRegistrationUnavailable = errors.New("请先开启多用户模式并配置启用 SMTP 邮件渠道")
var ErrRegistrationInput = errors.New("注册信息无效")

func registrationEmail(email string) (string, error) {
	email = strings.ToLower(strings.TrimSpace(email))
	a, err := mail.ParseAddress(email)
	if err != nil || a.Address != email || len(email) > 254 || strings.ContainsAny(email, "\r\n") {
		return "", fmt.Errorf("邮箱格式无效: %w", ErrRegistrationInput)
	}
	return email, nil
}

func (m *Manager) registrationAvailable() bool {
	s := m.Settings()
	return s.MultiUserEnabled && s.SMTPEnabled && s.SMTPHost != "" && s.SMTPFrom != ""
}

// CreateRegistrationChallenge uses the instance SMTP configuration; it does not
// require a logged-in user or the business-notification master switch.
func (m *Manager) CreateRegistrationChallenge(ctx context.Context, email, ip string) (NotifyChallenge, error) {
	if !m.registrationAvailable() {
		return NotifyChallenge{}, ErrRegistrationUnavailable
	}
	email, err := registrationEmail(email)
	if err != nil {
		return NotifyChallenge{}, err
	}
	id, err := randomNotifyCode()
	if err != nil {
		return NotifyChallenge{}, err
	}
	code, err := randomNotifyCode()
	if err != nil {
		return NotifyChallenge{}, err
	}
	now := m.notifications.now()
	if err := m.store.CreateRegistrationChallenge(ctx, id, email, code, ip, now); err != nil {
		return NotifyChallenge{}, err
	}
	s := m.Settings()
	msg := NotifyMessage{
		Subject: "联枢 · RelayHub 注册验证",
		Text:    fmt.Sprintf("注册验证码：%s\n有效期 10 分钟。请提交此验证码完成注册。\n如非本人操作请忽略。", code),
	}
	msg.Delivery.Channel, msg.Delivery.Address = "email", email
	sendCtx, cancel := context.WithTimeout(ctx, time.Duration(s.SMTPTimeoutSeconds)*time.Second)
	defer cancel()
	if err := m.notifications.makeNotifier("email", s).Send(sendCtx, msg); err != nil {
		// A disconnected caller must not leave a deliverable challenge active.
		cleanupCtx, cleanupCancel := context.WithTimeout(context.WithoutCancel(ctx), 5*time.Second)
		defer cleanupCancel()
		if revokeErr := m.store.RevokeRegistrationChallenge(cleanupCtx, id); revokeErr != nil {
			return NotifyChallenge{}, errors.Join(ErrNotifyTransport, revokeErr)
		}
		return NotifyChallenge{}, ErrNotifyTransport
	}
	return NotifyChallenge{ID: id, ExpiresAt: now.Add(10 * time.Minute).Unix()}, nil
}

func (m *Manager) RegisterUser(ctx context.Context, id, email, code, username, password, ip string) (*model.User, error) {
	if !m.registrationAvailable() {
		return nil, ErrRegistrationUnavailable
	}
	email, err := registrationEmail(email)
	if err != nil {
		return nil, err
	}
	username = strings.TrimSpace(username)
	id, code = strings.TrimSpace(id), strings.ToUpper(strings.TrimSpace(code))
	if username == "" || len(username) > 64 || strings.ContainsAny(username, "\r\n\t") || password == "" || len(password) > 72 || id == "" || len(id) > 64 || code == "" || len(code) > 64 {
		return nil, ErrRegistrationInput
	}
	hash, err := secure.HashPassword(password)
	if err != nil {
		return nil, ErrRegistrationInput
	}
	userID, err := m.store.RegisterUser(ctx, id, email, code, username, hash, ip, m.notifications.now())
	if err != nil {
		return nil, err
	}
	return m.store.GetUser(ctx, userID)
}
