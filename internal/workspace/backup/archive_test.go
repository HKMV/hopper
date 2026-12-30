//go:build !js

package backup

import (
	"fmt"
	"testing"
)

func TestBackupIncompleteRecords(t *testing.T) {
	for _, fields := range []string{`{}`, `{"Tasks":null,"Projects":null,"People":null}`, `{"Tasks":null,"Tasks":null,"Projects":null,"People":null,"Modules":null}`} {
		payload := fmt.Sprintf(`{"Format":"hopper/1","Created":"2026-08-04T01:02:03Z","Records":%s}`, fields)
		blob := fmt.Sprintf(`{"Payload":%s,"SHA256":"%s"}`, payload, checksum([]byte(payload)))
		if _, ok := Decode([]byte(blob)); ok {
			t.Errorf("accepted incomplete or ambiguous records %s", fields)
		}
	}
}
