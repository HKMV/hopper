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

// Only these Unicode controls have known EM_GETSEL and WM_GETTEXT semantics.
type editKind int

const (
	otherControl editKind = iota
	plainEdit
	richEdit
)

func editClass(hwnd windows.HWND) editKind {
	if hwnd == 0 {
		return otherControl
	}
	var class [64]uint16
	if _, err := windows.GetClassName(hwnd, &class[0], int32(len(class))); err != nil {
		return otherControl
	}
	if unicode, _, _ := isUnicode.Call(uintptr(hwnd)); unicode == 0 {
		return otherControl
	}
	switch strings.ToLower(windows.UTF16ToString(class[:])) {
	case "edit":
		return plainEdit
	case "richedit20w", "richedit50w", "richeditd2dpt":
		return richEdit
	}
	return otherControl
}

const (
	messageFlags   = 0x0001 | 0x0002 | 0x0020 // BLOCK | ABORTIFHUNG | ERRORONEXIT
	messageTimeout = 80
)

// EM_GETPASSWORDCHAR also catches a password character set at runtime.
func unmaskedEdit(hwnd windows.HWND) bool {
	style, _, _ := windowLong.Call(uintptr(hwnd), ^uintptr(15)) // GWL_STYLE
	if style == 0 || style&0x20 != 0 {                          // ES_PASSWORD
		return false
	}
	var mask uintptr
	ok, _, _ := sendTimeout.Call(uintptr(hwnd), 0xd2, 0, 0, messageFlags, messageTimeout, uintptr(unsafe.Pointer(&mask)))
	return ok != 0 && mask == 0
}

func editRange(hwnd windows.HWND) (uint32, uint32) {
	if !unmaskedEdit(hwnd) {
		return 0, 0
	}
	var first, last uint32
	ok, _, _ := sendTimeout.Call(uintptr(hwnd), 0xb0, uintptr(unsafe.Pointer(&first)), uintptr(unsafe.Pointer(&last)), messageFlags, messageTimeout, 0) // EM_GETSEL
	if ok == 0 || first >= last || last > 1<<20 {
		return 0, 0
	}
	return first, last
}

// RichEdit 2+ counts each paragraph break as one UTF-16 unit. WM_GETTEXT
// expands it to CRLF. Request only the missing units on each pass, never
// reading beyond the selection's end or accepting a truncated range.
func editSelection(hwnd windows.HWND, kind editKind) string {
	first, last := editRange(hwnd)
	if last == 0 || kind == otherControl {
		return ""
	}
	limit := last
	for attempt := 0; attempt < 6; attempt++ {
		buf := make([]uint16, limit+1)
		var n uintptr
		ok, _, _ := sendTimeout.Call(uintptr(hwnd), 0xd, uintptr(len(buf)), uintptr(unsafe.Pointer(&buf[0])), messageFlags, messageTimeout, uintptr(unsafe.Pointer(&n)))
		if ok == 0 || n == 0 || n > uintptr(limit) {
			clear(buf)
			return ""
		}
		used := uint32(n)
		if kind == richEdit {
			used = 0
			var previous uint16
			for _, v := range buf[:n] {
				skip := v == '\n' && previous == '\r'
				previous = v
				if skip {
					continue
				}
				if v == '\r' {
					v = '\n'
				}
				buf[used] = v
				used++
			}
		}
		if start, end := editRange(hwnd); start != first || end != last {
			clear(buf)
			return ""
		}
		if used == last {
			text := normalize(windows.UTF16ToString(buf[first:last]))
			clear(buf)
			return text
		}
		clear(buf)
		if kind != richEdit || used > last || limit+last-used > 2*last {
			return ""
		}
		limit += last - used
	}
	return ""
}
