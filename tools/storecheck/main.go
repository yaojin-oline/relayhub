// storecheck opens a backup through the normal storage entry point and can
// verify encrypted credentials without printing secrets or contacting sites.
package main

import (
	"context"
	"flag"
	"fmt"
	"os"

	"relayhub/internal/secure"
	"relayhub/internal/store"
	_ "relayhub/internal/store/sqlite"
)

func main() {
	keyPath := flag.String("key", "", "existing secret.key for credential verification")
	flag.Parse()
	if flag.NArg() != 1 {
		panic("usage: storecheck [-key EXISTING_SECRET_KEY] DATABASE_BACKUP")
	}
	ctx := context.Background()
	s, err := store.Open(ctx, store.Options{Path: flag.Arg(0)})
	if err != nil {
		panic(err)
	}
	defer s.Close(ctx)
	counts, err := s.DebugCounts(ctx)
	if err != nil {
		panic(err)
	}
	fmt.Println(counts)
	if *keyPath == "" {
		return
	}
	if _, err := os.Stat(*keyPath); err != nil {
		panic(err)
	}
	k, err := secure.LoadKeyring(*keyPath)
	if err != nil {
		panic(err)
	}
	sites, err := s.ListSites(ctx, 1)
	if err != nil {
		panic(err)
	}
	passwords, sessions := 0, 0
	for _, site := range sites {
		if len(site.PasswordEnc) > 0 {
			if _, err := k.DecryptBytes(site.PasswordEnc); err != nil {
				panic(fmt.Errorf("site %d password: %w", site.ID, err))
			}
			passwords++
		}
		if len(site.SessionEnc) > 0 {
			if _, err := k.DecryptBytes(site.SessionEnc); err != nil {
				panic(fmt.Errorf("site %d session: %w", site.ID, err))
			}
			sessions++
		}
	}
	fmt.Printf("credentials verified: passwords=%d sessions=%d\n", passwords, sessions)
}
