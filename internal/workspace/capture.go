package workspace

import (
	"sync/atomic"
	"time"

	"github.com/HKMV/hopper/internal/selection"
	"github.com/nsgo-dev/nsgo/core"
)

type request struct {
	Active       bool
	Text, Source string
}

type capture struct {
	// A timed-out accessibility provider can still be executing in COM.
	providerBusy     atomic.Bool
	generation       uint64
	scope, binding   *core.Scope
	key              *core.HotKey
	event            *core.Signal[request]
	editing, reading bool
}

func newCapture(cx *core.Scope) *capture {
	return &capture{scope: cx.Child(), event: core.NewSignal(cx, request{})}
}

func (c *capture) enable(on bool) {
	if !selection.Available || on == (c.key != nil) {
		return
	}
	if !on {
		c.binding.Dispose()
		c.binding = nil
		c.reading = false
		c.key = nil
		return
	}
	c.scope.Run(func() {
		c.binding = c.scope.Child()
		c.binding.Run(func() { c.key = c.binding.RegisterHotKey("Ctrl+Alt+H", c.start) })
	})
}

// Only sample the foreground control while it still has focus. A slow provider
// must not hold the UI thread or subsequently overwrite a manual draft.
func (c *capture) start() {
	if c.editing {
		c.scope.OrderFront()
		return
	}
	if c.reading {
		return
	}
	c.reading = true
	scope := c.binding
	generation := c.generation
	source := selection.Foreground()
	go func() {
		r := request{Active: true}
		result := make(chan string, 1)
		if c.providerBusy.CompareAndSwap(false, true) {
			go func() {
				defer c.providerBusy.Store(false)
				result <- selection.Read(source)
			}()
		} else {
			close(result)
		}
		r.Source = selection.Application(source)
		select {
		case r.Text = <-result:
		case <-time.After(1200 * time.Millisecond):
		}
		scope.Post(func() {
			c.reading = false
			if generation != c.generation {
				return
			}
			c.scope.OrderFront()
			if !c.editing {
				c.event.Set(r)
			}
		})
	}()
}

func (w *Workspace) Shortcut() string {
	if !selection.Available {
		return "manual"
	}
	if w.capture.key == nil {
		return "off"
	}
	switch w.capture.key.State() {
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
func (w *Workspace) CaptureRequest() request { return w.capture.event.Get() }
func (w *Workspace) Editing(active bool) {
	if active {
		w.capture.generation++
	}
	w.capture.editing = active
	w.capture.event.Set(request{})
}
