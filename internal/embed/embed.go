//go:build !nsgo_bundled

// Package embed selects the resources needed by the nsgo build mode.
package embed

// IncludeSources is true when the TSX compiler needs the original files.
const IncludeSources = true
