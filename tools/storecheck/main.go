// storecheck opens a backup through the normal storage entry point.
package main

import (
	"fmt"
	"os"
	"relayhub/internal/store"
)

func main() {
	if len(os.Args) != 2 {
		panic("usage: storecheck DATABASE_BACKUP")
	}
	s, err := store.Open(os.Args[1])
	if err != nil {
		panic(err)
	}
	defer s.Close()
	counts, err := s.DebugCounts()
	if err != nil {
		panic(err)
	}
	fmt.Println(counts)
}
