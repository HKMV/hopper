package selection

import (
	"fmt"
	"path/filepath"
	"strings"
	"unsafe"

	"golang.org/x/sys/windows"
)

// Application resolves the foreground executable's localized product name.
// Only a display name leaves this function, never a window title or file path.
func Application(source uintptr) string {
	file := processImage(source)
	if file == "" {
		return ""
	}
	if product := productName(file); product != "" {
		return product
	}
	return strings.TrimSuffix(filepath.Base(file), filepath.Ext(file))
}

func processImage(source uintptr) string {
	if source == 0 {
		return ""
	}
	var pid uint32
	windows.GetWindowThreadProcessId(windows.HWND(source), &pid)
	proc, err := windows.OpenProcess(windows.PROCESS_QUERY_LIMITED_INFORMATION, false, pid)
	if err != nil {
		return ""
	}
	defer windows.CloseHandle(proc)
	size := uint32(32768)
	path := make([]uint16, size)
	if windows.QueryFullProcessImageName(proc, 0, &path[0], &size) != nil {
		return ""
	}
	return windows.UTF16ToString(path[:size])
}

func productName(file string) string {
	size, err := windows.GetFileVersionInfoSize(file, nil)
	if err != nil || size == 0 || size > 1<<20 {
		return ""
	}
	data := make([]byte, size)
	block := unsafe.Pointer(&data[0])
	if windows.GetFileVersionInfo(file, 0, size, block) != nil {
		return ""
	}
	var trans *uint16
	var length uint32
	if windows.VerQueryValue(block, `\VarFileInfo\Translation`, unsafe.Pointer(&trans), &length) != nil || length < 4 {
		return ""
	}
	ids := unsafe.Slice(trans, 2)
	key := fmt.Sprintf(`\StringFileInfo\%04x%04x\ProductName`, ids[0], ids[1])
	var name *uint16
	if windows.VerQueryValue(block, key, unsafe.Pointer(&name), &length) != nil || length == 0 {
		return ""
	}
	return strings.TrimSpace(windows.UTF16ToString(unsafe.Slice(name, length)))
}
