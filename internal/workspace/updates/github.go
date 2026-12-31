package updates

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"strings"
	"time"

	"github.com/nsgo-dev/nsgo/core"
	"golang.org/x/mod/semver"
)

// GitHub also lists older releases without a signed feed. Treat its response as
// version information only. Never follow an asset or install URL from JSON.
func (u *Updates) github() {
	current := core.App().Version
	if current == "" || (core.App().Development && u.state.GetUntracked().Background) {
		s := u.state.GetUntracked()
		s.Phase = "checkError"
		u.state.Set(s)
		return
	}
	go func() {
		version, err := latest(u.ctx, http.DefaultClient, current)
		u.cx.Post(func() {
			s := u.state.GetUntracked()
			switch {
			case err != nil:
				s.Phase = "checkError"
			case version != "":
				s.Phase, s.Version = "manual", version
			default:
				s.Phase = "current"
			}
			u.state.Set(s)
		})
	}()
}

func latest(parent context.Context, client *http.Client, current string) (string, error) {
	ctx, cancel := context.WithTimeout(parent, 12*time.Second)
	defer cancel()
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, "https://api.github.com/repos/HKMV/hopper/releases/latest", nil)
	if err != nil {
		return "", err
	}
	req.Header.Set("Accept", "application/vnd.github+json")
	resp, err := client.Do(req)
	if err != nil {
		return "", err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return "", errors.New(resp.Status)
	}
	var release struct {
		Tag               string `json:"tag_name"`
		Draft, Prerelease bool
	}
	if err := json.NewDecoder(io.LimitReader(resp.Body, 1<<20)).Decode(&release); err != nil {
		return "", err
	}
	tag := release.Tag
	if release.Draft || release.Prerelease || len(tag) > 40 || !semver.IsValid(tag) ||
		semver.Canonical(tag) != tag || semver.Prerelease(tag) != "" || !semver.IsValid("v"+current) {
		return "", errors.New("invalid release version")
	}
	if semver.Compare(tag, "v"+current) <= 0 {
		return "", nil
	}
	return strings.TrimPrefix(tag, "v"), nil
}
