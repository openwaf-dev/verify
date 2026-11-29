package challengejs

import (
	"encoding/json"
	"os"
	"os/exec"
	"path/filepath"
	"testing"
)

// owafVerify.fetch calls onPass only when the repeated request got through the edge: the origin's answer (also a 404),
// never a block, a rate limit or a server error after the solve.
func TestInlineFetchPassOnlyWhenThrough(t *testing.T) {
	node, err := exec.LookPath("node")
	if err != nil {
		t.Skip("node not installed")
	}
	script := filepath.Join(t.TempDir(), "inline.min.js")
	if err := os.WriteFile(script, Inline, 0o600); err != nil {
		t.Fatal(err)
	}
	out, err := exec.Command(node, "testdata/inline.mjs", script).Output()
	if err != nil {
		t.Fatalf("node: %v", err)
	}
	var runs map[string]struct {
		Challenge, Pass bool
		Status          int
		Requests        int
	}
	if err := json.Unmarshal(out, &runs); err != nil {
		t.Fatalf("runs %q: %v", out, err)
	}
	for name, want := range map[string]struct {
		pass   bool
		status int
	}{"ok": {true, 200}, "notfound": {true, 404}, "block": {false, 403}, "limited": {false, 429}, "down": {false, 503}} {
		r, ok := runs[name]
		if !ok || !r.Challenge || r.Requests != 2 || r.Status != want.status || r.Pass != want.pass {
			t.Errorf("%s: %+v, want onPass %t and status %d after one check", name, r, want.pass, want.status)
		}
	}
}
