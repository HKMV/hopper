package selection

import (
	"testing"
	"unsafe"

	"golang.org/x/sys/windows"
)

func TestEnhancedCopyTargets(t *testing.T) {
	for _, tc := range []struct {
		app, top, child string
		want            uint16
	}{
		{"Unlisted.exe", "CustomWindow", "Canvas", 'C'},
		{"openbitfun-desktop.exe", "NshWindow", "NshWindow", 'C'},
		{`C:\portable\WINC.exe`, "Window Class", "Window Class", insertKey},
		{"DingTalk.exe", "Qt51511QWindowIcon", "Chrome_RenderWidgetHostHWND", 'C'},
		{"cmd.exe", "Window", "View", 0},
		{"NewApp.exe", "Window", "TerminalControl", 0},
		{"NewApp.exe", "ConsoleWindowClass", "View", 0},
		{"NewApp.exe", "PuTTY", "View", 0},
		{"CredentialUIBroker.exe", "Window", "View", 0},
		{"", "Window", "View", 0},
		{"Viewer.exe", "Window", "", 0},
	} {
		if got := copyKey(tc.app, tc.top, tc.child); got != tc.want {
			t.Errorf("%+v got %d", tc, got)
		}
	}
	if copyableRole(menuItemControl) || copyableRole(50000) || !copyableRole(windowControl) || !copyableRole(documentControl) {
		t.Fatal("unexpected UIA eligibility")
	}
}

func TestCopyKeyboardLayout(t *testing.T) {
	for _, key := range []uint16{'C', insertKey} {
		batch := copyInputs(key)
		if unsafe.Sizeof(batch[0]) != 16+3*unsafe.Sizeof(uintptr(0)) {
			t.Fatal("incorrect INPUT size")
		}
		for i, vk := range []uint16{0x11, key, key, 0x11} {
			item := batch[i]
			if item.kind != 1 || item.data.vk != vk || (item.data.flags&1 != 0) != (vk == insertKey) || (item.data.flags&2 != 0) != (i >= 2) {
				t.Fatalf("bad event %d: %+v", i, item)
			}
		}
	}
}

func TestCopyCommand(t *testing.T) {
	for _, scenario := range []string{"success", "clipboard busy", "changed while busy", "no change", "lost focus", "canceled", "failed input", "other writer", "no access"} {
		t.Run(scenario, func(t *testing.T) {
			seq := uintptr(41)
			if scenario == "no access" {
				seq = 0
			}
			sends, reads := 0, 0
			cmd := copyCommand{
				sequence: func() uintptr { return seq },
				send: func(key uint16) bool {
					sends++
					if scenario != "no change" {
						seq++
					}
					return scenario != "failed input"
				},
				read: func(pid uint32, observed uintptr, allowOwnerless bool) (string, bool) {
					reads++
					if pid != 123 || observed != 42 {
						t.Fatal("stale clipboard or wrong owner")
					}
					if scenario == "changed while busy" {
						seq++
						return "", true
					}
					if scenario == "clipboard busy" && reads == 1 {
						return "", true
					}
					if scenario == "other writer" {
						seq++
					}
					return "新选区", false
				},
			}
			got := cmd.run('C', 123, func() bool { return scenario != "canceled" && (scenario != "lost focus" || sends == 0) })
			want := ""
			if scenario == "success" || scenario == "clipboard busy" {
				want = "新选区"
			}
			wantSends, wantReads := 1, 0
			switch scenario {
			case "canceled", "no access":
				wantSends = 0
			case "success", "other writer", "changed while busy":
				wantReads = 1
			case "clipboard busy":
				wantReads = 2
			}
			if got != want || sends != wantSends || reads != wantReads {
				t.Fatalf("got %q, %d copies, %d reads", got, sends, reads)
			}
		})
	}
}

// Use an isolated moveable allocation, never the interactive clipboard.
func TestCopyGlobalText(t *testing.T) {
	value, _ := windows.UTF16FromString(" 选区𠮷\r\n文字 ")
	size := uintptr(len(value)) * 2
	h, _, err := kernel.NewProc("GlobalAlloc").Call(0x42, size)
	if h == 0 {
		t.Fatal(err)
	}
	defer kernel.NewProc("GlobalFree").Call(h)
	ptr, _, err := globalLock.Call(h)
	if ptr == 0 {
		t.Fatal(err)
	}
	moveMemory.Call(ptr, uintptr(unsafe.Pointer(&value[0])), size)
	globalUnlock.Call(h)
	if got := globalText(h); got != "选区𠮷\n文字" {
		t.Fatalf("bad UTF-16: %q", got)
	}
	if globalText(0) != "" {
		t.Fatal("missing format yielded text")
	}
}
