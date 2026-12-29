// Package brand shares Hopper's vector artwork between the UI and native icons.
package brand

import (
	_ "embed"
	"strings"

	"github.com/nsgo-dev/nsgo/core"
)

//go:embed Hopper.svg
var source string

var palettes = map[string][6]string{
	"":         {"#10A78E", "#005950", "#6AECC6", "#CCFFE9", "#F8FFFB", "#FFCF62"},
	"indigo":   {"#6378FF", "#292687", "#6ACFFF", "#D9FBFF", "#FCFCFF", "#FFCA79"},
	"coral":    {"#F56947", "#A51B42", "#FFB074", "#FFF0BD", "#FFFCF5", "#ABFFEA"},
	"violet":   {"#AD58DF", "#452076", "#FC93CB", "#FFE5F1", "#FFFAFF", "#A9FDEB"},
	"graphite": {"#485262", "#101622", "#B2BBCB", "#EDF2FA", "#FFFFFF", "#D6FA73"},
}

// Mark returns the default artwork for a missing or unrecognized setting.
func Mark(key string) *core.SVG {
	raw := source
	if colors, ok := palettes[key]; ok && key != "" {
		for i, from := range palettes[""] {
			raw = strings.ReplaceAll(raw, from, colors[i])
		}
	}
	mark, err := core.ParseSVG([]byte(raw))
	if err != nil {
		panic(err)
	}
	return mark
}
