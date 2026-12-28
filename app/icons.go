package main

import (
	tsxui "github.com/nsgo-dev/nsgo-tsx/pkg/ui"
	"github.com/nsgo-dev/nsgo/core"
	"github.com/nsgo-dev/nsgo/icons/lucide"
)

func init() {
	tsxui.Icons(map[string]func() *core.SVG{
		"inbox":                lucide.Inbox,
		"columns-3":            lucide.Columns3,
		"users":                lucide.Users,
		"chart-no-axes-column": lucide.ChartNoAxesColumn,
		"x":                    lucide.X,
		"file-text":            lucide.FileText,
		"calendar-days":        lucide.CalendarDays,
		"settings":             lucide.Settings,
		"plus":                 lucide.Plus,
		"clipboard-list":       lucide.ClipboardList,
		"chevron-left":         lucide.ChevronLeft,
		"chevron-right":        lucide.ChevronRight,
	})
}
