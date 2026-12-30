package workspace

import "github.com/nsgo-dev/nsgo/core"

// HasFinePointer distinguishes a narrow browser with a mouse from a touch device.
func (w *Workspace) HasFinePointer() bool {
	return w.scope.Env().Pointer() == core.PointerFine
}

// ApplyTheme runs on the UI thread. A Button's Tint only colors its icon.
// The native controls, their focus rings and hover states read the palette.
func (w *Workspace) ApplyTheme() {
	theme := core.DefaultTheme()
	indigo := w.Preferences().Theme == "indigo"
	theme.Light = controlPalette(theme.Light, indigo, false)
	theme.Dark = controlPalette(theme.Dark, indigo, true)
	w.scope.SetTheme(theme)
}

func controlPalette(p core.Palette, indigo, dark bool) core.Palette {
	fill, hover, pressed := uint32(0x087465), uint32(0x066556), uint32(0x055347)
	if indigo {
		fill, hover, pressed = 0x554bc0, 0x493eae, 0x39308f
	}
	if dark {
		fill, hover, pressed = 0x69debf, 0x87e4cc, 0x4bc6a7
		if indigo {
			fill, hover, pressed = 0xb6b1ff, 0xc6c1ff, 0xa29bee
		}
		p.AccentText = core.RGB(0x11181d)
		p.Background, p.Surface = core.RGB(0x11181d), core.RGB(0x1c252c)
		p.Text, p.TextMuted = core.RGB(0xf0f5f5), core.RGB(0xa7b8c0)
	} else {
		p.Background, p.Surface = core.RGB(0xf3f6f7), core.RGB(0xffffff)
		p.Text, p.TextMuted = core.RGB(0x172b32), core.RGB(0x586c75)
	}
	p.Accent, p.AccentHover, p.AccentPressed = core.RGB(fill), core.RGB(hover), core.RGB(pressed)
	p.Focus, p.Selection = p.Accent, p.Accent.Faded(0.25)
	p.Colors["accentFill"] = p.Accent
	return p
}
