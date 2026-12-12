package main

import (
	"context"
	"flag"
	"fmt"
	"io"
	"log"
	"net"
	"net/http"
	"os"
	"os/exec"
	"os/signal"
	"path/filepath"
	_ "relayhub/internal/store/postgres"
	_ "relayhub/internal/store/sqlite"
	"runtime"
	"strings"
	"syscall"
	"time"

	"relayhub/internal/adapters"
	"relayhub/internal/api"
	"relayhub/internal/secure"
	"relayhub/internal/service"
	"relayhub/internal/store"
	"relayhub/internal/telemetry"
)

// Version 是构建期注入的版本号：
//
//	go build -ldflags "-X main.Version=1.2.3" ./cmd/relayhub
var Version = "1.0.0"

func main() {
	var (
		webMode      = flag.Bool("web", false, "只启动 Web 服务，不打开原生窗口")
		addr         = flag.String("addr", "127.0.0.1:8787", "监听地址")
		dataDir      = flag.String("data-dir", "data", "数据目录")
		dbDriver     = flag.String("db-driver", "sqlite", "数据库驱动（sqlite 或 postgres）")
		dbDSN        = flag.String("db-dsn", "", "PostgreSQL 连接字符串")
		vacuum       = flag.Bool("db-vacuum", false, "空闲时执行数据库 VACUUM（默认关闭）")
		queryTimeout = flag.Duration("db-query-timeout", 10*time.Second, "单次数据库操作超时")
		open         = flag.Bool("open", false, "启动后打开默认浏览器")
	)
	flag.Parse()

	absData, err := filepath.Abs(*dataDir)
	if err != nil {
		log.Fatal(err)
	}
	if err := os.MkdirAll(absData, 0o755); err != nil {
		log.Fatal(err)
	}
	logPath := filepath.Join(absData, "relayhub.log")
	logFile, err := os.OpenFile(logPath, os.O_CREATE|os.O_APPEND|os.O_WRONLY, 0o644)
	if err == nil {
		log.SetOutput(io.MultiWriter(logFile, os.Stdout))
		defer logFile.Close()
	}

	st, err := store.Open(context.Background(), store.Options{Driver: *dbDriver, DSN: *dbDSN, Path: filepath.Join(absData, "relayhub.db"), QueryTimeout: *queryTimeout, VacuumEnabled: *vacuum})
	if err != nil {
		log.Fatalf("打开数据库失败: %v", err)
	}
	defer st.Close(context.Background())

	keyring, err := secure.LoadKeyring(filepath.Join(absData, "secret.key"))
	if err != nil {
		log.Fatalf("加载密钥失败: %v", err)
	}
	rulesPath := filepath.Join(absData, "domain_rules.json")
	if _, err := os.Stat(rulesPath); os.IsNotExist(err) {
		_ = os.WriteFile(rulesPath, []byte(adapters.DefaultRulesJSON()), 0o644)
	}

	mgr, err := service.NewManager(context.Background(), st, keyring, absData)
	if err != nil {
		log.Fatalf("初始化失败: %v", err)
	}
	defer mgr.Close()
	mgr.MigratePlaintextTokens(context.Background())

	listener, actualAddr, err := listenWithFallback(*addr)
	if err != nil {
		log.Fatalf("监听 %s 失败: %v", *addr, err)
	}
	_, installErr := os.Stat(filepath.Join(absData, "install_id"))
	reporter := telemetry.New(st, absData, mgr.Settings(), log.Default(), Version)
	reporter.SetRulesReloader(func() error { return mgr.ReloadRules() })
	if os.IsNotExist(installErr) {
		log.Printf("已启用匿名遥测；可在设置页一键关闭")
	}
	reporter.Start(context.Background())
	defer reporter.Stop()
	apiServer := api.New(mgr, absData)
	apiServer.SetVersion(Version)
	apiServer.SetTelemetry(reporter)
	var handler http.Handler = apiServer.Handler()
	if cred := os.Getenv("RELAYHUB_AUTH"); cred != "" {
		handler, err = basicAuth(cred, handler)
		if err != nil {
			log.Fatal(err)
		}
		log.Printf("已启用 HTTP Basic Auth（用户: %s）", strings.SplitN(cred, ":", 2)[0])
	}
	server := &http.Server{
		Handler:           handler,
		ReadHeaderTimeout: 10 * time.Second,
		IdleTimeout:       120 * time.Second,
	}
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	go func() {
		if err := server.Serve(listener); err != nil && err != http.ErrServerClosed {
			log.Printf("HTTP 服务退出: %v", err)
		}
	}()
	mgr.StartScheduler(ctx)

	url := "http://" + actualAddr
	log.Printf("RelayHub 已启动: %s  (数据目录: %s)", url, absData)

	if !*webMode && runtime.GOOS == "windows" {
		webviewData := filepath.Join(absData, "webview2")
		_ = os.MkdirAll(webviewData, 0o755)
		if openNativeWindow(url, webviewData) {
			cancel()
			shutdown(server)
			return
		}
		log.Printf("WebView2 不可用，改用默认浏览器")
		openBrowser(url)
	} else if *open {
		openBrowser(url)
	}

	stop := make(chan os.Signal, 1)
	signal.Notify(stop, os.Interrupt, syscall.SIGTERM)
	<-stop
	cancel()
	shutdown(server)
}

func shutdown(server *http.Server) {
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	_ = server.Shutdown(ctx)
}

func listenWithFallback(addr string) (net.Listener, string, error) {
	ln, err := net.Listen("tcp", addr)
	if err == nil {
		return ln, ln.Addr().String(), nil
	}
	host, port, splitErr := net.SplitHostPort(addr)
	if splitErr != nil || host != "127.0.0.1" {
		return nil, "", err
	}
	var p int
	fmt.Sscanf(port, "%d", &p)
	for i := 1; i <= 10; i++ {
		candidate := fmt.Sprintf("%s:%d", host, p+i)
		ln, e := net.Listen("tcp", candidate)
		if e == nil {
			return ln, ln.Addr().String(), nil
		}
	}
	return nil, "", err
}

func openBrowser(url string) {
	var cmd *exec.Cmd
	switch runtime.GOOS {
	case "windows":
		cmd = exec.Command("rundll32", "url.dll,FileProtocolHandler", url)
	case "darwin":
		cmd = exec.Command("open", url)
	default:
		cmd = exec.Command("xdg-open", url)
	}
	if cmd != nil {
		_ = cmd.Start()
	}
}
