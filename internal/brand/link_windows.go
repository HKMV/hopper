package brand

import (
	"fmt"
	"log"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"syscall"
	"unsafe"

	"golang.org/x/sys/windows"
)

var (
	shellLinkClass = windows.GUID{Data1: 0x21401, Data4: [8]byte{0xc0, 0, 0, 0, 0, 0, 0, 0x46}}
	shellLinkW     = windows.GUID{Data1: 0x214f9, Data4: shellLinkClass.Data4}
	persistFile    = windows.GUID{Data1: 0x10b, Data4: shellLinkClass.Data4}
	createCOM      = windows.NewLazySystemDLL("ole32.dll").NewProc("CoCreateInstance")
	shellNotify    = windows.NewLazySystemDLL("shell32.dll").NewProc("SHChangeNotify")
)

// The nsgo per-user installer creates exactly these two links. Ignore pins,
// custom icons and shortcuts targeting another installation or executable.
func updateLinks(exe, icon string) {
	for _, folder := range []*windows.KNOWNFOLDERID{windows.FOLDERID_Desktop, windows.FOLDERID_Programs} {
		dir, err := windows.KnownFolderPath(folder, windows.KF_FLAG_DONT_VERIFY)
		if err != nil || dir == "" {
			continue
		}
		path := filepath.Join(dir, "Hopper.lnk")
		info, err := os.Lstat(path)
		if err != nil || !info.Mode().IsRegular() {
			continue
		}
		if err := syncLink(path, exe, icon); err != nil {
			log.Printf("Hopper shortcut: %v", err)
		}
	}
}

// COM slots follow IShellLinkW and IPersistFile, including IUnknown.
type shellObject struct{ table *[21]uintptr }

func (o *shellObject) release() { syscall.SyscallN(o.table[2], uintptr(unsafe.Pointer(o))) }

func result(hr uintptr) error {
	if int32(hr) < 0 {
		return fmt.Errorf("shell link HRESULT 0x%08x", uint32(hr))
	}
	return nil
}

func withLink(fn func(link, file *shellObject) error) error {
	runtime.LockOSThread()
	defer runtime.UnlockOSThread()
	if err := windows.CoInitializeEx(0, windows.COINIT_APARTMENTTHREADED); err != nil && err != syscall.Errno(1) {
		return err
	}
	defer windows.CoUninitialize()
	var link, file *shellObject
	hr, _, _ := createCOM.Call(uintptr(unsafe.Pointer(&shellLinkClass)), 0, 1, uintptr(unsafe.Pointer(&shellLinkW)), uintptr(unsafe.Pointer(&link)))
	if err := result(hr); err != nil {
		return err
	}
	defer link.release()
	hr, _, _ = syscall.SyscallN(link.table[0], uintptr(unsafe.Pointer(link)), uintptr(unsafe.Pointer(&persistFile)), uintptr(unsafe.Pointer(&file)))
	if err := result(hr); err != nil {
		return err
	}
	defer file.release()
	return fn(link, file)
}

func (l *shellObject) setIcon(icon string) error {
	wide, err := windows.UTF16PtrFromString(icon)
	if err != nil {
		return err
	}
	hr, _, _ := syscall.SyscallN(l.table[17], uintptr(unsafe.Pointer(l)), uintptr(unsafe.Pointer(wide)), 0)
	return result(hr)
}

func (l *shellObject) location(method int) (string, error) {
	var buf [32768]uint16
	var index int32
	var hr uintptr
	if method == 3 { // GetPath with SLGP_RAWPATH, without resolving or launching the target.
		hr, _, _ = syscall.SyscallN(l.table[3], uintptr(unsafe.Pointer(l)), uintptr(unsafe.Pointer(&buf[0])), uintptr(len(buf)), 0, 4)
	} else {
		hr, _, _ = syscall.SyscallN(l.table[16], uintptr(unsafe.Pointer(l)), uintptr(unsafe.Pointer(&buf[0])), uintptr(len(buf)), uintptr(unsafe.Pointer(&index)))
		if index != 0 {
			return "", fmt.Errorf("custom icon index %d", index)
		}
	}
	return windows.UTF16ToString(buf[:]), result(hr)
}

// Shell links can expand the 8.3 path returned by os.Executable on Windows.
// Compare file identities when spelling alone cannot establish ownership.
func sameLinkTarget(target, exe string) bool {
	if strings.EqualFold(filepath.Clean(target), filepath.Clean(exe)) {
		return true
	}
	if !filepath.IsAbs(target) || !filepath.IsAbs(exe) || !strings.EqualFold(filepath.VolumeName(target), filepath.VolumeName(exe)) {
		return false
	}
	a, err := os.Stat(target)
	if err != nil {
		return false
	}
	b, err := os.Stat(exe)
	return err == nil && os.SameFile(a, b)
}

func syncLink(path, exe, icon string) error {
	wide, err := windows.UTF16PtrFromString(path)
	if err != nil {
		return err
	}
	return withLink(func(link, file *shellObject) error {
		hr, _, _ := syscall.SyscallN(file.table[5], uintptr(unsafe.Pointer(file)), uintptr(unsafe.Pointer(wide)), 0)
		if err := result(hr); err != nil {
			return err
		}
		target, err := link.location(3)
		if err != nil || !sameLinkTarget(target, exe) {
			return err
		}
		current, err := link.location(16)
		if err != nil || strings.EqualFold(current, icon) {
			return err
		}
		usesDefault := current == "" || sameLinkTarget(current, exe)
		if !usesDefault && !ownedIcon(current, filepath.Dir(icon)) {
			return nil
		}
		// Reuse the packaged icon for the default color. On a fresh install
		// this also avoids rewriting a perfectly good installer-created link.
		if strings.EqualFold(filepath.Base(icon), iconName("")) {
			if usesDefault {
				return nil
			}
			icon = exe
		}
		if err = link.setIcon(icon); err != nil {
			return err
		}
		hr, _, _ = syscall.SyscallN(file.table[6], uintptr(unsafe.Pointer(file)), uintptr(unsafe.Pointer(wide)), 1)
		if err = result(hr); err != nil {
			return err
		}
		// SHCNE_UPDATEITEM | SHCNF_PATHW for this link alone.
		shellNotify.Call(0x2000, 5, uintptr(unsafe.Pointer(wide)), 0)
		return nil
	})
}

func ownedIcon(path, dir string) bool {
	if !strings.EqualFold(filepath.Dir(path), dir) {
		return false
	}
	for key := range palettes {
		if strings.EqualFold(filepath.Base(path), iconName(key)) {
			return true
		}
	}
	return false
}
