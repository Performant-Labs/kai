package swiftbridge

import (
	"os"
	"path/filepath"
	"regexp"
	"testing"
)

// Issue #160: Kai's minimum macOS is 27.0, and it is written in four places that must agree:
// the Swift bridge's build script, both Info.plists and the darwin Taskfile's CGO flags. The
// bridge's minimum used to follow whichever SDK was installed; this text check pins it to the
// fixed value and keeps the four places in step. Like the other *_source_test.go files it reads
// the files, so it runs on any OS.

const wantMinMacOS = "27.0"

func readRepoFile(t *testing.T, rel string) string {
	t.Helper()
	b, err := os.ReadFile(filepath.Join("..", "..", rel))
	if err != nil {
		t.Fatalf("read %s: %v", rel, err)
	}
	return string(b)
}

func TestBridgeMinimumMacOSIsFixed(t *testing.T) {
	src := readRepoFile(t, "pkg/swiftbridge/scripts/build.sh")
	m := regexp.MustCompile(`(?m)^MIN_MACOS="([0-9.]+)"$`).FindStringSubmatch(src)
	if m == nil {
		t.Fatal(`build.sh must set MIN_MACOS="<version>" as a fixed value`)
	}
	if m[1] != wantMinMacOS {
		t.Errorf("build.sh MIN_MACOS = %q, want %q", m[1], wantMinMacOS)
	}
	if !regexp.MustCompile(`TARGET="\$\{BRIDGE_ARCH\}-apple-macosx\$\{MIN_MACOS\}"`).MatchString(src) {
		t.Error("the bridge's default target must use MIN_MACOS")
	}
	if regexp.MustCompile(`show-sdk-version`).MatchString(src) {
		t.Error("the bridge's minimum must not follow the installed SDK (xcrun --show-sdk-version)")
	}
}

func TestMinimumMacOSAgreesEverywhere(t *testing.T) {
	plistRe := regexp.MustCompile(`<key>LSMinimumSystemVersion</key>\s*<string>([0-9.]+)</string>`)
	for _, p := range []string{"build/darwin/Info.plist", "build/darwin/Info.dev.plist"} {
		m := plistRe.FindStringSubmatch(readRepoFile(t, p))
		if m == nil {
			t.Errorf("%s: LSMinimumSystemVersion not found", p)
			continue
		}
		if m[1] != wantMinMacOS {
			t.Errorf("%s: LSMinimumSystemVersion = %q, want %q", p, m[1], wantMinMacOS)
		}
	}
	sm := regexp.MustCompile(`(?m)^MIN_MACOS="([0-9.]+)"$`).FindStringSubmatch(readRepoFile(t, "scripts/set-min-macos.sh"))
	if sm == nil || sm[1] != wantMinMacOS {
		t.Errorf("scripts/set-min-macos.sh must set MIN_MACOS=%q (it rewrites the plists after wails3 regenerates them)", wantMinMacOS)
	}
	if !regexp.MustCompile(`(?m)^\s+- bash \.\./scripts/set-min-macos\.sh$`).MatchString(readRepoFile(t, "build/Taskfile.yml")) {
		t.Error("build/Taskfile.yml's update:build-assets must run scripts/set-min-macos.sh after wails3 update build-assets")
	}
	tf := readRepoFile(t, "build/darwin/Taskfile.yml")
	for _, re := range []*regexp.Regexp{
		regexp.MustCompile(`CGO_CFLAGS: "-mmacosx-version-min=([0-9.]+)"`),
		regexp.MustCompile(`CGO_LDFLAGS: "-mmacosx-version-min=([0-9.]+)"`),
		regexp.MustCompile(`MACOSX_DEPLOYMENT_TARGET: "([0-9.]+)"`),
	} {
		ms := re.FindAllStringSubmatch(tf, -1)
		if len(ms) == 0 {
			t.Errorf("build/darwin/Taskfile.yml: %s not found", re)
		}
		for _, m := range ms {
			if m[1] != wantMinMacOS {
				t.Errorf("build/darwin/Taskfile.yml: %s = %q, want %q", re, m[1], wantMinMacOS)
			}
		}
	}
}
