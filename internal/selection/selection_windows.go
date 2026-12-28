// Package selection reads the active application's selection on explicit request.
package selection

import (
	"runtime"
	"strings"
	"syscall"
	"time"
	"unsafe"

	"golang.org/x/sys/windows"
)

const Available = true

var (
	windowClass    = windows.NewLazySystemDLL("user32.dll").NewProc("GetClassNameW")
	ole            = windows.NewLazySystemDLL("ole32.dll")
	automation     = windows.NewLazySystemDLL("oleaut32.dll")
	createInstance = ole.NewProc("CoCreateInstance")
	freeString     = automation.NewProc("SysFreeString")
	stringLength   = automation.NewProc("SysStringLen")
	classID        = windows.GUID{Data1: 0xff48dba4, Data2: 0x60ef, Data3: 0x4201, Data4: [8]byte{0xaa, 0x87, 0x54, 0x10, 0x3e, 0xef, 0x59, 0x4e}}
	interfaceID    = windows.GUID{Data1: 0x30cbe57d, Data2: 0xd9d0, Data3: 0x452a, Data4: [8]byte{0xab, 0x13, 0x7a, 0xc5, 0xac, 0x48, 0x25, 0xee}}
)

// COM method indices include IUnknown and follow UIAutomationClient.h.
type object struct{ table *uintptr }

func (o *object) method(index int) uintptr { return unsafe.Slice(o.table, index+1)[index] }
func (o *object) release()                 { syscall.SyscallN(o.method(2), uintptr(unsafe.Pointer(o))) }

// Keep the output pointer in the syscall expression so a growing Go stack
// cannot invalidate it while assembling the COM arguments.
func (o *object) result(index int, param ...uintptr) *object {
	var out *object
	var hr uintptr
	switch len(param) {
	case 0:
		hr, _, _ = syscall.SyscallN(o.method(index), uintptr(unsafe.Pointer(o)), uintptr(unsafe.Pointer(&out)))
	case 1:
		hr, _, _ = syscall.SyscallN(o.method(index), uintptr(unsafe.Pointer(o)), param[0], uintptr(unsafe.Pointer(&out)))
	case 2:
		hr, _, _ = syscall.SyscallN(o.method(index), uintptr(unsafe.Pointer(o)), param[0], param[1], uintptr(unsafe.Pointer(&out)))
	default:
		return nil
	}
	if int32(hr) < 0 {
		return nil
	}
	return out
}

func (o *object) number(index int) (int32, bool) {
	var n int32
	hr, _, _ := syscall.SyscallN(o.method(index), uintptr(unsafe.Pointer(o)), uintptr(unsafe.Pointer(&n)))
	return n, int32(hr) >= 0
}

// Foreground snapshots the source before Hopper takes focus.
func Foreground() uintptr { return uintptr(windows.GetForegroundWindow()) }

// Read queries the focused control's TextPattern. A caret, a secure control or a
// focus change yields an empty draft. Never copy or simulate input in the source.
func Read(source uintptr) string {
	if source == 0 || source != Foreground() {
		return ""
	}
	runtime.LockOSThread()
	defer runtime.UnlockOSThread()
	if err := windows.CoInitializeEx(0, windows.COINIT_MULTITHREADED); err != nil {
		return ""
	}
	defer windows.CoUninitialize()
	var client *object
	hr, _, _ := createInstance.Call(uintptr(unsafe.Pointer(&classID)), 0, 1, uintptr(unsafe.Pointer(&interfaceID)), uintptr(unsafe.Pointer(&client)))
	if int32(hr) < 0 || client == nil {
		return ""
	}
	defer client.release()
	var pid uint32
	windows.GetWindowThreadProcessId(windows.HWND(source), &pid)
	if pid == 0 {
		return ""
	}
	pattern := client.focusedText(source, pid)
	if pattern == nil {
		return ""
	}
	defer pattern.release()
	ranges := pattern.result(5) // GetSelection
	if ranges == nil {
		return ""
	}
	defer ranges.release()
	if n, ok := ranges.number(3); !ok || n != 1 {
		return ""
	}
	selected := ranges.result(4, 0) // GetElement(0)
	if selected == nil {
		return ""
	}
	defer selected.release()
	var text *uint16
	hr, _, _ = syscall.SyscallN(selected.method(12), uintptr(unsafe.Pointer(selected)), ^uintptr(0), uintptr(unsafe.Pointer(&text))) // GetText(-1)
	if int32(hr) < 0 || text == nil {
		return ""
	}
	defer freeString.Call(uintptr(unsafe.Pointer(text)))
	if source != Foreground() {
		return ""
	}
	size, _, _ := stringLength.Call(uintptr(unsafe.Pointer(text)))
	return strings.TrimSpace(strings.ReplaceAll(windows.UTF16ToString(unsafe.Slice(text, uint32(size))), "\r\n", "\n"))
}

