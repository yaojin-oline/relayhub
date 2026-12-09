//go:build !windows

package main

func openNativeWindow(url, dataPath string) bool { return false }
