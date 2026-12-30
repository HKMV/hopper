// Command compact prepares a private Go workspace for the compact build.
// It never writes into GOMODCACHE or the application's go.mod.
package main

import (
	"fmt"
	"io/fs"
	"log"
	"os"
	"path/filepath"
	"regexp"
	"strings"

	"github.com/evanw/esbuild/pkg/api"
)

const supported = "v0.2.1-0.20261228182024-cefc32f8b32a"

type imports map[string]map[string]bool

// Read esbuild's normalized ESM, not arbitrary TSX syntax. Keep even unused
// imports, including the ones in platform-specific and lazily rendered views.
var named = regexp.MustCompile(`(?m)^import \{([^}]*)\} from "(nsgo(?:/[^"\n]+)?)";`)
var indirect = regexp.MustCompile(`\b(?:import|require)\s*\(|(?m)^(?:import|export)\b[^;]*?"nsgo(?:/[^"\n]+)?";`)

func (used imports) scan(path string, source []byte) error {
	loader := api.LoaderTSX
	if strings.HasSuffix(path, ".ts") {
		loader = api.LoaderTS
	}
	result := api.Transform(string(source), api.TransformOptions{
		Sourcefile: path, Loader: loader, JSX: api.JSXPreserve,
		Format:      api.FormatESModule,
		TsconfigRaw: `{"compilerOptions":{"verbatimModuleSyntax":true}}`,
	})
	if len(result.Errors) > 0 {
		return fmt.Errorf("%s: %s", path, result.Errors[0].Text)
	}
	for _, m := range named.FindAllSubmatch(result.Code, -1) {
		mod := string(m[2])
		if used[mod] == nil {
			used[mod] = map[string]bool{}
		}
		for _, spec := range strings.Split(string(m[1]), ",") {
			words := strings.Fields(spec)
			if len(words) > 0 {
				used[mod][words[0]] = true
			}
		}
	}
	// Namespace access, wildcard re-exports, and runtime module lookups must
	// never produce a build with a silently missing component.
	if indirect.Match(named.ReplaceAll(result.Code, nil)) || used["nsgo"]["nativeModule"] || used["nsgo"]["nativeComponent"] {
		used["*"] = map[string]bool{"*": true}
	}
	return nil
}

func collect(root string) (imports, error) {
	used := imports{}
	err := filepath.WalkDir(root, func(path string, entry fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		if entry.IsDir() {
			return nil
		}
		switch filepath.Ext(path) {
		case ".tsx", ".ts", ".js", ".jsx":
		default:
			return nil
		}
		b, err := os.ReadFile(path)
		if err != nil {
			return err
		}
		return used.scan(path, b)
	})
	return used, err
}

func prepare(source, version, work string) error {
	if version != supported {
		return fmt.Errorf("nsgo-tsx %s: review registration layout before enabling compact builds (expected %s)", version, supported)
	}
	used, err := collect("app/ui")
	if err != nil {
		return err
	}
	if used["*"] != nil {
		fmt.Println("Dynamic module access: keeping full nsgo-tsx runtime")
		return nil
	}
	if len(used["nsgo/ui"]) == 0 || len(used["nsgo/base"]) == 0 {
		return fmt.Errorf("Hopper UI imports missing, refusing to prune")
	}
	dst := filepath.Join(work, "tsx")
	if err := os.Mkdir(dst, 0755); err != nil {
		return err
	}
	if err := os.CopyFS(dst, os.DirFS(source)); err != nil {
		return err
	}
	if err := prune(dst, used); err != nil {
		return err
	}
	cwd, err := os.Getwd()
	if err != nil {
		return err
	}
	root, err := filepath.Rel(work, cwd)
	if err != nil {
		return err
	}
	config := fmt.Sprintf("go 1.27.5\nuse %q\nreplace github.com/nsgo-dev/nsgo-tsx => ./tsx\n", filepath.ToSlash(root))
	return os.WriteFile(filepath.Join(work, "go.work"), []byte(config), 0644)
}

func main() {
	if len(os.Args) != 4 {
		log.Fatal("usage: compact nsgo-tsx-dir version work-dir")
	}
	if err := prepare(os.Args[1], os.Args[2], os.Args[3]); err != nil {
		log.Fatal(err)
	}
}
