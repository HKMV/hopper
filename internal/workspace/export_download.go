//go:build !js

package workspace

import (
	"crypto/rand"
	"fmt"
	"net"
	"net/http"
	"sync/atomic"
	"time"
)

// nsgo FileDialog only supports desktop. Let the phone's browser hand the file
// to Downloads. Limit access to one GET on this device for at most 90 seconds.
func reportDownload(name, mime string, data []byte) (string, error) {
	listener, err := net.Listen("tcp4", "127.0.0.1:0")
	if err != nil {
		return "", err
	}
	path := "/" + rand.Text() + "/" + name
	host := listener.Addr().String()
	var consumed atomic.Bool
	server := &http.Server{ReadHeaderTimeout: 5 * time.Second, WriteTimeout: 60 * time.Second}
	server.Handler = http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Host != host || r.URL.Path != path || (r.Method != http.MethodGet && r.Method != http.MethodHead) || (r.Method == http.MethodGet && !consumed.CompareAndSwap(false, true)) {
			http.NotFound(w, r)
			return
		}
		h := w.Header()
		h.Set("Content-Disposition", `attachment; filename="`+name+`"`)
		h.Set("Content-Type", mime)
		h.Set("Content-Length", fmt.Sprint(len(data)))
		h.Set("Cache-Control", "no-store")
		h.Set("X-Content-Type-Options", "nosniff")
		if r.Method == http.MethodGet {
			defer listener.Close()
			_, _ = w.Write(data)
		}
	})
	go func() { _ = server.Serve(listener) }()
	time.AfterFunc(90*time.Second, func() { _ = server.Close() })
	return "http://" + host + path, nil
}
