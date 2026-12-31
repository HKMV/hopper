package selection

import (
	"context"
	"path/filepath"
	"strings"
	"time"
	"unsafe"

	"golang.org/x/sys/windows"
)

var (
	asyncKey         = user32.NewProc("GetAsyncKeyState")
	sendInput        = user32.NewProc("SendInput")
	sequenceNumber   = user32.NewProc("GetClipboardSequenceNumber")
	clipboardOwner   = user32.NewProc("GetClipboardOwner")
	openClipboard    = user32.NewProc("OpenClipboard")
	closeClipboard   = user32.NewProc("CloseClipboard")
	getClipboardData = user32.NewProc("GetClipboardData")
	kernel           = windows.NewLazySystemDLL("kernel32.dll")
	globalSize       = kernel.NewProc("GlobalSize")
	globalLock       = kernel.NewProc("GlobalLock")
	globalUnlock     = kernel.NewProc("GlobalUnlock")
	moveMemory       = kernel.NewProc("RtlMoveMemory")
)

const insertKey = 0x2d

// Use normal Copy across applications, except where the shortcut could
// interrupt a console, copy files, or expose a credential.
func copyKey(image, class, child string) uint16 {
	if image == "" || class == "" || child == "" {
		return 0
	}
	for _, name := range []string{class, child} {
		lower := strings.ToLower(name)
		if strings.Contains(lower, "terminal") || strings.Contains(lower, "console") || strings.Contains(lower, "mintty") {
			return 0
		}
		switch lower {
		case "cascadia_hosting_window_class", "pseudoconsolewindow", "putty", "vtclass", "#32768", "progman", "workerw", "shell_traywnd":
			return 0
		}
	}
	switch strings.ToLower(filepath.Base(image)) {
	case "conhost.exe", "openconsole.exe", "windowsterminal.exe", "cmd.exe", "powershell.exe", "pwsh.exe",
		"wezterm-gui.exe", "alacritty.exe", "tabby.exe", "xshell.exe", "explorer.exe", "credentialuibroker.exe",
		"keepass.exe", "keepassxc.exe", "1password.exe", "bitwarden.exe":
		return 0
	case "winc.exe":
		return insertKey // Supported by both its editor and its embedded terminal.
	}
	return 'C'
}

func className(hwnd windows.HWND) string {
	var buf [128]uint16
	if _, err := windows.GetClassName(hwnd, &buf[0], int32(len(buf))); err != nil {
		return ""
	}
	return windows.UTF16ToString(buf[:])
}

func (client *object) copySelection(ctx context.Context, source uintptr, pid uint32, hwnd windows.HWND) string {
	if ctx.Err() != nil || source != Foreground() || pid == windows.GetCurrentProcessId() {
		return ""
	}
	key := copyKey(processImage(source), className(windows.HWND(source)), className(hwnd))
	if key == 0 {
		return ""
	}
	current := func() bool {
		return ctx.Err() == nil && source == Foreground() && focusedWindow(source, pid) == hwnd
	}
	for current() && keysHeld(key) {
		time.Sleep(10 * time.Millisecond)
	}
	if !current() {
		return ""
	}
	// UIA can still report a different process after a focus change. In that
	// case require the actual keyboard focus in the foreground subtree.
	focus := client.result(8)
	if focus != nil {
		id, ok := focus.number(20)
		if !ok || uint32(id) != pid {
			focus.release()
			focus = nil
		}
	}
	if focus == nil {
		focus = client.windowFocus(source, pid)
	}
	if focus == nil {
		return ""
	}
	defer focus.release()
	if !focus.readable(pid) {
		return ""
	}
	role, ok := focus.number(21)
	if !ok || !copyableRole(role) {
		return ""
	}
	return (copyCommand{send: sendCopy, sequence: clipboardSequence, read: copiedText}).run(key, pid, current)
}

func copyableRole(role int32) bool {
	// A chat message may be a list item. Skip buttons, toggles and menus.
	switch role {
	case 50000, 50002, 50009, 50010, menuItemControl, 50013:
		return false
	}
	return true
}

