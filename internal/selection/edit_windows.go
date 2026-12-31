package selection

import (
	"strings"
	"unsafe"

	"golang.org/x/sys/windows"
)

var (
	user32      = windows.NewLazySystemDLL("user32.dll")
	sendTimeout = user32.NewProc("SendMessageTimeoutW")
	windowLong  = user32.NewProc("GetWindowLongW")
	isUnicode   = user32.NewProc("IsWindowUnicode")
)

// Track the focused child as well as its top-level window across retries.
func focusedWindow(source uintptr, pid uint32) windows.HWND {
	var owner uint32
	thread, err := windows.GetWindowThreadProcessId(windows.HWND(source), &owner)
	if err != nil || thread == 0 || owner != pid {
		return 0
	}
	var info windows.GUIThreadInfo
	info.Size = uint32(unsafe.Sizeof(info))
	if windows.GetGUIThreadInfo(thread, &info) != nil || info.Active != windows.HWND(source) || info.Focus == 0 {
		return 0
	}
	if _, err = windows.GetWindowThreadProcessId(info.Focus, &owner); err != nil || owner != pid {
		return 0
	}
	return info.Focus
}

// EM_GETSEL offsets must refer to the same UTF-16 units as WM_GETTEXT.
// RichEdit and legacy ANSI controls can use different offsets.
func standardEdit(hwnd windows.HWND) bool {
	if hwnd == 0 {
		return false
	}
	var class [64]uint16
	if _, err := windows.GetClassName(hwnd, &class[0], int32(len(class))); err != nil || !strings.EqualFold(windows.UTF16ToString(class[:]), "Edit") {
		return false
	}
	unicode, _, _ := isUnicode.Call(uintptr(hwnd))
	return unicode != 0
}

const (
	messageFlags   = 0x0001 | 0x0002 | 0x0020 // BLOCK | ABORTIFHUNG | ERRORONEXIT
	messageTimeout = 80
)

// EM_GETPASSWORDCHAR also catches a password character set at runtime.
func editRange(hwnd windows.HWND) (uint32, uint32) {
	style, _, _ := windowLong.Call(uintptr(hwnd), ^uintptr(15)) // GWL_STYLE
	if style == 0 || style&0x20 != 0 {                          // ES_PASSWORD
		return 0, 0
	}
	var mask uintptr
	ok, _, _ := sendTimeout.Call(uintptr(hwnd), 0xd2, 0, 0, messageFlags, messageTimeout, uintptr(unsafe.Pointer(&mask)))
	if ok == 0 || mask != 0 {
		return 0, 0
	}
	var first, last uint32
	ok, _, _ = sendTimeout.Call(uintptr(hwnd), 0xb0, uintptr(unsafe.Pointer(&first)), uintptr(unsafe.Pointer(&last)), messageFlags, messageTimeout, 0) // EM_GETSEL
	if ok == 0 || first >= last || last > 1<<20 {
		return 0, 0
	}
	return first, last
}

// WM_GETTEXT works across processes for standard controls. Limit the temporary
// UTF-16 buffer to the end of the selection and discard it after slicing.
func editSelection(hwnd windows.HWND) string {
	first, last := editRange(hwnd)
	if last == 0 {
		return ""
	}
	buf := make([]uint16, last+1)
	defer clear(buf)
	var n uintptr
	ok, _, _ := sendTimeout.Call(uintptr(hwnd), 0xd, uintptr(len(buf)), uintptr(unsafe.Pointer(&buf[0])), messageFlags, messageTimeout, uintptr(unsafe.Pointer(&n)))
	if ok == 0 || n != uintptr(last) {
		return ""
	}
	if start, end := editRange(hwnd); start != first || end != last {
		return ""
	}
	return normalize(windows.UTF16ToString(buf[first:last]))
}
