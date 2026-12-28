// Hopper collects requirements and plans work by person and period.
package main

import (
	"embed"

	"github.com/nsgo-dev/nsgo"
	"github.com/nsgo-dev/nsgo-tsx/pkg/compiler"
)

func main() { nsgo.Run(App, nsgo.WindowSize(1180, 780)) }

//go:embed *.tsx *.ts nsgo.yaml locales/*.yml
var src embed.FS

var App = compiler.App(src, "App.tsx")
