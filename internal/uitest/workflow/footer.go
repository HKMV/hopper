package workflow

import (
	"testing"
	"time"

	"github.com/HKMV/hopper/internal/uitest"
	"github.com/nsgo-dev/nsgo/core"
	"github.com/nsgo-dev/nsgo/nsgotest"
)

func Footer(t *testing.T, root uitest.View) {
	if nsgotest.Target() != "" {
		t.Skip("requires adjustable keyboard and safe area")
	}
	env := core.Environment{OS: core.OSAndroid, Idiom: core.IdiomTablet, Locale: "en", Dark: true, SafeArea: core.Edges{Top: 24, Bottom: 18}}
	width, height := core.Points(320), core.Points(760)
	a := nsgotest.Start(t, root, nsgotest.Size(width, height), nsgotest.Environment(env))
	controls := uitest.ByID(t, a, 3*time.Second)
	wait, press := controls.Wait, controls.Press
	bar := func(ids ...string) {
		t.Helper()
		a.Settle()
		edge := core.Points(16)
		for _, id := range ids {
			wait(id)
			b := a.Find("id:" + id).WindowFrame()
			bottom := b.Origin.Y + b.Size.Height
			if b.Size.Height < 47.9 || b.Origin.X < edge-1 || b.Origin.X > edge+1 || bottom > height-max(env.KeyboardHeight, env.SafeArea.Bottom) || bottom < height-env.KeyboardHeight-env.SafeArea.Bottom-14 {
				t.Fatalf("%s not in footer at width %v: %+v", id, width, b)
			}
			edge = b.Origin.X + b.Size.Width + 12
		}
		if edge < width-5 || edge > width-3 {
			t.Fatalf("%v ended at %v for width %v", ids, edge-12, width)
		}
	}
	resize := func(w, h core.Points) { width, height = w, h; a.Resize(w, h); a.Settle() }
	press("new")
	uitest.ExpandNew(a)
	wait("text")
	a.Type("id:text", "Check order;Prepare shipment")
	press("open-studio")
	bar("studio-config")
	press("studio-config")
	wait("ai-settings-body")
	env.KeyboardHeight = 300
	a.SetEnvironment(env)
	a.Settle()
	body := a.Find("id:ai-settings-body").WindowFrame()
	if bottom := body.Origin.Y + body.Size.Height; bottom != height-env.KeyboardHeight {
		t.Fatalf("AI settings scroll area ends at %v, expected keyboard at %v", bottom, height-env.KeyboardHeight)
	}
	t.Logf("AI settings scroll area ends at %v, keyboard at %v", body.Origin.Y+body.Size.Height, height-env.KeyboardHeight)
	resize(1024, 768)
	wait("ai-cancel")
	save := a.Find("id:ai-save").WindowFrame()
	if save.Origin.Y+save.Size.Height > height-env.KeyboardHeight || save.Origin.Y < height-env.KeyboardHeight-100 {
		t.Fatalf("tablet save misplaced with keyboard: %+v", save)
	}
	resize(320, 760)
	env.KeyboardHeight = 0
	a.SetEnvironment(env)
	press("ai-back")
	wait("studio-body")
	a.Type("id:studio-body", "R1 Pack order")
	env.KeyboardHeight = 300
	a.SetEnvironment(env)
	bar("studio-config", "studio-confirm")
	if top := a.Find("id:studio-save").WindowFrame().Origin.Y; top < 24 || top > 56 {
		t.Fatalf("save outside mobile header: %v", top)
	}
	env.KeyboardHeight = 0
	a.SetEnvironment(env)
	resize(1024, 768)
	a.WaitFor("text:R1 Pack order", time.Second)
	resize(768, 1024)
	bar("studio-config", "studio-confirm")
	press("studio-confirm")
	bar("studio-config", "studio-next")
	press("studio-back")
	a.ScrollIntoView("id:open-split")
	press("open-split")
	bar("split-prepare", "split-local")
	press("split-prepare")
	bar("split-cancel", "split-config")
	a.Back()
	bar("split-prepare", "split-local")
	press("split-local")
	bar("split-save")
	resize(1024, 768)
	wait("split-title")
	resize(320, 760)
	bar("split-save")
	a.ScrollIntoView("id:split-edit-T1")
	press("split-edit-T1")
	env.KeyboardHeight = 310
	a.SetEnvironment(env)
	bar("split-prev", "split-next")
	press("split-next")
	wait("split-title")
	if got := a.Find("id:split-title").Text; got != "Prepare shipment" {
		t.Fatalf("next candidate title = %q", got)
	}
}
