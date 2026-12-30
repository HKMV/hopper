//go:build android || ios

package workspace

func saveReportFile(_, name, mime string, data []byte) (string, error) {
	return reportDownload(name, mime, data)
}
