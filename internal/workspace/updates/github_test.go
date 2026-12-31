package updates

import (
	"context"
	"io"
	"net/http"
	"strings"
	"testing"
)

type transport func(*http.Request) (*http.Response, error)

func (f transport) RoundTrip(r *http.Request) (*http.Response, error) { return f(r) }

func TestLatest(t *testing.T) {
	for _, tc := range []struct {
		body, want string
		failed     bool
	}{
		{`{"tag_name":"v0.10.0","assets":[{"url":"https://example.invalid/unsafe"}]}`, "0.10.0", false},
		{`{"tag_name":"v0.9.0"}`, "", false},
		{`{"tag_name":"v0.8.1"}`, "", false},
		{`{"tag_name":"v1.0.0-rc.1"}`, "", true},
		{`{"tag_name":"v1.0.0","prerelease":true}`, "", true},
		{`{"tag_name":"v1.0.0","draft":true}`, "", true},
		{`{"tag_name":"v1.0.0/../exe"}`, "", true},
		{`{"tag_name":"v1"}`, "", true},
		{`{"message":"rate limited"}`, "", true},
		{`<html>`, "", true},
	} {
		client := &http.Client{Transport: transport(func(req *http.Request) (*http.Response, error) {
			if req.URL.String() != "https://api.github.com/repos/HKMV/hopper/releases/latest" || req.Header.Get("Authorization") != "" {
				t.Fatal("unexpected update request")
			}
			return &http.Response{StatusCode: 200, Body: io.NopCloser(strings.NewReader(tc.body))}, nil
		})}
		got, err := latest(context.Background(), client, "0.9.0")
		if got != tc.want || (err != nil) != tc.failed {
			t.Errorf("%s: %q, %v", tc.body, got, err)
		}
	}
}
