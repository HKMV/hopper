// Package updates keeps Hopper's update flow alive across settings navigation.
package updates

import (
	"context"
	"os"
	"path/filepath"
	"runtime"

	"github.com/nsgo-dev/nsgo/core"
	"github.com/nsgo-dev/nsgo/updater"
)

const preference = "hopper.updates.mode"

type status struct {
	Phase, Version                             string
	Startup, Automatic, CanInstall, Background bool
	Percent                                    int
}

type Updates struct {
	cx        *core.Scope
	ctx       context.Context
	state     *core.Signal[status]
	candidate updater.Update
	started   bool
	storage   core.Storage
}

func New(cx *core.Scope) *Updates {
	cap := updater.CapabilityOf(cx)
	auto := cap.Managed == updater.ManagedSelf && !cx.Env().Simulated()
	switch cx.Env().OS() {
	case core.OSWindows:
		// Inno Setup owns the compact installation, which NSGo sees as portable.
		if cap.Origin.Kind == updater.OriginPortable {
			_, err := os.Stat(filepath.Join(filepath.Dir(cap.Origin.Path), "unins000.dat"))
			auto = auto && os.IsNotExist(err)
		}
	case core.OSMacOS:
		auto = auto && core.UpdaterStatus(cx).ReadsManifest
	case core.OSLinux, core.OSAndroid:
	default:
		auto = false
	}
	initial := status{Phase: "idle", CanInstall: auto}
	return &Updates{cx: cx, ctx: cx.Context(), storage: cx.Storage(), state: core.NewSignal(cx, initial)}
}

func (u *Updates) UpdateStatus() status {
	s := u.state.Get()
	if s.Phase == "downloading" {
		s.Percent = int(core.UpdaterStatus(u.cx).Fraction() * 100)
	}
	return s
}

// The preferences belong to this device, outside shared workspace backups.
func (u *Updates) ConfigureUpdates(ctx context.Context, startup, automatic bool) bool {
	mode := "notify"
	if !startup {
		mode = "off"
	} else if automatic {
		mode = "auto"
	}
	// IndexedDB needs to yield to the browser while its transaction commits.
	// Native storage notifies graph observers synchronously on the calling thread.
	if runtime.GOOS == "js" {
		if u.storage.SetItem(preference, mode) != nil {
			return false
		}
		u.cx.Post(func() { u.apply(mode) })
		return true
	}
	saved := make(chan bool, 1)
	u.cx.Post(func() {
		ok := u.storage.SetItem(preference, mode) == nil
		if ok {
			u.apply(mode)
		}
		saved <- ok
	})
	select {
	case ok := <-saved:
		return ok
	case <-ctx.Done():
		return false
	}
}

func (u *Updates) apply(mode string) {
	s := u.state.GetUntracked()
	s.Startup = mode != "off"
	s.Automatic = mode == "auto" && s.CanInstall
	if !s.Automatic && s.Phase == "scheduled" {
		core.DiscardStagedUpdate(u.cx)
		s.Phase = "available"
	}
	if !s.Startup {
		s.Background = false
	}
	u.state.Set(s)
}

// StartUpdates runs only once. nsgo.yaml disables NSGo's separate daily scheduler.
func (u *Updates) StartUpdates() {
	if u.started {
		return
	}
	u.started = true
	// Workspace.Load has asynchronously opened IndexedDB by this point. Reading
	// it in the TSX constructor would block the browser's startup callbacks.
	mode, _ := u.storage.GetItem(preference)
	u.apply(mode)
	managed := updater.CapabilityOf(u.cx).Managed
	if !u.state.GetUntracked().Startup || managed == updater.ManagedDevelopment ||
		(managed == updater.ManagedUnavailable && (runtime.GOOS == "js" || core.App().Development)) {
		return
	}
	u.check(true)
}

func (u *Updates) CheckUpdates() { u.check(false) }

func (u *Updates) check(background bool) {
	s := u.state.GetUntracked()
	switch s.Phase {
	case "checking", "downloading", "ready", "scheduled", "installing", "installError":
		return
	}
	u.candidate = updater.Update{}
	s.Phase, s.Version, s.Background = "checking", "", background
	u.state.Set(s)
	cap := updater.CapabilityOf(u.cx)
	web := u.cx.Env().OS() == core.OSWeb
	if !web && (u.cx.Env().OS() == core.OSIOS || (cap.Managed != updater.ManagedSelf && cap.Managed != updater.ManagedPage)) {
		u.github()
		return
	}
	updater.Find(u.cx, background, func(found updater.Update) {
		if u.cx.Disposed() {
			return
		}
		s := u.state.GetUntracked()
		switch {
		case found.Err != nil && !web:
			u.github()
			return
		case found.Err != nil || found.Managed == updater.ManagedDevelopment || found.Managed == updater.ManagedChannel || found.Managed == updater.ManagedStore:
			s.Phase = "checkError"
		case !found.Found():
			s.Phase = "current"
		case found.Restart:
			u.candidate = found
			s.Phase = "reload"
		case found.Size > 0 && s.CanInstall:
			u.candidate = found
			s.Phase, s.Version = "available", found.Version
		default:
			s.Phase, s.Version = "manual", found.Version
		}
		u.state.Set(s)
		if s.Phase == "available" && s.Background && s.Automatic {
			u.DownloadUpdate()
		}
	})
}

// Only an opaque Update returned by NSGo may be downloaded or installed.
func (u *Updates) DownloadUpdate() {
	s := u.state.GetUntracked()
	if s.Phase != "available" && s.Phase != "reload" {
		return
	}
	s.Phase = "downloading"
	u.state.Set(s)
	updater.Download(u.cx, u.candidate, func(err error) {
		if u.cx.Disposed() {
			return
		}
		s := u.state.GetUntracked()
		switch {
		case err != nil:
			s.Phase = "downloadError"
		case s.Automatic && u.cx.Env().OS() != core.OSAndroid:
			updater.InstallOnQuit(u.cx)
			s.Phase = "scheduled"
		default:
			s.Phase = "ready"
		}
		u.state.Set(s)
		if err == nil && u.candidate.Restart {
			u.InstallUpdate()
		}
	})
}

func (u *Updates) InstallUpdate() {
	s := u.state.GetUntracked()
	if s.Phase != "ready" && s.Phase != "scheduled" && s.Phase != "installError" {
		return
	}
	s.Phase = "installing"
	u.state.Set(s)
	updater.Install(u.cx, func(err error) {
		if u.cx.Disposed() {
			return
		}
		s := u.state.GetUntracked()
		// Android hands off to the system installer, where the user can still cancel.
		s.Phase = "ready"
		if err != nil {
			s.Phase = "installError"
		}
		u.state.Set(s)
	})
}
