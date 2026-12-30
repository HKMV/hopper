//go:build nsgo_bundled

// Package embed selects the resources needed by the nsgo build mode.
package embed

// IncludeSources is false when nsgo supplies the precompiled script.
const IncludeSources = false
