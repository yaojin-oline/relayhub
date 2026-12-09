//go:build windows

package main

import (
	"path/filepath"

	"github.com/jchv/go-webview2"
)

func openNativeWindow(url, dataPath string) (ok bool) {
	defer func() {
		if recover() != nil {
			ok = false
		}
	}()
	w := webview2.NewWithOptions(webview2.WebViewOptions{
		Debug:     false,
		AutoFocus: true,
		DataPath:  filepath.Clean(dataPath),
		WindowOptions: webview2.WindowOptions{
			Title:  "RelayHub · 中转站管家",
			Width:  1440,
			Height: 920,
			Center: true,
		},
	})
	if w == nil {
		return false
	}
	defer w.Destroy()
	w.Navigate(url)
	w.Run()
	return true
}
