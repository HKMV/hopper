package brand

import (
	"bytes"
	"encoding/binary"
	"fmt"
	"image/png"
	"log"
	"os"
	"path/filepath"
	"unsafe"

	"github.com/nsgo-dev/nsgo/core"
	"golang.org/x/sys/windows"
)

var (
	user32      = windows.NewLazySystemDLL("user32.dll")
	loadImage   = user32.NewProc("LoadImageW")
	sendMessage = user32.NewProc("SendMessageW")
	destroyIcon = user32.NewProc("DestroyIcon")
)

// Bind accepts changes from the serialized database writer. Window operations run
// on the owning UI thread, including when the handle arrives after the database.
func Bind(cx *core.Scope) func(string) {
	path := core.NewSignal(cx, "")
	cx.Effect(func() {
		handle, ok := cx.Env().NativeWindow()
		file := path.Get()
		if !ok || handle.Kind != core.NativeHandleWin32 || file == "" {
			return
		}
		release, err := setWindowIcons(handle.Handle, file)
		if err != nil {
			log.Print(err)
			return
		}
		cx.Cleanup(release)
	})
	return func(key string) {
		dir := cx.DataDir()
		if dir == "" {
			return
		}
		file, err := iconFile(dir, key)
		if err != nil {
			log.Print(err)
			return
		}
		cx.Post(func() { path.Set(file) })
		exe, err := os.Executable()
		if err == nil {
			updateLinks(exe, file)
		}
	}
}

func iconName(key string) string {
	if key == "" {
		return "hopper.ico"
	}
	return "hopper-" + key + ".ico"
}

// A separate path per palette prevents Explorer from reusing the previous image.
func iconFile(dir, key string) (string, error) {
	if _, ok := palettes[key]; !ok {
		key = ""
	}
	path := filepath.Join(dir, iconName(key))
	if info, err := os.Stat(path); err == nil && info.Size() > 0 {
		return path, nil
	}
	mark := Mark(key)
	sizes := [...]int{16, 20, 24, 32, 40, 48, 64, 256}
	// ICONDIR and one ICONDIRENTRY per PNG. A zero dimension denotes 256.
	header := make([]byte, 6+16*len(sizes))
	header[2], header[4] = 1, byte(len(sizes))
	var images bytes.Buffer
	for i, n := range sizes {
		img, err := core.RasterizeSVG(mark, n, n, core.Color(0))
		if err != nil {
			return "", err
		}
		entry := header[6+16*i:]
		entry[0], entry[1], entry[4], entry[6] = byte(n), byte(n), 1, 32
		offset := images.Len()
		if err = png.Encode(&images, img); err != nil {
			return "", err
		}
		binary.LittleEndian.PutUint32(entry[8:], uint32(images.Len()-offset))
		binary.LittleEndian.PutUint32(entry[12:], uint32(len(header)+offset))
	}
	tmp, err := os.CreateTemp(dir, "hopper-*.tmp")
	if err != nil {
		return "", err
	}
	defer os.Remove(tmp.Name())
	_, err = tmp.Write(append(header, images.Bytes()...))
	if closeErr := tmp.Close(); err == nil {
		err = closeErr
	}
	if err == nil {
		err = os.Rename(tmp.Name(), path)
	}
	return path, err
}

// Only destroy handles created here. The original class icons belong to nsgo.
func setWindowIcons(hwnd uintptr, file string) (func(), error) {
	path, err := windows.UTF16PtrFromString(file)
	if err != nil {
		return nil, err
	}
	var icons, previous [2]uintptr
	sizes := [2]uintptr{16, 32}
	dpiForWindow := user32.NewProc("GetDpiForWindow")
	metric := user32.NewProc("GetSystemMetricsForDpi")
	if dpiForWindow.Find() == nil && metric.Find() == nil {
		dpi, _, _ := dpiForWindow.Call(hwnd)
		if dpi != 0 {
			sizes[0], _, _ = metric.Call(49, dpi) // SM_CXSMICON
			sizes[1], _, _ = metric.Call(11, dpi) // SM_CXICON
		}
	}
	for i, n := range sizes {
		icon, _, e := loadImage.Call(0, uintptr(unsafe.Pointer(path)), 1, n, n, 0x10)
		if icon == 0 {
			if icons[0] != 0 {
				destroyIcon.Call(icons[0])
			}
			return nil, fmt.Errorf("load Hopper icon: %w", e)
		}
		icons[i] = icon
	}
	const wmSetIcon = 0x80
	for i, icon := range icons {
		previous[i], _, _ = sendMessage.Call(hwnd, wmSetIcon, uintptr(i), icon)
	}
	return func() {
		for i, icon := range icons {
			current, _, _ := sendMessage.Call(hwnd, 0x7f, uintptr(i), 0)
			if current == icon {
				sendMessage.Call(hwnd, wmSetIcon, uintptr(i), previous[i])
			}
			destroyIcon.Call(icon)
		}
	}, nil
}
