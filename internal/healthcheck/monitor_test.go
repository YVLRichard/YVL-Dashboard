package healthcheck

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"

	"pulseglass/internal/models"
)

func TestIsStatusCodeUp(t *testing.T) {
	upCodes := []int{200, 204, 301, 302, 401, 403}
	for _, c := range upCodes {
		if !isStatusCodeUp(c) {
			t.Errorf("expected status %d to be UP", c)
		}
	}
	downCodes := []int{400, 404, 500, 502, 503}
	for _, c := range downCodes {
		if isStatusCodeUp(c) {
			t.Errorf("expected status %d to be DOWN", c)
		}
	}
}

func TestHEADFallbackToGET(t *testing.T) {
	var methods []string
	ts := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		methods = append(methods, r.Method)
		if r.Method == http.MethodHead {
			w.WriteHeader(http.StatusMethodNotAllowed)
			return
		}
		w.WriteHeader(http.StatusUnauthorized) // 401 should still be UP (SSO compatible)
	}))
	defer ts.Close()

	m := NewMonitor(nil, nil, nil)
	st := m.checkOne(context.Background(), models.MonitoredService{
		ID:      "svc-1",
		Name:    "SSO App",
		Type:    "http",
		Target:  ts.URL,
		Scope:   "internal",
		Enabled: true,
	})
	if !st.Up {
		t.Fatalf("expected service to be UP after HEAD->GET fallback + 401, got err=%q", st.Error)
	}
	if len(methods) != 2 || methods[0] != http.MethodHead || methods[1] != http.MethodGet {
		t.Fatalf("expected [HEAD GET], got %v", methods)
	}
}
