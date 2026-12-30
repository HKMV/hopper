//go:build !nsgo_bundled

package main

import "embed"

//go:embed ui nsgo.yaml
var src embed.FS
