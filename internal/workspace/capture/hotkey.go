// Package capture handles global shortcuts and selected text without overwriting an active draft.
package capture

import (
	"time"

	"github.com/HKMV/hopper/internal/selection"
	"github.com/HKMV/hopper/internal/workspace/store"
	"github.com/nsgo-dev/nsgo/core"
)

// Provider snapshots the active window synchronously, then reads its selection and name off the UI thread.
type Provider struct {
	Foreground  func() uintptr
	Read        func(uintptr) string
	Application func(uintptr) string
}

// Register binds the desktop shortcut on the owning UI thread.
var Register = core.NewKey("hopper.capture.register", (*core.Scope).RegisterHotKey)

var Source = core.NewKey("hopper.selection", Provider{
	Foreground: selection.Foreground, Read: selection.Read, Application: selection.Application,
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
		c.generation++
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
	go func() {
		r := c.collect(source)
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

func (c *Hotkey) collect(source uintptr) request {
	r := request{Active: true}
	if source == 0 {
		return r
	}
	text := lookup(c.readers, c.provider.Read, source)
	name := lookup(c.names, c.provider.Application, source)
	timeout := time.NewTimer(1200 * time.Millisecond)
	defer timeout.Stop()
	select {
	case r.Text = <-text:
	case <-timeout.C:
	}
	select {
	case r.Source = <-name:
	case <-time.After(120 * time.Millisecond):
	}
	return r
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
	c.generation++
	c.protected = true
}

// FinishCapture releases just this form. Never restore or navigate the main window.
func (c *Hotkey) FinishCapture() {
	c.generation++
	c.protected = false
	if h, ok := c.panel.NativeHandle(); ok {
		restoreFocus(h.Handle, c.source)
	}
	c.source = 0
	c.event.Set(request{})
}
