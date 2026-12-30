// Hopper collects requirements and plans work by person and period.
package main

import (
	"embed"

	uiembed "github.com/HKMV/hopper/internal/embed"
	_ "github.com/HKMV/hopper/internal/icons"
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

// Go resolves embed paths relative to this package. Keep the selection
// constant so the linker omits the unused filesystem even without inlining.
//
//go:embed ui nsgo.yaml
var sources embed.FS

//go:embed ui/locales nsgo.yaml
var bundled embed.FS

func resources() embed.FS {
	if uiembed.IncludeSources {
		return sources
	}
	return bundled
}

var App = compiler.App(resources(), "ui/App.tsx")