const (
	menuItemControl = 50011
	documentControl = 50030
	paneControl     = 50033
	textPatternID   = 10014
)

func (o *object) readable(pid uint32) bool {
	id, ok := o.number(20) // CurrentProcessId
	if !ok || uint32(id) != pid {
		return false
	}
	password, ok := o.number(35) // CurrentIsPassword
	return ok && password == 0
}

func (client *object) focusedText(source uintptr, pid uint32) *object {
	// Chromium can initially expose only the host pane while enabling accessibility.
	// Re-query the focused element, never other tabs or background windows.
	const retries = 4
	for attempt := 0; ; attempt++ {
		if source != Foreground() {
			return nil
		}
		focus := client.result(8) // GetFocusedElement
		if focus == nil {
			return nil
		}
		if !focus.readable(pid) {
			focus.release()
			return nil
		}
		pattern := focus.result(16, textPatternID) // GetCurrentPattern
		if pattern != nil {
			focus.release()
			return pattern
		}
		role, ok := focus.number(21) // CurrentControlType
		focus.release()
		if !ok {
			return nil
		}
		switch role {
		case menuItemControl:
			return client.notepadText(source, pid)
		case paneControl:
			if attempt == retries {
				return nil
			}
			time.Sleep(50 * time.Millisecond)
		default:
			return nil
		}
	}
}

// Releasing Alt can move Notepad's UIA focus to a menu item while its
// document retains the selection. Only accept one visible document there.
func (client *object) notepadText(source uintptr, pid uint32) *object {
	var class [64]uint16
	windowClass.Call(source, uintptr(unsafe.Pointer(&class[0])), uintptr(len(class)))
	if windows.UTF16ToString(class[:]) != "Notepad" || source != Foreground() {
		return nil
	}
	root := client.result(6, source) // ElementFromHandle
	if root == nil {
		return nil
	}
	defer root.release()
	condition := client.result(21) // CreateTrueCondition
	if condition == nil {
		return nil
	}
	defer condition.release()
	elements := root.result(6, 4, uintptr(unsafe.Pointer(condition))) // FindAll(TreeScope_Descendants)
	if elements == nil {
		return nil
	}
	defer elements.release()
	n, ok := elements.number(3) // Length
	if !ok {
		return nil
	}
	var doc *object
	for i := int32(0); i < n; i++ {
		el := elements.result(4, uintptr(i)) // GetElement
		if el == nil {
			return nil
		}
		role, known := el.number(21)
		if !known {
			el.release()
			return nil
		}
		if role != documentControl {
			el.release()
			continue
		}
		hidden, known := el.number(38) // CurrentIsOffscreen
		if known && hidden != 0 {
			el.release()
			continue
		}
		defer el.release()
		if !known || doc != nil || !el.readable(pid) {
			return nil
		}
		doc = el
	}
	if doc == nil || source != Foreground() {
		return nil
	}
	return doc.result(16, textPatternID)
}
