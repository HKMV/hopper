package assistant

import (
	"errors"
	"os"
	"path/filepath"
	"unsafe"

	"github.com/nsgo-dev/nsgo/core"
	"golang.org/x/sys/windows"
)

// Windows DPAPI binds this file to the current user, outside the SQLite image.
const PersistentKey = true

var errSecret = errors.New("ai.secret")

func ReadKey(dir string, _ ...core.Secrets) (string, error) {
	if dir == "" {
		return "", errSecret
	}
	data, err := os.ReadFile(filepath.Join(dir, "assistant.dpapi"))
	if errors.Is(err, os.ErrNotExist) {
		return "", nil
	}
	if err != nil || len(data) == 0 {
		return "", errSecret
	}
	in := windows.DataBlob{Size: uint32(len(data)), Data: &data[0]}
	var out windows.DataBlob
	if windows.CryptUnprotectData(&in, nil, nil, 0, nil, windows.CRYPTPROTECT_UI_FORBIDDEN, &out) != nil {
		return "", errSecret
	}
	defer windows.LocalFree(windows.Handle(unsafe.Pointer(out.Data)))
	plain := unsafe.Slice(out.Data, out.Size)
	defer clear(plain)
	return string(plain), nil
}

func WriteKey(dir, key string, _ ...core.Secrets) error {
	if dir == "" {
		return errSecret
	}
	name := filepath.Join(dir, "assistant.dpapi")
	if key == "" {
		if err := os.Remove(name); err != nil && !errors.Is(err, os.ErrNotExist) {
			return errSecret
		}
		return nil
	}
	data := []byte(key)
	defer clear(data)
	in := windows.DataBlob{Size: uint32(len(data)), Data: &data[0]}
	var out windows.DataBlob
	if windows.CryptProtectData(&in, nil, nil, 0, nil, windows.CRYPTPROTECT_UI_FORBIDDEN, &out) != nil {
		return errSecret
	}
	defer windows.LocalFree(windows.Handle(unsafe.Pointer(out.Data)))
	tmp, err := os.CreateTemp(dir, ".assistant-*")
	if err != nil {
		return errSecret
	}
	defer os.Remove(tmp.Name())
	_, err = tmp.Write(unsafe.Slice(out.Data, out.Size))
	if closeErr := tmp.Close(); err != nil || closeErr != nil {
		return errSecret
	}
	if os.Rename(tmp.Name(), name) != nil {
		return errSecret
	}
	return nil
}
