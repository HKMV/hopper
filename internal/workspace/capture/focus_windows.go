package capture

import "golang.org/x/sys/windows"

var user32 = windows.NewLazySystemDLL("user32.dll")

// Do not steal focus back if the user already switched to another program.
func restoreFocus(panel, source uintptr) {
	if source == 0 || uintptr(windows.GetForegroundWindow()) != panel || !windows.IsWindowVisible(windows.HWND(source)) {
		return
	}
	var pid uint32
	if _, err := windows.GetWindowThreadProcessId(windows.HWND(source), &pid); err != nil || pid == windows.GetCurrentProcessId() {
		return
	}
	if minimized, _, _ := user32.NewProc("IsIconic").Call(source); minimized == 0 {
		user32.NewProc("SetForegroundWindow").Call(source)
	}
}
