package workspace

import (
	"bytes"
	"context"
	"crypto/tls"
	"encoding/xml"
	"errors"
	"io"
	"net/http"
	"net/netip"
	"net/url"
	"runtime"
	"strings"
	"time"
)

type backupTarget struct {
	Remote, AllowHTTP            bool
	Endpoint, Username, Password string
}

// The user supplies a collection, never a remote filename or a URL containing
// a password. Plain HTTP is opt-in on private networks only.
func (t backupTarget) collection() (*url.URL, string) {
	u, err := url.Parse(strings.TrimSpace(t.Endpoint))
	if err != nil || u.Hostname() == "" || u.User != nil || u.RawQuery != "" || u.ForceQuery || u.Fragment != "" || strings.ContainsAny(u.Path, "\\\x00\r\n") || strings.ContainsAny(t.Username, ":\r\n") || t.Username == "" && t.Password != "" {
		return nil, "backup.url"
	}
	ip, _ := netip.ParseAddr(u.Hostname())
	if u.Scheme != "https" && !(u.Scheme == "http" && (ip.IsLoopback() || u.Hostname() == "localhost" || t.AllowHTTP && ip.IsPrivate())) {
		return nil, "backup.url"
	}
	if !strings.HasSuffix(u.Path, "/") {
		u.Path += "/"
		if u.RawPath != "" {
			u.RawPath += "/"
		}
	}
	return u, ""
}

var davClient = &http.Client{
	Timeout:       45 * time.Second,
	CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse },
}

const propfind = `<?xml version="1.0" encoding="utf-8"?><D:propfind xmlns:D="DAV:"><D:prop><D:resourcetype/></D:prop></D:propfind>`

// DAV hrefs are untrusted. A name is always reattached to the original
// collection. Never follow server-selected destinations with Basic credentials.
func (t backupTarget) request(ctx context.Context, method, name string, body []byte) ([]byte, string) {
	u, key := t.collection()
	if key != "" {
		return nil, key
	}
	if method != "PROPFIND" && !backupFile.MatchString(name) {
		return nil, "backup.invalid"
	}
	req, err := http.NewRequestWithContext(ctx, method, u.String()+name, bytes.NewReader(body))
	if err != nil {
		return nil, "backup.url"
	}
	if t.Username != "" {
		req.SetBasicAuth(t.Username, t.Password)
	}
	if runtime.GOOS == "js" {
		req.Header.Set("js.fetch:redirect", "error")
		req.Header.Set("js.fetch:mode", "cors")
		req.Header.Set("js.fetch:credentials", "omit")
	}
	if method == "PROPFIND" {
		req.Header.Set("Depth", "1")
		req.Header.Set("Content-Type", "application/xml; charset=utf-8")
	} else if method == "PUT" {
		req.Header.Set("If-None-Match", "*")
		req.Header.Set("Content-Type", "application/json")
	}
	resp, err := davClient.Do(req)
	if err != nil {
		var cert *tls.CertificateVerificationError
		if errors.As(err, &cert) {
			return nil, "backupNext.certificate"
		}
		if errors.Is(err, context.DeadlineExceeded) {
			return nil, "backupNext.timeout"
		}
		return nil, "backup.connection"
	}
	defer resp.Body.Close()
	switch resp.StatusCode {
	case 401, 403:
		return nil, "backup.auth"
	case 404, 409:
		return nil, "backup.missing"
	case 405, 501:
		return nil, "backupNext.method"
	case 408, 504:
		return nil, "backupNext.timeout"
	case 429, 503:
		return nil, "backupNext.busy"
	case 413, 507:
		return nil, "backup.quota"
	}
	limit := int64(backupLimit)
	switch method {
	case "PROPFIND":
		if resp.StatusCode != 207 {
			return nil, "backup.protocol"
		}
		limit = 4 << 20
	case "GET":
		if resp.StatusCode != 200 {
			return nil, "backup.protocol"
		}
	case "PUT":
		if resp.StatusCode != 200 && resp.StatusCode != 201 && resp.StatusCode != 204 {
			return nil, "backup.protocol"
		}
		return nil, ""
	}
	data, err := io.ReadAll(io.LimitReader(resp.Body, limit+1))
	if err != nil {
		return nil, "backup.connection"
	}
	if int64(len(data)) > limit {
		return nil, "backup.large"
	}
	return data, ""
}
func (t backupTarget) list(ctx context.Context) ([]string, string) {
	raw, key := t.request(ctx, "PROPFIND", "", []byte(propfind))
	if key != "" {
		return nil, key
	}
	var listing struct {
		XMLName   xml.Name `xml:"DAV: multistatus"`
		Responses []struct {
			Href string `xml:"href"`
		} `xml:"response"`
	}
	if xml.Unmarshal(raw, &listing) != nil {
		return nil, "backup.protocol"
	}
	base, _ := t.collection()
	var names []string
	for _, resp := range listing.Responses {
		u, err := base.Parse(strings.TrimSpace(resp.Href))
		if err != nil || u.Host != base.Host || u.Scheme != base.Scheme || u.User != nil {
			continue
		}
		name, ok := strings.CutPrefix(u.Path, base.Path)
		if ok && backupFile.MatchString(name) {
			names = append(names, name)
		}
	}
	return names, ""
}
