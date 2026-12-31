// Package capture handles global shortcuts and selected text without overwriting an active draft.
package capture

import (
	"context"
	"time"

	"github.com/HKMV/hopper/internal/selection"
	"github.com/HKMV/hopper/internal/workspace/store"
	"github.com/nsgo-dev/nsgo/core"
)

// Provider snapshots the active window synchronously, then reads its selection and name off the UI thread.
type Provider struct {
	Foreground   func() uintptr
	Read         func(uintptr) string
	ReadWithCopy func(context.Context, uintptr) string
	Application  func(uintptr) string
}

// Register binds the desktop shortcut on the owning UI thread.
var Register = core.NewKey("hopper.capture.register", (*core.Scope).RegisterHotKey)

var Source = core.NewKey("hopper.selection", Provider{
	Foreground: selection.Foreground, Read: selection.Read,
	ReadWithCopy: selection.ReadWithCopy, Application: selection.Application,
})

type request struct {
	Active       bool
	Text, Source string
}

type Hotkey struct {
	db       *store.Session
	provider Provider
	// A timed-out accessibility provider can still be executing in COM.
	readers, names     chan struct{}
	generation         uint64
	cancel             context.CancelFunc
	scope, binding     *core.Scope
	key                *core.HotKey
	event              *core.Signal[request]
	protected, reading bool
	panel              *core.Window
	source             uintptr
}

func New(cx *core.Scope, db *store.Session) *Hotkey {
	c := &Hotkey{
		db:       db,
		provider: Source.Use(cx),
		scope:    cx.Child(),
		event:    core.NewSignal(cx, request{}),
		readers:  make(chan struct{}, 2),
		names:    make(chan struct{}, 1),
	}
	cx.Cleanup(c.invalidate)
	owner.Provide(cx, c)
	return c
}

func (c *Hotkey) ApplyShortcut() {
	on := !c.db.Snapshot().Prefs.NoShortcut
	if !selection.Available || on == (c.key != nil) {
		return
	}
	if !on {
		c.binding.Dispose()
		c.binding = nil
		c.reading = false
		c.invalidate()
		c.key = nil
		return
	}
	c.scope.Run(func() {
		c.binding = c.scope.Child()
		c.binding.Run(func() { c.key = Register.Use(c.binding)(c.binding, "Ctrl+Alt+H", c.start) })
	})
}

// Only sample the foreground control while it still has focus. A slow provider
// must not hold the UI thread or subsequently overwrite a manual draft.
func (c *Hotkey) start() {
	if c.protected {
		c.panel.Focus()
		return
	}
	if c.reading {
		return
	}
	source := c.provider.Foreground()
	if h, ok := c.panel.NativeHandle(); ok && h.Handle == source {
		return
	}
	c.reading = true
	scope := c.binding
	generation := c.generation
	allowCopy := c.CopyCaptureEnabled()
	ctx, cancel := context.WithTimeout(context.Background(), 1200*time.Millisecond)
	c.cancel = cancel
	go func() {
		r := c.collect(ctx, source, allowCopy)
		cancel()
		scope.Post(func() {
			c.reading = false
			if generation != c.generation {
				return
			}
			c.source = source
			c.protected = r.Text != ""
			c.panel.Focus() // A retry reuses the existing empty panel.
			c.event.Set(r)
		})
	}()
}

// A stuck COM call cannot be canceled. Leave one slot for a subsequent retry,
// and bound product-name lookup independently so it never holds up the editor.
func lookup(slots chan struct{}, fn func(uintptr) string, source uintptr) <-chan string {
	result := make(chan string, 1)
	select {
	case slots <- struct{}{}:
		go func() {
			value := fn(source)
			<-slots
			result <- value
		}()
	default:
		close(result)
	}
	return result
}

func (c *Hotkey) invalidate() {
	c.generation++
	if c.cancel != nil {
		c.cancel()
		c.cancel = nil
	}
}

func (c *Hotkey) collect(ctx context.Context, source uintptr, allowCopy bool) request {
	r := request{Active: true}
	if source == 0 {
		return r
	}
	read := c.provider.Read
	if allowCopy && c.provider.ReadWithCopy != nil {
		read = func(h uintptr) string { return c.provider.ReadWithCopy(ctx, h) }
	}
	text := lookup(c.readers, read, source)
	name := lookup(c.names, c.provider.Application, source)
	select {
	case r.Text = <-text:
	case <-ctx.Done():
	}
	select {
	case r.Source = <-name:
	case <-time.After(120 * time.Millisecond):
	}
	return r
}

// CopyCaptureEnabled is local to this installation and never included in backups.
func (c *Hotkey) CopyCaptureEnabled() bool {
	mode, _ := c.scope.Storage().GetItem("hopper.capture.copy")
	return selection.Available && mode == "on"
}

func (c *Hotkey) Shortcut() string {
	if !selection.Available {
		return "manual"
	}
	if c.key == nil {
		return "off"
	}
	switch c.key.State() {
	case core.HotKeyRegistered:
		return "ready"
	case core.HotKeyTaken:
		return "taken"
	case core.HotKeyUnsupported:
		return "manual"
	default:
		return "pending"
	}
}

// Active distinguishes a manual fallback from no pending request.
func (c *Hotkey) CaptureRequest() request { return c.event.Get() }

// ProtectCapture prevents retries from overwriting changes made in the floating form.
func (c *Hotkey) ProtectCapture() {
	c.invalidate()
	c.protected = true
}

// FinishCapture releases just this form. Never restore or navigate the main window.
func (c *Hotkey) FinishCapture() {
	c.invalidate()
	c.protected = false
	if h, ok := c.panel.NativeHandle(); ok {
		restoreFocus(h.Handle, c.source)
	}
	c.source = 0
	c.event.Set(request{})
}
