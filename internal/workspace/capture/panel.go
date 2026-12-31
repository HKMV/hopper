package capture

import (
	"github.com/nsgo-dev/nsgo-tsx/pkg/tsx"
	"github.com/nsgo-dev/nsgo/core"
)

var owner = core.NewKey[*Hotkey]("hopper.capture", nil)

func init() {
	tsx.Register("hopper/panel", map[string]core.Node{"CapturePanel": panel{}})
}

// The TSX form shares the workspace, but its inputs and key bindings belong to
// a separate native surface. Unmounting this node disposes just that surface.
type panel struct {
	Children         []core.Node
	OnCancel, OnSave func()
}

func (p panel) Render(cx *core.Scope) core.Node {
	c := owner.Use(cx)
	frame := panelFrame(cx.Env().Display().VisibleFrame)
	w := cx.OpenPanel(core.PanelOptions{
		Key: "hopper.capture", Width: frame.Width, Height: frame.Height,
		Frame: frame, Floating: true, NoAnimation: true, Transparent: true,
	}, func(root *core.Scope) core.Node {
		root.OnKeyWith("ctrl+enter", core.KeyOptions{When: core.KeyAlways}, p.OnSave)
		root.OnKeyWith("escape", core.KeyOptions{When: core.KeyAlways}, p.OnCancel)
		return core.View{Class: "flex-1", TestID: "capture-panel", Children: p.Children}
	})
	if w != nil {
		c.panel = w
		cx.Cleanup(func() { c.panel = nil })
		w.OnClosing(cx, func(e *core.WindowClosing) {
			e.Cancel()
			p.OnCancel()
		})
		w.Focus()
	}
	return nil
}

func panelFrame(area core.Bounds) core.WindowFrame {
	f := core.WindowFrame{Width: 640, Height: 480}
	if area.Size.Width > 0 && area.Size.Height > 0 {
		f.Width = min(f.Width, area.Size.Width)
		f.Height = min(f.Height, area.Size.Height)
		f.X = area.Origin.X + (area.Size.Width-f.Width)/2
		f.Y = area.Origin.Y + (area.Size.Height-f.Height)/2
		f.Move = true
	}
	return f
}
