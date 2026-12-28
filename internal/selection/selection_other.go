//go:build !windows

// Package selection provides manual capture on platforms without Windows UI Automation.
package selection

const Available = false

func Foreground() uintptr               { return 0 }
func Read(source uintptr) string        { return "" }
func Application(source uintptr) string { return "" }
