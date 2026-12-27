package integrations

import "testing"

func TestAllPresetsRegisteredAndUnique(t *testing.T) {
	if len(AllPresets) < 50 {
		t.Fatalf("expected at least 50 presets, got %d", len(AllPresets))
	}
	mgr := NewManager()
	seen := make(map[string]bool, len(AllPresets))
	for _, p := range AllPresets {
		if p.ID == "" || p.Name == "" || p.Category == "" {
			t.Errorf("preset has empty required metadata: %+v", p)
		}
		if seen[p.ID] {
			t.Errorf("duplicate preset ID: %s", p.ID)
		}
		seen[p.ID] = true
		if !mgr.HasFetcher(p.ID) {
			t.Errorf("preset %q has no registered fetcher", p.ID)
		}
	}
}
