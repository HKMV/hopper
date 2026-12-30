//go:build android || ios

package reports

func saveReportFile(_, name, mime string, data []byte) (string, error) {
	return reportDownload(name, mime, data)
}
