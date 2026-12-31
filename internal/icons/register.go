// Package icons registers Hopper and Lucide icons for the TSX runtime.
package icons

import (
	"github.com/HKMV/hopper/internal/brand"

	tsxui "github.com/nsgo-dev/nsgo-tsx/pkg/ui"
	"github.com/nsgo-dev/nsgo/core"
	"github.com/nsgo-dev/nsgo/icons/lucide"
)

func logo(key string) func() *core.SVG {
	mark := brand.Mark(key)
	return func() *core.SVG { return mark }
}

func init() {
	tsxui.Icons(map[string]func() *core.SVG{
		"hopper":               logo(""),
		"hopper-indigo":        logo("indigo"),
		"hopper-coral":         logo("coral"),
		"hopper-violet":        logo("violet"),
		"hopper-graphite":      logo("graphite"),
		"search":               lucide.Search,
		"inbox":                lucide.Inbox,
		"columns-3":            lucide.Columns3,
		"users":                lucide.Users,
		"chart-no-axes-column": lucide.ChartNoAxesColumn,
		"x":                    lucide.X,
		"file-text":            lucide.FileText,
		"calendar-days":        lucide.CalendarDays,
		"database":             lucide.Database,
		"code":                 lucide.Code,
		"download":             lucide.Download,
		"info":                 lucide.Info,
		"circle-alert":         lucide.CircleAlert,
		"settings":             lucide.Settings,
		"palette":              lucide.Palette,
		"sliders-horizontal":   lucide.SlidersHorizontal,
		"sparkles":             lucide.Sparkles,
		"plus":                 lucide.Plus,
		"clipboard-list":       lucide.ClipboardList,
		"chevron-left":         lucide.ChevronLeft,
		"chevron-right":        lucide.ChevronRight,
		"chevron-up":           lucide.ChevronUp,
		"chevron-down":         lucide.ChevronDown,
	})
}
