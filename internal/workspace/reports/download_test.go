//go:build !js && !android && !ios

package reports

import (
	"io"
	"net/http"
	"strings"
	"testing"
)

func TestReportMobileDelivery(t *testing.T) {
	link, err := reportDownload("example.md", "text/markdown", []byte("final"))
	if err != nil {
		t.Fatal(err)
	}
	client := &http.Client{Transport: &http.Transport{DisableKeepAlives: true}}
	for _, url := range []string{link + "x", link} {
		res, err := client.Get(url)
		if err != nil {
			t.Fatal(err)
		}
		body, _ := io.ReadAll(res.Body)
		res.Body.Close()
		if url != link {
			if res.StatusCode != 404 {
				t.Fatal(res.Status)
			}
			continue
		}
		if string(body) != "final" || !strings.Contains(res.Header.Get("Content-Disposition"), "example.md") {
			t.Fatal(res.Status, string(body))
		}
		if again, err := client.Get(link); err == nil {
			again.Body.Close()
			if again.StatusCode == 200 {
				t.Fatal("download replay")
			}
		}
		return
	}
}
