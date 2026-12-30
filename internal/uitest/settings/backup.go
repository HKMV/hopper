package settings

import (
	"fmt"
	"testing"
	"time"

	"github.com/HKMV/hopper/internal/uitest"
	"github.com/nsgo-dev/nsgo/core"
	"github.com/nsgo-dev/nsgo/nsgotest"
)

func Backup(t *testing.T, root uitest.View, width int) {
	env := core.Environment{OS: core.OSAndroid, Idiom: core.IdiomTablet, Locale: "en-US", Dark: true}
	if width == 320 {
		env.Idiom = core.IdiomPhone
		env.Locale = "zh-CN"
	} else if width == 1180 {
		env.OS = core.OSWindows
		env.Idiom = core.IdiomDesktop
		env.Dark = false
	}
	a := nsgotest.Start(t, root, nsgotest.Size(core.Points(width), 760), nsgotest.Environment(env))
	controls := uitest.ByID(t, a, 4*time.Second)
	wait := controls.Wait
	press := func(id string) {
		t.Helper()
		wait(id)
		// The backup list loads asynchronously and disables actions during I/O.
		a.WaitUntil(3*time.Second, func() bool { return a.Enabled("id:" + id) })
		a.Press("id:" + id)
		a.Settle()
	}
	scroll := func(id string) { t.Helper(); wait(id); a.ScrollIntoView("id:" + id); press(id) }
	open := func() {
		t.Helper()
		press("settings")
		wait("settings-search")
		a.Type("id:settings-search", "WebDAV")
		a.Settle()
		a.WaitUntil(2*time.Second, func() bool { return !a.Exists("id:settings-appearance") && a.Exists("id:settings-dataTab") })
		press("settings-dataTab")
		wait("backup-settings")
		wait("backup-endpoint")
		a.Settle()
		a.ScrollIntoView("id:backup-local")
		press("backup-local")
	}
	closeSettings := func() {
		t.Helper()
		if a.Exists("id:settings-back") {
			press("settings-back")
		}
		press("close-settings")
		wait("quick-text")
	}
	wait("quick-text")
	a.Resize(core.Points(width), 760)
	a.Type("id:quick-text", "Original")
	press("quick-save")
	wait("item-1")
	open()
	scroll("backup-dav")
	wait("backup-endpoint")
	a.Screenshot(fmt.Sprintf("dav-%d", width))
	scroll("backup-local")
	a.Settle()
	scroll("backup-create")
	wait("backup-restore-0")
	closeSettings()
	a.Type("id:quick-text", "Later")
	press("quick-save")
	wait("item-2")
	open()
	scroll("backup-restore-0")
	press("backup-cancel")
	wait("backup-restore-0")
	scroll("backup-restore-0")
	wait("backup-confirm")
	a.Screenshot(fmt.Sprintf("restore-%d", width))
	press("backup-confirm")
	wait("backup-restore-1")
	closeSettings()
	wait("item-1")
	if a.Exists("id:item-2") {
		t.Fatal("backup restore did not replace the newer task")
	}
	open()
	scroll("backup-restore-0")
	press("backup-confirm")
	wait("backup-restore-2")
	closeSettings()
	wait("item-2")
	wait("item-1")
}

