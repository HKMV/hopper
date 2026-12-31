// Package tray handles desktop window close requests without intercepting application quits.
package tray

import (
	"bytes"
	"context"
	"image/png"

	"github.com/HKMV/hopper/internal/brand"
	"github.com/nsgo-dev/nsgo/core"
)

const preference = "hopper.ui.closeAction"

type Tray struct {
	cx               *core.Scope
	window           *core.Window
	icon             *core.Tray
	pending          *core.Signal[bool]
	logo, show, quit string
}

func New(cx *core.Scope) *Tray {
	t := &Tray{cx: cx, pending: core.NewSignal(cx, false)}
	switch cx.Env().OS() {
	case core.OSWindows, core.OSMacOS, core.OSLinux:
		t.window = cx.CurrentWindow()
	}
	if t.window == nil {
		return t
	}
	t.window.OnClosing(cx, func(event *core.WindowClosing) {
		if event.Canceled() || t.icon == nil {
			return
		}
		if t.pending.GetUntracked() {
			event.Cancel()
			return
		}
		action := t.CloseAction()
		if action == "quit" {
			return
		}
		event.Cancel()
		if action == "tray" && t.TrayVisible() {
			t.window.Hide()
			return
		}
		if cx.Env().Minimized() {
			t.window.Focus()
		}
		t.pending.Set(true)
	})
	// If the shell loses its tray host, never strand a hidden workspace.
	cx.Effect(func() {
		if !t.window.Visible() && !t.window.Closed() && !t.TrayVisible() {
			t.window.Show()
		}
	})
	return t
}

// UpdateTray follows the current logo and locale without recreating the icon.
func (t *Tray) UpdateTray(logo, name, show, quit string) {
	if t.window == nil {
		return
	}
	t.show, t.quit = show, quit
	if t.icon != nil && t.logo == logo {
		return
	}
	image, err := core.RasterizeSVG(brand.Mark(logo), 48, 48, 0)
	var data bytes.Buffer
	if err != nil || png.Encode(&data, image) != nil {
		return
	}
	t.logo = logo
	if t.icon != nil {
		t.icon.SetIcon(data.Bytes(), false)
		return
	}
	t.icon = t.cx.NewTray(core.TrayOptions{
		Icon: data.Bytes(), Tooltip: name, OnClick: t.window.Focus,
		Menu: func() []core.MenuItem {
			return []core.MenuItem{
				{Label: t.show, OnSelect: t.window.Focus},
				{Separator: true},
				{Label: t.quit, OnSelect: t.cx.RequestQuit},
			}
		},
	})
}

func (t *Tray) TrayVisible() bool    { return t.icon.Visible() }
func (t *Tray) CloseRequested() bool { return t.pending.Get() }

func (t *Tray) CloseAction() string {
	if t.icon == nil {
		return ""
	}
	action, _ := t.cx.Storage().GetItem(preference)
	if action == "tray" || action == "quit" {
		return action
	}
	return "ask"
}

// SaveCloseAction commits the device preference before a remembered quit.
// Storage notifies its reactive readers on the owning UI thread.
func (t *Tray) SaveCloseAction(ctx context.Context, action string) bool {
	if action != "ask" && action != "tray" && action != "quit" {
		return false
	}
	saved := make(chan bool, 1)
	t.cx.Post(func() {
		if t.icon == nil || (action == "tray" && !t.TrayVisible()) {
			saved <- false
			return
		}
		saved <- t.cx.Storage().SetItem(preference, action) == nil
	})
	select {
	case ok := <-saved:
		return ok
	case <-ctx.Done():
		return false
	}
}

func (t *Tray) ResolveClose(action string) {
	if !t.pending.GetUntracked() || (action == "tray" && !t.TrayVisible()) {
		return
	}
	t.pending.Set(false)
	switch action {
	case "tray":
		t.window.Hide()
	case "quit":
		t.cx.RequestQuit()
	}
}
