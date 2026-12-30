//go:build nsgo_bundled

package main

import "embed"

//go:embed ui/locales nsgo.yaml
var src embed.FS
