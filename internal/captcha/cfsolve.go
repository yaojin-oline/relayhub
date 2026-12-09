package captcha

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"sync"
)

// cfsolve 是随仓库分发的 Turnstile / Cloudflare challenge 求解器，
// 通过 tools/cfsolve/challenge 可执行文件在本地完成求解，不依赖浏览器内核，
// 也不需要第三方付费服务。
//
// 目录查找顺序：
//  1. CF_SOLVE_ROOT 环境变量
//  2. 当前工作目录下的 tools/cfsolve
//  3. 可执行文件所在目录下的 tools/cfsolve
//  4. /opt/cfsolve
//
// 可选环境变量：
//   - CF_SOLVE_PROFILE：浏览器指纹 profile 路径，默认 <root>/profiles/safari-26-ios.json
//   - CF_SOLVE_PROXY：求解时的出口代理，如 socks5://127.0.0.1:7899

var ErrCfsolveNotFound = errors.New("未找到 cfsolve 可执行文件（tools/cfsolve/challenge）")

var cfsolveGate = make(chan struct{}, 2)

var (
	cfsolveRootOnce   sync.Once
	cfsolveRootCached string
)

func findCfsolveRoot() string {
	cfsolveRootOnce.Do(func() {
		if v := strings.TrimSpace(os.Getenv("CF_SOLVE_ROOT")); v != "" {
			cfsolveRootCached = v
			return
		}
		var cands []string
		if wd, err := os.Getwd(); err == nil {
			cands = append(cands, filepath.Join(wd, "tools", "cfsolve"))
		}
		if exe, err := os.Executable(); err == nil {
			cands = append(cands, filepath.Join(filepath.Dir(exe), "tools", "cfsolve"))
		}
		cands = append(cands, "/opt/cfsolve")
		for _, c := range cands {
			if _, err := os.Stat(filepath.Join(c, "challenge")); err == nil {
				cfsolveRootCached = c
				return
			}
		}
	})
	return cfsolveRootCached
}

// CfsolveAvailable reports whether a usable cfsolve binary is present.
func CfsolveAvailable() bool { return findCfsolveRoot() != "" }

func (s *Solver) cfsolveRoot() string {
	if p := strings.TrimSpace(s.BaseURL); p != "" && !strings.HasPrefix(p, "http") {
		if _, err := os.Stat(filepath.Join(p, "challenge")); err == nil {
			return p
		}
		if fi, err := os.Stat(p); err == nil && fi.Mode().IsRegular() {
			return filepath.Dir(p)
		}
	}
	return findCfsolveRoot()
}

func (s *Solver) solveCfsolve(ctx context.Context, pageURL, siteKey string) (string, error) {
	root := s.cfsolveRoot()
	if root == "" {
		return "", ErrCfsolveNotFound
	}
	bin := filepath.Join(root, "challenge")
	profile := filepath.Join(root, "profiles", "safari-26-ios.json")
	if v := strings.TrimSpace(os.Getenv("CF_SOLVE_PROFILE")); v != "" {
		profile = v
	}

	dir, err := os.MkdirTemp("", "relayhub-cfsolve-")
	if err != nil {
		return "", fmt.Errorf("创建 cfsolve 临时目录失败: %w", err)
	}
	defer os.RemoveAll(dir)

	args := []string{"--page", pageURL, dir, "--solve", "--fingerprint", profile}
	if key := strings.TrimSpace(siteKey); key != "" {
		args = append(args, "--sitekey", key, "--blank-page")
	}
	if proxy := strings.TrimSpace(os.Getenv("CF_SOLVE_PROXY")); proxy != "" {
		args = append(args, "--proxy", proxy)
	}

	cfsolveGate <- struct{}{}
	defer func() { <-cfsolveGate }()

	cmd := exec.CommandContext(ctx, bin, args...)
	var stdout, stderr bytes.Buffer
	cmd.Stdout = &stdout
	cmd.Stderr = &stderr
	runErr := cmd.Run()

	if token := parseCfsolveToken(stdout.String()); token != "" {
		return token, nil
	}
	tail := strings.TrimSpace(stderr.String())
	if tail == "" {
		tail = strings.TrimSpace(stdout.String())
	}
	if len(tail) > 400 {
		tail = tail[len(tail)-400:]
	}
	if runErr != nil {
		return "", fmt.Errorf("cfsolve 求解失败: %v（%s）", runErr, tail)
	}
	return "", fmt.Errorf("cfsolve 未返回 token（%s）", tail)
}

func parseCfsolveToken(out string) string {
	lines := strings.Split(strings.TrimSpace(out), "\n")
	for i := len(lines) - 1; i >= 0; i-- {
		line := strings.TrimSpace(lines[i])
		if line == "" {
			continue
		}
		if strings.HasPrefix(line, "cf_clearance=") {
			return strings.TrimPrefix(line, "cf_clearance=")
		}
		if len(line) > 60 && (strings.HasPrefix(line, "1.") || strings.HasPrefix(line, "0.")) {
			return line
		}
	}
	return ""
}
