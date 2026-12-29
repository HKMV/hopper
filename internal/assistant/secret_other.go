//go:build !windows

package assistant

import (
	"errors"
	"runtime"
	"sync"

	"github.com/nsgo-dev/nsgo/core"
)

// Scope.Secrets uses Android Keystore or Apple Keychain. The browser and
// platforms without a guaranteed secure store keep credentials in memory.
const PersistentKey = runtime.GOOS == "android" || runtime.GOOS == "ios" || runtime.GOOS == "darwin"

const account = "assistant.credential.v1"

var keys sync.Map

func ReadKey(dir string, store ...core.Secrets) (string, error) {
	if PersistentKey {
		if len(store) != 1 {
			return "", errors.New("ai.secret")
		}
		value, _, err := store[0].Get(account)
		if err != nil {
			return "", errors.New("ai.secret")
		}
		return value, nil
	}
	value, _ := keys.Load(dir)
	key, _ := value.(string)
	return key, nil
}

func WriteKey(dir, key string, store ...core.Secrets) error {
	if PersistentKey {
		if len(store) != 1 {
			return errors.New("ai.secret")
		}
		var err error
		if key == "" {
			err = store[0].Delete(account)
		} else {
			err = store[0].Set(account, key)
		}
		if err != nil {
			return errors.New("ai.secret")
		}
		return nil
	}
	if key == "" {
		keys.Delete(dir)
	} else {
		keys.Store(dir, key)
	}
	return nil
}
