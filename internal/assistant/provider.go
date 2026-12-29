// Package assistant connects Hopper drafts to a user-selected OpenAI-compatible service.
package assistant

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io"
	"net"
	"net/http"
	"net/url"
	"slices"
	"strings"
	"time"
	"unicode"
)

type Config struct {
	Endpoint, Model string
	Key             string `json:"-"`
	Enabled         bool
}

// Validate permits incomplete settings while disabled. Model discovery also
// works before a model has been selected. Keyless local servers are supported.
func Validate(c Config) error {
	if !c.Enabled && strings.TrimSpace(c.Endpoint) == "" && c.Key == "" {
		return nil
	}
	if _, err := baseURL(c); err != nil {
		return err
	}
	if c.Enabled && strings.TrimSpace(c.Model) == "" {
		return errors.New("ai.model")
	}
	return nil
}

func baseURL(c Config) (string, error) {
	u, err := url.Parse(strings.TrimSpace(c.Endpoint))
	if err != nil || u.Hostname() == "" || u.User != nil || u.RawQuery != "" || u.ForceQuery || strings.Contains(c.Endpoint, "#") {
		return "", errors.New("ai.endpoint")
	}
	host := u.Hostname()
	local := strings.EqualFold(host, "localhost") || net.ParseIP(host).IsLoopback()
	if u.Scheme != "https" && !(u.Scheme == "http" && local) {
		return "", errors.New("ai.endpoint")
	}
	if strings.IndexFunc(c.Key, unicode.IsControl) >= 0 {
		return "", errors.New("ai.key")
	}
	return strings.TrimRight(u.String(), "/"), nil
}

// Do not forward prompts or tokens when a gateway redirects a request.
var client = &http.Client{CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}

func call(ctx context.Context, c Config, route string, body []byte, out any) error {
	base, err := baseURL(c)
	if err != nil {
		return err
	}
	method := http.MethodGet
	if body != nil {
		method = http.MethodPost
	}
	req, err := http.NewRequestWithContext(ctx, method, base+route, bytes.NewReader(body))
	if err != nil {
		return errors.New("ai.endpoint")
	}
	if body != nil {
		req.Header.Set("Content-Type", "application/json")
	}
	req.Header.Set("Accept", "application/json")
	if key := strings.TrimSpace(c.Key); key != "" {
		req.Header.Set("Authorization", "Bearer "+key)
	}
	resp, err := client.Do(req)
	if err != nil {
		return transportError(ctx)
	}
	defer resp.Body.Close()
	switch resp.StatusCode {
	case http.StatusUnauthorized, http.StatusForbidden:
		return errors.New("ai.auth")
	case http.StatusTooManyRequests:
		return errors.New("ai.rateLimit")
	}
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return errors.New("ai.http")
	}
	const maxSize = 2 << 20
	data, err := io.ReadAll(io.LimitReader(resp.Body, maxSize+1))
	if err != nil {
		return transportError(ctx)
	}
	if len(data) > maxSize {
		return errors.New("ai.tooLarge")
	}
	if json.Unmarshal(data, out) != nil {
		return errors.New("ai.invalid")
	}
	return nil
}

func transportError(ctx context.Context) error {
	switch ctx.Err() {
	case context.Canceled:
		return errors.New("ai.canceled")
	case context.DeadlineExceeded:
		return errors.New("ai.timeout")
	default:
		return errors.New("ai.connection")
	}
}

func Models(ctx context.Context, c Config) ([]string, error) {
	ctx, cancel := context.WithTimeout(ctx, 20*time.Second)
	defer cancel()
	var res struct{ Data []struct{ ID string } }
	if err := call(ctx, c, "/models", nil, &res); err != nil {
		return nil, err
	}
	ids := make([]string, 0, len(res.Data))
	for _, model := range res.Data {
		if id := strings.TrimSpace(model.ID); id != "" {
			ids = append(ids, id)
		}
	}
	if len(ids) == 0 {
		return nil, errors.New("ai.emptyModels")
	}
	slices.Sort(ids)
	return slices.Compact(ids), nil
}

func Generate(ctx context.Context, c Config, system, input string) (string, error) {
	if !c.Enabled {
		return "", errors.New("ai.disabled")
	}
	if err := Validate(c); err != nil {
		return "", err
	}
	ctx, cancel := context.WithTimeout(ctx, 120*time.Second)
	defer cancel()
	type message struct {
		Role    string `json:"role"`
		Content string `json:"content"`
	}
	body, err := json.Marshal(struct {
		Model    string    `json:"model"`
		Messages []message `json:"messages"`
	}{strings.TrimSpace(c.Model), []message{{"system", system}, {"user", input}}})
	if err != nil {
		return "", errors.New("ai.invalid")
	}
	var res struct{ Choices []struct{ Message message } }
	if err := call(ctx, c, "/chat/completions", body, &res); err != nil {
		return "", err
	}
	if len(res.Choices) == 0 || strings.TrimSpace(res.Choices[0].Message.Content) == "" {
		return "", errors.New("ai.invalid")
	}
	return res.Choices[0].Message.Content, nil
}
