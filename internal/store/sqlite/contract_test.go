package sqlite

import (
	"context"
	"path/filepath"
	"relayhub/internal/store"
	"relayhub/internal/store/storetest"
	"testing"
)

func TestStoreContract(t *testing.T) {
	storetest.Run(t, func(t *testing.T) store.Store {
		st, err := store.Open(context.Background(), store.Options{Path: filepath.Join(t.TempDir(), "contract.db")})
		if err != nil {
			t.Fatal(err)
		}
		t.Cleanup(func() { _ = st.Close(context.Background()) })
		return st
	})
}