func BackupDiffAndRollback(t *testing.T, root uitest.View) {
	env := core.Environment{OS: core.OSAndroid, Idiom: core.IdiomPhone, Locale: "zh-CN", SafeArea: core.Edges{Top: 24, Bottom: 18}, Dark: true}
	a := nsgotest.Start(t, root, nsgotest.Size(320, 640), nsgotest.Environment(env))
	wait, click := backupControls(t, a)
	wait("quick-text")
	a.Resize(320, 640)
	a.Type("id:quick-text", "初始任务")
	click("quick-save")
	wait("item-1")
	click("settings")
	click("settings-dataTab")
	click("backup-create")
	wait("backup-last")
	click("settings-back")
	click("close-settings")
	wait("quick-text")
	a.Type("id:quick-text", "比对条目")
	click("quick-save")
	wait("item-2")
	click("settings")
	click("settings-dataTab")
	wait("backup-last")
	click("backup-restore-0")
	a.WaitFor("text:需求变更 · 新增 0，修改 0，移除 1", time.Second)
	click("backup-show-diff")
	wait("backup-change-0")
	a.WaitFor("text:移除 · 需求  #2 比对条目", time.Second)
	a.ScrollIntoView("id:backup-change-0")
	a.Settle()
	for _, id := range []string{"backup-cancel", "backup-confirm"} {
		box := a.Find("id:" + id).WindowFrame()
		if box.Size.Height < 44 || box.Origin.Y+box.Size.Height > 622 || box.Origin.X < 0 || box.Origin.X+box.Size.Width > 320 {
			t.Fatalf("bad footer %s %+v", id, box)
		}
	}
	a.Screenshot("backup-diff-mobile")
	click("backup-confirm")
	click("backup-rollback")
	a.WaitFor("text:需求变更 · 新增 1，修改 0，移除 0", time.Second)
	click("backup-confirm")
	wait("backup-restore-2")
	click("settings-back")
	click("close-settings")
	wait("item-2")
}

func BackupScheduleControls(t *testing.T, root uitest.View) {
	env := core.Environment{OS: core.OSWindows, Idiom: core.IdiomDesktop, Locale: "en"}
	a := nsgotest.Start(t, root, nsgotest.Size(1180, 800), nsgotest.Environment(env))
	wait, click := backupControls(t, a)
	wait("quick-text")
	a.Resize(1180, 800)
	click("settings")
	click("settings-dataTab")
	click("backup-automation")
	click("backup-interval")
	click("backup-hours-24")
	click("backup-keep-count")
	click("backup-keep-3")
	click("backup-set-schedule")
	wait("backup-last")
	wait("backup-restore-0")
	a.WaitFor("text:Auto backup · Daily", time.Second)
	click("backup-automation")
	click("backup-interval")
	click("backup-hours-0")
	click("backup-set-schedule")
	a.WaitFor("text:Auto backup · Off", time.Second)
	if a.Exists("id:backup-restore-1") {
		t.Fatal("turning schedule off must not create another backup")
	}
}

func backupControls(t *testing.T, a *nsgotest.App) (func(string), func(string)) {
	controls := uitest.ByID(t, a, 4*time.Second)
	wait := controls.Wait
	click := func(id string) {
		t.Helper()
		wait(id)
		a.WaitUntil(3*time.Second, func() bool { return a.Enabled("id:" + id) })
		switch id {
		case "backup-create", "backup-restore-0", "backup-rollback", "backup-show-diff", "backup-automation", "backup-interval", "backup-keep-count", "backup-set-schedule":
			a.ScrollIntoView("id:" + id)
		}
		a.Press("id:" + id)
		a.Settle()
	}
	return wait, click
}

func BackupFieldSearch(t *testing.T, root uitest.View) {
	env := core.Environment{OS: core.OSAndroid, Idiom: core.IdiomPhone, Locale: "zh-CN", Dark: true}
	a := nsgotest.Start(t, root, nsgotest.Size(320, 440), nsgotest.Environment(env))
	wait, click := backupControls(t, a)
	wait("quick-text")
	a.Resize(320, 440)
	click("settings")
	wait("settings-search")
	a.Type("id:settings-search", "密码")
	a.Settle()
	click("settings-dataTab")
	wait("backup-password")
	a.Settle()
	box := a.Find("id:backup-password").WindowFrame()
	t.Logf("requested password field %+v", box)
	if box.Origin.Y < 0 || box.Origin.Y+box.Size.Height > 440 || box.Size.Height < 44 {
		t.Fatalf("password field outside viewport %+v", box)
	}
	a.Screenshot("backup-search-password")
}
