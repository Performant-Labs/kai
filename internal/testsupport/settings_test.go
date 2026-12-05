package testsupport

import (
	"bytes"
	"fmt"
	"go/ast"
	"go/parser"
	"go/token"
	"io/fs"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"runtime"
	"strings"
	"testing"
	"time"

	"cnb.cool/dtapp/kai/internal/settings"
)

// settingsWatchers counts the goroutines, other than the caller's, that run settings code or the
// fsnotify watcher a settings.Service starts (the probe of internal/settings/service_close_test.go).
func settingsWatchers() int {
	buf := make([]byte, 1<<20)
	for {
		n := runtime.Stack(buf, true)
		if n < len(buf) {
			buf = buf[:n]
			break
		}
		buf = make([]byte, 2*len(buf))
	}
	count := 0
	for i, b := range bytes.Split(buf, []byte("\n\n")) {
		if i == 0 {
			continue // the calling goroutine
		}
		s := string(b)
		if strings.Contains(s, "github.com/fsnotify/fsnotify") || strings.Contains(s, "kai/internal/settings.") {
			count++
		}
	}
	return count
}

// The helper closes the service when the test that registered it ends: the watcher the service
// started is gone once that test is over. The directory belongs to the enclosing test and outlives
// the subtest, because the watch loop also ends by itself when settings.json is removed, which
// would hide a helper that never closes.
func TestCloseSettingsOnCleanupClosesTheServiceWhenTheTestEnds(t *testing.T) {
	dir := t.TempDir()
	baseline := settingsWatchers()
	t.Run("a test that opens a settings service", func(t *testing.T) {
		st, err := settings.NewService(dir)
		if err != nil {
			t.Fatal(err)
		}
		CloseSettingsOnCleanup(t, st)
		if got := settingsWatchers(); got <= baseline {
			t.Fatalf("watcher goroutines after NewService = %d, baseline %d: the probe does not see the watcher", got, baseline)
		}
	})
	deadline := time.Now().Add(time.Second)
	for settingsWatchers() != baseline && time.Now().Before(deadline) {
		time.Sleep(10 * time.Millisecond)
	}
	if got := settingsWatchers(); got != baseline {
		t.Errorf("watcher goroutines after the test ended = %d, want %d (the baseline): the service was not closed", got, baseline)
	}
}

// repoRoot is the module root: the nearest directory above this package that holds go.mod.
func repoRoot(t *testing.T) string {
	t.Helper()
	dir, err := os.Getwd()
	if err != nil {
		t.Fatal(err)
	}
	for {
		if _, err := os.Stat(filepath.Join(dir, "go.mod")); err == nil {
			return dir
		}
		parent := filepath.Dir(dir)
		if parent == dir {
			t.Fatal("no go.mod above the test's directory")
		}
		dir = parent
	}
}

// closeHelper matches the helpers that register a settings.Service's Close in t.Cleanup: this
// package's CloseSettingsOnCleanup and the package-local closeSettingsOnCleanup delegates.
var closeHelper = regexp.MustCompile(`^(?i)closeSettingsOnCleanup$`)

// Issue #221 item 1 (and #186 before it): every settings.Service a test opens is closed when the
// test ends, or its file watcher outlives the test and races the removal of its temp directory.
// A leak shows up only as a rare cleanup failure, so the rule is checked on the source: in every
// _test.go outside internal/settings (whose own tests use newTestService and closeOnCleanup), each
// function that calls settings.NewService also registers as many closes through
// CloseSettingsOnCleanup (or a package-local closeSettingsOnCleanup delegate) as it opens services.
func TestEverySettingsServiceATestOpensIsClosed(t *testing.T) {
	root := repoRoot(t)
	fset := token.NewFileSet()
	var leaks []string
	files := 0
	err := filepath.WalkDir(root, func(path string, d fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		if d.IsDir() {
			name := d.Name()
			if path != root && (strings.HasPrefix(name, ".") || name == "node_modules" || name == "frontend" || name == "vendor") {
				return filepath.SkipDir
			}
			if rel, _ := filepath.Rel(root, path); filepath.ToSlash(rel) == "internal/settings" {
				return filepath.SkipDir
			}
			return nil
		}
		if !strings.HasSuffix(path, "_test.go") {
			return nil
		}
		f, err := parser.ParseFile(fset, path, nil, parser.SkipObjectResolution)
		if err != nil {
			return err
		}
		for _, decl := range f.Decls {
			fn, ok := decl.(*ast.FuncDecl)
			if !ok || fn.Body == nil {
				continue
			}
			opens, closes := 0, 0
			ast.Inspect(fn.Body, func(n ast.Node) bool {
				call, ok := n.(*ast.CallExpr)
				if !ok {
					return true
				}
				switch fun := call.Fun.(type) {
				case *ast.SelectorExpr:
					if pkg, ok := fun.X.(*ast.Ident); ok && pkg.Name == "settings" && fun.Sel.Name == "NewService" {
						opens++
					}
					if closeHelper.MatchString(fun.Sel.Name) {
						closes++
					}
				case *ast.Ident:
					if closeHelper.MatchString(fun.Name) {
						closes++
					}
				}
				return true
			})
			if opens > 0 {
				files++
			}
			if closes < opens {
				rel, _ := filepath.Rel(root, fset.Position(fn.Pos()).Filename)
				leaks = append(leaks, fmt.Sprintf("%s:%d %s opens %d settings.Service, closes %d",
					filepath.ToSlash(rel), fset.Position(fn.Pos()).Line, fn.Name.Name, opens, closes))
			}
		}
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
	if files == 0 {
		t.Fatal("found no test function that calls settings.NewService: the scan is not reading the tests")
	}
	if len(leaks) > 0 {
		t.Errorf("test functions that open a settings.Service without closing it on cleanup (use testsupport.CloseSettingsOnCleanup right after NewService, #221):\n  %s",
			strings.Join(leaks, "\n  "))
	}
}

// The brief of #221: test-only code must not end up in the production binary. Nothing but tests
// may import this package; the kai binary's dependencies, in the desktop and in the server build,
// never include it.
func TestTestsupportIsNotLinkedIntoTheBinary(t *testing.T) {
	goTool, err := exec.LookPath("go")
	if err != nil {
		t.Skip("no go tool on PATH to list the binary's dependencies")
	}
	root := repoRoot(t)
	const self = "cnb.cool/dtapp/kai/internal/testsupport"
	for _, tags := range []string{"", "server"} {
		// -e: the main package embeds frontend/dist, which a fresh checkout does not have; the
		// import graph is listed all the same.
		cmd := exec.Command(goTool, "list", "-e", "-deps", "-tags", tags, "-f", "{{.ImportPath}}", ".")
		cmd.Dir = root
		out, err := cmd.Output()
		if err != nil {
			t.Fatalf("go list -deps -tags %q .: %v", tags, err)
		}
		deps := strings.Fields(string(out))
		if !containsString(deps, "cnb.cool/dtapp/kai/internal/settings") {
			t.Fatalf("go list -deps -tags %q . does not list internal/settings: the listing is not the binary's import graph:\n%s", tags, out)
		}
		if containsString(deps, self) {
			t.Errorf("the kai binary (tags %q) links %s: only _test.go files may import it", tags, self)
		}
	}
}

func containsString(list []string, s string) bool {
	for _, v := range list {
		if v == s {
			return true
		}
	}
	return false
}
