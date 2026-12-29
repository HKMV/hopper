//go:build !windows

package brand

import "github.com/nsgo-dev/nsgo/core"

// Bind leaves launch icons to the platform's bundle resources.
func Bind(*core.Scope) func(string) { return func(string) {} }
