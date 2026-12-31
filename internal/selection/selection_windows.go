// Package selection reads the active application's selection on explicit request.
package selection

import (
	"context"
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
	return read(nil, source)
}

// ReadWithCopy allows a single explicit copy after normal selection lookup fails.
func ReadWithCopy(ctx context.Context, source uintptr) string {
	return read(ctx, source)
}

func read(copyCtx context.Context, source uintptr) string {
	if source == 0 || source != Foreground() {
		return ""
	}
	var pid uint32
	windows.GetWindowThreadProcessId(windows.HWND(source), &pid)
	if pid == 0 {
		return ""
	}
	hwnd := focusedWindow(source, pid)
	sameFocus := func() bool { return source == Foreground() && (hwnd == 0 || hwnd == focusedWindow(source, pid)) }
	runtime.LockOSThread()
	defer runtime.UnlockOSThread()
	// S_FALSE also succeeds and requires a matching CoUninitialize.
	if err := windows.CoInitializeEx(0, windows.COINIT_MULTITHREADED); err != nil && err != syscall.Errno(1) {
		return ""
	}
	defer windows.CoUninitialize()
	var client *object
	hr, _, _ := createInstance.Call(uintptr(unsafe.Pointer(&classID)), 0, 1, uintptr(unsafe.Pointer(&interfaceID)), uintptr(unsafe.Pointer(&client)))
	if int32(hr) < 0 || client == nil {
		return ""
	}
	defer client.release()
	// Accessibility trees can appear a few frames after the first request.
	// Retry transient missing focus, patterns and empty ranges, not unsafe controls.
	for attempt := 0; attempt < 5 && sameFocus(); attempt++ {
		text, retry := client.focusedText(source, pid, hwnd)
		if !sameFocus() {
			return ""
		}
		if text != "" || !retry {
			return text
		}
		if attempt == 4 {
			if copyCtx != nil && hwnd != 0 && editClass(hwnd) == otherControl {
				return client.copySelection(copyCtx, source, pid, hwnd)
			}
			return ""
		}
		time.Sleep(50 * time.Millisecond)
	}
	return ""
}

// Consume the pattern returned by GetCurrentPattern, including a nil result.
func (pattern *object) selection() string {
	if pattern == nil {
		return ""
	}
	defer pattern.release()
	ranges := pattern.result(5) // GetSelection
	if ranges == nil {
		return ""
	}
	defer ranges.release()
	n, ok := ranges.number(3)
	if !ok || n < 1 || n > 64 {
		return ""
	}
	var parts []string
	for i := int32(0); i < n; i++ {
		selected := ranges.result(4, uintptr(i)) // GetElement
		if selected == nil {
			return ""
		}
		text := selected.rangeText()
		selected.release()
		if text != "" {
			parts = append(parts, text)
		}
	}
	return strings.Join(parts, "\n")
}

func (selected *object) rangeText() string {
	var text *uint16
	hr, _, _ := syscall.SyscallN(selected.method(12), uintptr(unsafe.Pointer(selected)), ^uintptr(0), uintptr(unsafe.Pointer(&text))) // GetText(-1)
	if int32(hr) < 0 || text == nil {
		return ""
	}
	defer freeString.Call(uintptr(unsafe.Pointer(text)))
	size, _, _ := stringLength.Call(uintptr(unsafe.Pointer(text)))
	return normalize(windows.UTF16ToString(unsafe.Slice(text, uint32(size))))
}

func normalize(text string) string {
	return strings.TrimSpace(strings.ReplaceAll(text, "\r\n", "\n"))
}