// Keep the one-shot sequence check independently testable without touching the desktop.
type copyCommand struct {
	send     func(uint16) bool
	sequence func() uintptr
	read     func(uint32, uintptr, bool) (string, bool)
}

func (cmd copyCommand) run(key uint16, pid uint32, current func() bool) string {
	before := cmd.sequence()
	if before == 0 || !current() || cmd.sequence() != before || !cmd.send(key) {
		return ""
	}
	sent := time.Now()
	deadline := sent.Add(400 * time.Millisecond)
	var observed uintptr
	for current() && time.Now().Before(deadline) {
		seq := cmd.sequence()
		if observed != 0 && observed != seq {
			return ""
		}
		if seq != before && seq != 0 {
			observed = seq
			text, busy := cmd.read(pid, seq, time.Since(sent) < 120*time.Millisecond)
			if !busy {
				if current() && cmd.sequence() == seq {
					return text
				}
				return ""
			}
		}
		time.Sleep(10 * time.Millisecond)
	}
	return ""
}

func keysHeld(key uint16) bool {
	for _, vk := range [...]uintptr{0x10, 0x11, 0x12, 0x5b, 0x5c, 'H', uintptr(key)} {
		if state, _, _ := asyncKey.Call(vk); state&0x8000 != 0 {
			return true
		}
	}
	return false
}

// INPUT has a pointer-aligned union sized for MOUSEINPUT, even for KEYBDINPUT.
type keyboardInput struct {
	kind uint32
	data struct {
		vk, scan         uint16
		flags, timestamp uint32
		extra            uintptr
		padding          [8]byte
	}
}

func copyInputs(key uint16) [4]keyboardInput {
	var inputs [4]keyboardInput
	for i, vk := range [...]uint16{0x11, key, key, 0x11} {
		inputs[i].kind = 1
		inputs[i].data.vk = vk
		if vk == insertKey {
			inputs[i].data.flags |= 1 // EXTENDEDKEY
		}
		if i >= 2 {
			inputs[i].data.flags |= 2 // KEYUP
		}
	}
	return inputs
}

func sendCopy(key uint16) bool {
	if keysHeld(key) {
		return false
	}
	inputs := copyInputs(key)
	size := unsafe.Sizeof(inputs[0])
	n, _, _ := sendInput.Call(4, uintptr(unsafe.Pointer(&inputs[0])), size)
	if n > 0 && n < 4 {
		// Release only keys this batch pressed.
		first := 3
		if n == 2 {
			first = 2
		}
		sendInput.Call(uintptr(4-first), uintptr(unsafe.Pointer(&inputs[first])), size)
	}
	return n == 4
}

func clipboardSequence() uintptr {
	seq, _, _ := sequenceNumber.Call()
	return seq
}

// This mode deliberately behaves like Copy. Never inspect or restore the old
// clipboard. Do not replace newer data, including files and non-text formats.
func copiedText(pid uint32, seq uintptr, allowOwnerless bool) (text string, busy bool) {
	if ok, _, _ := openClipboard.Call(0); ok == 0 {
		return "", true
	}
	defer closeClipboard.Call()
	if clipboardSequence() != seq {
		return "", false
	}
	owner, _, _ := clipboardOwner.Call()
	// Some libraries, including arboard, use OpenClipboard(NULL).
	if owner == 0 && !allowOwnerless {
		return "", false
	}
	if owner != 0 {
		var id uint32
		if _, err := windows.GetWindowThreadProcessId(windows.HWND(owner), &id); err != nil || id != pid {
			return "", false
		}
	}
	h, _, _ := getClipboardData.Call(13) // CF_UNICODETEXT
	return globalText(h), false
}

func globalText(h uintptr) string {
	if h == 0 {
		return ""
	}
	size, _, _ := globalSize.Call(h)
	if size < 2 || size > 2<<20 {
		return ""
	}
	ptr, _, _ := globalLock.Call(h)
	if ptr == 0 {
		return ""
	}
	defer globalUnlock.Call(h)
	buf := make([]uint16, size/2)
	defer clear(buf)
	moveMemory.Call(uintptr(unsafe.Pointer(&buf[0])), ptr, uintptr(len(buf))*2)
	return normalize(windows.UTF16ToString(buf))
}
