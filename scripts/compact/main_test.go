package main

import (
	"os"
	"os/exec"
	"path/filepath"
	"reflect"
	"strings"
	"testing"
)

func TestImports(t *testing.T) {
	used := imports{}
	err := used.scan("example.tsx", []byte(`
 // import { Menu } from 'nsgo/ui'
 import { type Field, Button as Save,
          DatePicker, } from 'nsgo/ui'
 import type { Row } from 'nsgo/base/plot';
 export { Tabs as MyTabs } from 'nsgo/ui';
 import { Button } from 'nsgo/base';
 const msg = 'import { Avatar } from "nsgo/ui"';
 export const view=()=> <Save />;
 `))
	if err != nil {
		t.Fatal(err)
	}
	want := imports{"nsgo/ui": {"Button": true, "DatePicker": true, "Tabs": true}, "nsgo/base": {"Button": true}}
	if !reflect.DeepEqual(used, want) {
		t.Fatalf("imports: %v", used)
	}
}

func TestDynamicFallback(t *testing.T) {
	for _, source := range []string{
		`import * as ui from "nsgo/ui"; use(ui);`,
		`export * from 'nsgo/ui';`,
		`import { nativeComponent as resolve } from 'nsgo';`,
		`const u = require('nsgo/base');`,
		`const u = import(name);`,
	} {
		used := imports{}
		if err := used.scan("dynamic.ts", []byte(source)); err != nil {
			t.Fatal(err)
		}
		if used["*"] == nil {
			t.Errorf("unsafe to prune %s", source)
		}
	}
}

func TestRegistrationSelection(t *testing.T) {
	// Always start from the complete module declared in go.mod. A compact
	// go.work replaces it with a copy that already lacks optional components.
	cmd := exec.Command("go", "list", "-m", "-f", "{{.Dir}}", "github.com/nsgo-dev/nsgo-tsx")
	cmd.Env = append(os.Environ(), "GOWORK=off")
	info, err := cmd.Output()
	if err != nil {
		t.Fatal(err)
	}
	src := strings.TrimSpace(string(info))
	for _, extra := range []bool{false, true} {
		used := imports{}
		source := `import { Button } from 'nsgo/ui';`
		if extra {
			source += `import { DiffView } from 'nsgo/ui'; import { TextView } from 'nsgo/base'; import { Plot } from 'nsgo/base/plot';`
		}
		if err := used.scan("view.tsx", []byte(source)); err != nil {
			t.Fatal(err)
		}
		dir := t.TempDir()
		if err := os.CopyFS(dir, os.DirFS(src)); err != nil {
			t.Fatal(err)
		}
		if err := prune(dir, used); err != nil {
			t.Fatal(err)
		}
		ui, err := os.ReadFile(filepath.Join(dir, "pkg/ui/ui.go"))
		if err != nil {
			t.Fatal(err)
		}
		if !strings.Contains(string(ui), `"Button":`) || strings.Contains(string(ui), `"Calendar":`) {
			t.Fatal("wrong UI selection")
		}
		for _, pkg := range []string{"pkg/diff", "pkg/textview"} {
			if strings.Contains(string(ui), pkg) != extra {
				t.Errorf("wrong inclusion of %s", pkg)
			}
		}
		if _, err := os.Stat(filepath.Join(dir, "pkg/tsx/plot.go")); (err == nil) != extra {
			t.Errorf("wrong plot selection: %v", err)
		}
	}
}
