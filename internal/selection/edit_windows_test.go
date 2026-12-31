package selection

import (
	"fmt"
	"os"
	"runtime"
	"testing"
	"time"
	"unsafe"

	"golang.org/x/sys/windows"
)

// Keep all focus and selection messages on a private, never displayed desktop.
func TestNativeEditSelection(t *testing.T) {
	runtime.LockOSThread()
	defer runtime.UnlockOSThread()
	old, _, _ := user32.NewProc("GetThreadDesktop").Call(uintptr(windows.GetCurrentThreadId()))
	name, _ := windows.UTF16PtrFromString(fmt.Sprintf("Hopper-test-%d-%d", os.Getpid(), time.Now().UnixNano()))
	desk, _, err := user32.NewProc("CreateDesktopW").Call(uintptr(unsafe.Pointer(name)), 0, 0, 0, 0x1ff, 0)
	if desk == 0 {
		t.Skipf("isolated desktop unavailable: %v", err)
	}
	defer user32.NewProc("CloseDesktop").Call(desk)
	if old == 0 {
		t.Skip("no desktop for test thread")
	}
	attach := user32.NewProc("SetThreadDesktop")
	if ok, _, err := attach.Call(desk); ok == 0 {
		t.Skipf("cannot switch test thread to private desktop: %v", err)
	}
	defer func() {
		if ok, _, err := attach.Call(old); ok == 0 {
			t.Errorf("restore desktop: %v", err)
		}
	}()
	create := func(class, text string, style, parent uintptr) uintptr {
		t.Helper()
		cls, _ := windows.UTF16PtrFromString(class)
		value, _ := windows.UTF16PtrFromString(text)
		h, _, err := user32.NewProc("CreateWindowExW").Call(0, uintptr(unsafe.Pointer(cls)), uintptr(unsafe.Pointer(value)), style, 0, 0, 300, 100, parent, 0, 0, 0)
		if h == 0 {
			t.Fatalf("create test control: %v", err)
		}
		return h
	}
	pid := uint32(os.Getpid())
	owner := create("STATIC", "", 0x10cf0000, 0)
	defer user32.NewProc("DestroyWindow").Call(owner)
	edit := create("EDIT", "ABC选区\r\n𠮷文字XYZ", 0x50000004, owner)
	password := create("EDIT", "secret", 0x50000020, owner)
	focus := user32.NewProc("SetFocus")
	send := user32.NewProc("SendMessageW")
	focus.Call(edit)
	if editClass(windows.HWND(edit)) != plainEdit || editClass(windows.HWND(owner)) != otherControl || focusedWindow(owner, pid) != windows.HWND(edit) || focusedWindow(owner, pid+1) != 0 {
		t.Fatal("unexpected focused edit")
	}
	for _, tc := range []struct {
		first, last uintptr
		want        string
	}{
		{3, 5, "选区"}, {3, 11, "选区\n𠮷文字"}, {7, 9, "𠮷"}, {3, 3, ""},
	} {
		send.Call(edit, 0xb1, tc.first, tc.last) // EM_SETSEL
		if got := editSelection(windows.HWND(edit), plainEdit); got != tc.want {
			t.Errorf("range %d:%d = %q, want %q", tc.first, tc.last, got, tc.want)
		}
	}
	if err := windows.NewLazySystemDLL("riched20.dll").Load(); err != nil {
		t.Fatal(err)
	}
	rich := create("RichEdit20W", "ABC\r\n选区\r\n𠮷文字XYZ", 0x50000004, owner)
	focus.Call(rich)
	if editClass(windows.HWND(rich)) != richEdit {
		t.Fatal("missing Unicode RichEdit")
	}
	for _, tc := range []struct {
		first, last uintptr
		want        string
	}{
		{4, 6, "选区"}, {4, 11, "选区\n𠮷文字"}, {7, 9, "𠮷"}, {7, 7, ""},
	} {
		send.Call(rich, 0xb1, tc.first, tc.last)
		if got := editSelection(windows.HWND(rich), richEdit); got != tc.want {
			t.Errorf("RichEdit %d:%d = %q, want %q", tc.first, tc.last, got, tc.want)
		}
	}
	focus.Call(password)
	if focusedWindow(owner, pid) == windows.HWND(edit) {
		t.Fatal("stale focus")
	}
	send.Call(password, 0xb1, 0, 6)
	if editSelection(windows.HWND(password), plainEdit) != "" {
		t.Fatal("password exposed")
	}
	masked := create("EDIT", "masked", 0x50000000, owner)
	focus.Call(masked)
	send.Call(masked, 0xcc, '*', 0) // EM_SETPASSWORDCHAR
	send.Call(masked, 0xb1, 0, 6)
	if editSelection(windows.HWND(masked), plainEdit) != "" {
		t.Fatal("runtime mask ignored")
	}
}
