package service

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"

	"relayhub/internal/secure"
)

var ErrPasswordResetUnavailable = errors.New("请先配置启用 SMTP 邮件渠道")

func (m *Manager) CreatePasswordResetChallenge(ctx context.Context, email, ip string) (NotifyChallenge, error) {
	s := m.Settings()
	if !s.SMTPEnabled || s.SMTPHost == "" || s.SMTPFrom == "" {
		return NotifyChallenge{}, ErrPasswordResetUnavailable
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
	exists, err := m.store.CreatePasswordResetChallenge(ctx, id, email, code, ip, now)
	if err != nil {
		return NotifyChallenge{}, err
	}
	if exists {
		msg := NotifyMessage{Subject: "联枢 · RelayHub 密码重置", Text: fmt.Sprintf("密码重置验证码：%s\n有效期 10 分钟。如非本人操作请忽略。", code)}
		msg.Delivery.Channel, msg.Delivery.Address = "email", email
		sendCtx, cancel := context.WithTimeout(ctx, time.Duration(s.SMTPTimeoutSeconds)*time.Second)
		defer cancel()
		if err = m.notifications.makeNotifier("email", s).Send(sendCtx, msg); err != nil {
			// A failed send must not leave a usable reset code.
			cleanupCtx, cleanupCancel := context.WithTimeout(context.WithoutCancel(ctx), 5*time.Second)
			defer cleanupCancel()
			if revokeErr := m.store.RevokePasswordResetChallenge(cleanupCtx, id); revokeErr != nil {
				return NotifyChallenge{}, errors.Join(ErrNotifyTransport, revokeErr)
			}
			return NotifyChallenge{}, ErrNotifyTransport
		}
	}
	// An unknown address gets the same response shape and an unusable challenge ID.
	return NotifyChallenge{ID: id, ExpiresAt: now.Add(10 * time.Minute).Unix()}, nil
}

func (m *Manager) ResetPassword(ctx context.Context, id, email, code, password, ip string) error {
	email, err := registrationEmail(email)
	if err != nil {
		return err
	}
	id, code = strings.TrimSpace(id), strings.ToUpper(strings.TrimSpace(code))
	if id == "" || len(id) > 64 || code == "" || len(code) > 64 || password == "" || len(password) > 72 {
		return fmt.Errorf("重置信息无效: %w", ErrRegistrationInput)
	}
	hash, err := secure.HashPassword(password)
	if err != nil {
		return fmt.Errorf("重置信息无效: %w", ErrRegistrationInput)
	}
	return m.store.ResetUserPassword(ctx, id, email, code, hash, ip, m.notifications.now())
}
