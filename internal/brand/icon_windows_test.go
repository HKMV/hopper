package brand

import (
	"bytes"
	"os"
	"path/filepath"
	"runtime"
	"syscall"
	"testing"
	"unsafe"

	"golang.org/x/sys/windows"
)

// Exercise real shell files without using the current user's desktop or pins.
func TestShortcutPalette(t *testing.T) {
	dir := t.TempDir()
	exe, err := os.Executable()
	if err != nil {
		t.Fatal(err)
	}
	path := filepath.Join(dir, "Hopper.lnk")
	file, _ := windows.UTF16PtrFromString(path)
	target, _ := windows.UTF16PtrFromString(exe)
	err = withLink(func(l, f *shellObject) error {
		hr, _, _ := syscall.SyscallN(l.table[20], uintptr(unsafe.Pointer(l)), uintptr(unsafe.Pointer(target)))
		if err := result(hr); err != nil {
			return err
		}
		if err := l.setIcon(exe); err != nil {
			return err
		}
		hr, _, _ = syscall.SyscallN(f.table[6], uintptr(unsafe.Pointer(f)), uintptr(unsafe.Pointer(file)), 1)
		return result(hr)
	})
	if err != nil {
		t.Fatal(err)
	}
	for _, key := range []string{"coral", "graphite", ""} {
		icon, err := iconFile(dir, key)
		if err != nil {
			t.Fatal(err)
		}
		if err = syncLink(path, exe, icon); err != nil {
			t.Fatal(err)
		}
		expected := icon
		if key == "" {
			expected = exe
		}
		err = withLink(func(l, f *shellObject) error {
			hr, _, _ := syscall.SyscallN(f.table[5], uintptr(unsafe.Pointer(f)), uintptr(unsafe.Pointer(file)), 0)
			if err := result(hr); err != nil {
				return err
			}
			got, err := l.location(16)
			if err == nil && got != expected {
				t.Errorf("icon %q want %q", got, expected)
			}
			return err
		})
		if err != nil {
			t.Fatal(err)
		}
	}
	before, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	if err = syncLink(path, exe+".other", filepath.Join(dir, "other.ico")); err != nil {
		t.Fatal(err)
	}
	after, err := os.ReadFile(path)
	if err != nil || !bytes.Equal(before, after) {
		t.Fatal("unrelated link changed")
	}
}

func TestNativeWindowPalette(t *testing.T) {
	runtime.LockOSThread()
	defer runtime.UnlockOSThread()
	class, _ := windows.UTF16PtrFromString("STATIC")
	hwnd, _, err := user32.NewProc("CreateWindowExW").Call(0, uintptr(unsafe.Pointer(class)), 0, 0, 0, 0, 80, 80, 0, 0, 0, 0)
	if hwnd == 0 {
		t.Fatal(err)
	}
	defer user32.NewProc("DestroyWindow").Call(hwnd)
	dir := t.TempDir()
	read := func(size uintptr) uintptr { icon, _, _ := sendMessage.Call(hwnd, 0x7f, size, 0); return icon }
	original := [2]uintptr{read(0), read(1)}
	seen := map[string]bool{}
	for key := range palettes {
		file, err := iconFile(dir, key)
		if err != nil {
			t.Fatal(err)
		}
		raw, err := os.ReadFile(file)
		if err != nil || seen[string(raw)] {
			t.Fatalf("missing or duplicate icon: %s", key)
		}
		seen[string(raw)] = true
		restore, err := setWindowIcons(hwnd, file)
		if err != nil {
			t.Fatal(err)
		}
		if read(0) == 0 || read(1) == 0 || read(0) == read(1) {
			t.Error("missing small or large HICON")
		}
		restore()
		if read(0) != original[0] || read(1) != original[1] {
			t.Error("window icons leaked")
		}
	}
}