const (
	editControl     = 50004
	menuItemControl = 50011
	documentControl = 50030
	windowControl   = 50032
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

// The global UIA focus can still point at the desktop or a host pane while
// Chromium enables accessibility. Query only the foreground window's subtree
// and let the provider locate its keyboard focus, never a random text range.
func (client *object) windowFocus(source uintptr, pid uint32) *object {
	if source != Foreground() {
		return nil
	}
	root := client.result(6, source) // ElementFromHandle
	if root == nil {
		return nil
	}
	defer root.release()
	if !root.readable(pid) {
		return nil
	}
	// CreatePropertyCondition(UIA_HasKeyboardFocusPropertyId, VT_BOOL true).
	// Win64 passes a VARIANT by address, Win32 pushes its four words by value.
	const focusID = 30008
	var condition *object
	var hr uintptr
	if unsafe.Sizeof(uintptr(0)) == 8 {
		value := [3]uint64{11, 0xffff, 0}
		hr, _, _ = syscall.SyscallN(client.method(23), uintptr(unsafe.Pointer(client)), focusID, uintptr(unsafe.Pointer(&value)), uintptr(unsafe.Pointer(&condition)))
	} else {
		hr, _, _ = syscall.SyscallN(client.method(23), uintptr(unsafe.Pointer(client)), focusID, 11, 0, 0xffff, 0, uintptr(unsafe.Pointer(&condition)))
	}
	if int32(hr) < 0 || condition == nil {
		return nil
	}
	defer condition.release()
	focus := root.result(5, 4, uintptr(unsafe.Pointer(condition))) // FindFirst(TreeScope_Descendants)
	if focus == nil {
		return nil
	}
	active, ok := focus.number(26)
	if !ok || active == 0 {
		focus.release()
		return nil
	}
	return focus
}

// The second result allows a short retry for a provider that is still starting.
func (client *object) focusedText(source uintptr, pid uint32, hwnd windows.HWND) (string, bool) {
	kind := editClass(hwnd)
	if kind != otherControl {
		// Resolve the exact focused HWND even if global UIA focus is stale.
		if !unmaskedEdit(hwnd) {
			return "", false
		}
		focus := client.result(6, uintptr(hwnd))
		if focus == nil {
			return "", true
		}
		defer focus.release()
		if !focus.readable(pid) {
			return "", false
		}
		if text := focus.result(16, textPatternID).selection(); text != "" {
			return text, false
		}
		if source == Foreground() && focusedWindow(source, pid) == hwnd {
			return editSelection(hwnd, kind), false
		}
		return "", true
	}
	focus := client.result(8) // GetFocusedElement
	if focus != nil {
		defer focus.release()
		if id, ok := focus.number(20); ok && uint32(id) == pid {
			text, retry := client.elementText(focus, source, pid)
			if text != "" || !retry {
				return text, retry
			}
			role, _ := focus.number(21)
			if role != windowControl && role != paneControl {
				return "", true
			}
		}
	}
	local := client.windowFocus(source, pid)
	if local == nil {
		return "", true
	}
	defer local.release()
	return client.elementText(local, source, pid)
}

func (client *object) elementText(focus *object, source uintptr, pid uint32) (string, bool) {
	if !focus.readable(pid) {
		return "", false
	}
	role, ok := focus.number(21)
	if !ok {
		return "", false
	}
	if text := focus.result(16, textPatternID).selection(); text != "" {
		return text, false
	}
	if source != Foreground() {
		return "", false
	}
	switch role {
	case menuItemControl:
		return client.notepadText(source, pid).selection(), true
	case documentControl, editControl, windowControl:
		// A caret is not a selection in an enclosing document.
	default:
		// A link or text run may delegate TextPattern to its document.
		if text := client.parentText(focus, pid); text != "" {
			return text, false
		}
	}
	return "", true
}

func (client *object) parentText(focus *object, pid uint32) string {
	walker := client.result(16) // RawViewWalker
	if walker == nil {
		return ""
	}
	defer walker.release()
	for depth := 0; depth < 10; depth++ {
		parent := walker.result(3, uintptr(unsafe.Pointer(focus))) // GetParentElement
		if parent == nil {
			return ""
		}
		defer parent.release()
		if !parent.readable(pid) {
			return ""
		}
		role, ok := parent.number(21)
		if !ok || role == windowControl {
			return ""
		}
		if role == documentControl || role == editControl {
			hidden, ok := parent.number(38)
			if !ok || hidden != 0 {
				return ""
			}
			return parent.result(16, textPatternID).selection()
		}
		focus = parent
	}
	return ""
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
