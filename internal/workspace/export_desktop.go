//go:build !js && !android && !ios

package workspace

import (
	"errors"
	"os"
	"path/filepath"
	"strings"
)

func saveReportFile(path, name, _ string, data []byte) (string, error) {
	if !filepath.IsAbs(path) || !strings.EqualFold(filepath.Ext(path), filepath.Ext(name)) {
		return "", errors.New("invalid report path")
	}
	f, err := os.CreateTemp(filepath.Dir(path), ".hopper-report-*")
	if err != nil {
		return "", err
	}
	defer os.Remove(f.Name())
	_, err = f.Write(data)
	closeErr := f.Close()
	if err != nil {
		return "", err
	}
	if closeErr != nil {
		return "", closeErr
	}
	return "", os.Rename(f.Name(), path)
}
