package main

import (
	"bytes"
	"fmt"
	"go/ast"
	"go/format"
	"go/parser"
	"go/token"
	"os"
	"path/filepath"
	"slices"
	"strconv"
)

// All edits target the private copy. Leave the compiler, module bridge,
// i18n, native bindings, JSX helpers and prop conversions intact.
func prune(dir string, used imports) error {
	if used["nsgo/base/plot"] == nil {
		if err := os.Remove(filepath.Join(dir, "pkg/tsx/plot.go")); err != nil {
			return err
		}
	}
	for _, name := range []string{"ui/ui", "tsx/base", "tsx/popups", "tsx/controls", "tsx/services", "tsx/platform", "tsx/animated", "tsx/env", "tsx/canvas"} {
		path := filepath.Join(dir, "pkg", name+".go")
		set := token.NewFileSet()
		file, err := parser.ParseFile(set, path, nil, parser.ParseComments)
		if err != nil {
			return err
		}
		var total, kept int
		filter := func(mod string, list *ast.CompositeLit) {
			total += len(list.Elts)
			list.Elts = slices.DeleteFunc(list.Elts, func(expr ast.Expr) bool {
				key := exportName(expr)
				if mod == "nsgo/ui" && (key == "TextView" || key == "DiffView") && used["nsgo/base"][key] {
					return false
				}
				// The bridge is also called by generated code, outside the app's imports.
				return key != "" && key != "nativeModule" && key != "nativeComponent" && !used[mod][key]
			})
			kept += len(list.Elts)
		}
		ast.Inspect(file, func(n ast.Node) bool {
			switch v := n.(type) {
			case *ast.CallExpr:
				if len(v.Args) < 2 {
					return true
				}
				mod := "nsgo/base"
				switch f := v.Fun.(type) {
				case *ast.SelectorExpr:
					if f.Sel.Name != "Register" || name != "ui/ui" {
						return true
					}
					mod = "nsgo/ui"
				case *ast.Ident:
					if f.Name != "Register" || literal(v.Args[0]) != mod {
						return true
					}
				default:
					return true
				}
				if list, ok := v.Args[1].(*ast.CompositeLit); ok {
					filter(mod, list)
				}
			case *ast.ValueSpec:
				if len(v.Values) == 1 && len(v.Names) == 1 {
					switch v.Names[0].Name {
					case "serviceExports", "envExports", "animatedExports", "canvasExports":
						filter("nsgo", v.Values[0].(*ast.CompositeLit))
					}
				}
			case *ast.AssignStmt:
				if name == "tsx/platform" && len(v.Lhs) == 1 {
					if key, ok := v.Lhs[0].(*ast.IndexExpr); ok && literal(key.X) == "moduleTable" {
						filter(literal(key.Index), v.Rhs[0].(*ast.CompositeLit))
					}
				}
			}
			return true
		})
		if total == 0 {
			return fmt.Errorf("no registrations found in %s", name)
		}
		// These two imports register the corresponding base component on init.
		// Remove both the call and imports only if neither module uses it.
		if name == "ui/ui" {
			trimViewImports(file, used)
		}
		var b bytes.Buffer
		b.WriteString("// Modified by Hopper compact build: unused TSX registrations removed.\n")
		if err := format.Node(&b, set, file); err != nil {
			return err
		}
		if err := os.WriteFile(path, b.Bytes(), 0644); err != nil {
			return err
		}
		fmt.Printf("%s: %d/%d registrations\n", name, kept, total)
	}
	return nil
}

func literal(expr ast.Expr) string {
	switch e := expr.(type) {
	case *ast.Ident:
		return e.Name
	case *ast.BasicLit:
		v, _ := strconv.Unquote(e.Value)
		return v
	}
	return ""
}

func exportName(expr ast.Expr) string {
	switch e := expr.(type) {
	case *ast.KeyValueExpr:
		return literal(e.Key)
	case *ast.CompositeLit:
		if len(e.Elts) > 0 {
			return literal(e.Elts[0])
		}
	case *ast.CallExpr:
		if len(e.Args) > 0 {
			return literal(e.Args[0])
		}
	}
	return ""
}

func trimViewImports(file *ast.File, used imports) {
	drop := map[string]bool{}
	for alias, key := range map[string]string{"tsxtextview": "TextView", "tsxdiff": "DiffView", "uidiff": "DiffView"} {
		drop[alias] = !used["nsgo/ui"][key] && !used["nsgo/base"][key]
	}
	for _, decl := range file.Decls {
		switch d := decl.(type) {
		case *ast.GenDecl:
			d.Specs = slices.DeleteFunc(d.Specs, func(s ast.Spec) bool {
				i, ok := s.(*ast.ImportSpec)
				return ok && i.Name != nil && drop[i.Name.Name]
			})
		case *ast.FuncDecl:
			if d.Name.Name != "init" && d.Name.Name != "registerMoreControls" {
				continue
			}
			d.Body.List = slices.DeleteFunc(d.Body.List, func(s ast.Stmt) bool {
				expr, ok := s.(*ast.ExprStmt)
				if !ok {
					return false
				}
				call, ok := expr.X.(*ast.CallExpr)
				if !ok || len(call.Args) < 2 {
					return false
				}
				fn, ok := call.Fun.(*ast.SelectorExpr)
				if !ok || fn.Sel.Name != "Register" {
					return false
				}
				list, ok := call.Args[1].(*ast.CompositeLit)
				return ok && len(list.Elts) == 0
			})
		}
	}
}
