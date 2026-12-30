// Package uitest provides shared nsgo test interactions for Hopper.
package uitest

import (
	"testing"
	"time"

	"github.com/nsgo-dev/nsgo/core"
	"github.com/nsgo-dev/nsgo/nsgotest"
)

// View is the root passed to nsgotest.Start by the application test entry points.
type View = func(*core.Scope) core.Node

// Controls keeps the deadline for finding a control separate from any
// animation or layout settling required by a particular interaction.
type Controls struct {
	t       *testing.T
	app     *nsgotest.App
	timeout time.Duration
}

func ByID(t *testing.T, app *nsgotest.App, timeout time.Duration) Controls {
	return Controls{t: t, app: app, timeout: timeout}
}

func (c Controls) Wait(id string) {
	c.t.Helper()
	c.app.WaitFor("id:"+id, c.timeout)
}

func (c Controls) Press(id string) {
	c.t.Helper()
	c.Wait(id)
	c.app.Press("id:" + id)
}

func (c Controls) PressAndSettle(id string) {
	c.t.Helper()
	c.Press(id)
	c.app.Settle()
}

func (c Controls) ScrollAndPress(id string) {
	c.t.Helper()
	c.Wait(id)
	c.app.ScrollIntoView("id:" + id)
	c.app.Press("id:" + id)
}

func (c Controls) ScrollAndPressAndSettle(id string) {
	c.t.Helper()
	c.ScrollAndPress(id)
	c.app.Settle()
}
