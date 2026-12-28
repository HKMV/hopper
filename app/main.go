// Hopper collects requirements and plans work by person and period.
package main

import (
	"embed"

	_ "github.com/HKMV/hopper/internal/workspace"

	"github.com/nsgo-dev/nsgo"
	"github.com/nsgo-dev/nsgo-tsx/pkg/compiler"
	"github.com/nsgo-dev/nsgo/core"
)

func main() {
	nsgo.Run(App,
		nsgo.WindowSize(1180, 780),
		nsgo.WindowMaterial(core.WindowMaterialSidebar),
		nsgo.WindowTitleBar(core.TitleBarHidden, 48),
	)
}

//go:embed ui nsgo.yaml
var src embed.FS

var App = compiler.App(src, "ui/App.tsx")
