package api

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"pulseglass/internal/config"
)

func TestSSORequiresTrustProxy(t *testing.T) {
	s := &Server{
		cfg: &config.Config{
			SSOEnabled:     true,
			TrustProxy:     false, // must block spoofed headers
			SSOAdminGroup:  "admin",
			SSODefaultRole: "viewer",
		},
	}
	req := httptest.NewRequest(http.MethodGet, "/api/settings", nil)
	req.Header.Set("Remote-User", "attacker")
	req.Header.Set("Remote-Groups", "admin")

	if claims, isSSO := s.resolveClaims(req); claims != nil || isSSO {
		t.Fatalf("SSO headers must be ignored when TrustProxy=false, got claims=%+v", claims)
	}
}

func TestSSORoleMapping(t *testing.T) {
	s := &Server{
		cfg: &config.Config{
			SSOEnabled:     true,
			TrustProxy:     true,
			SSOAdminGroup:  "pulseglass-admin,admins",
			SSODefaultRole: "viewer",
		},
	}

	reqViewer := httptest.NewRequest(http.MethodGet, "/api/nodes", nil)
	reqViewer.Header.Set("X-Authentik-Username", "alice")
	reqViewer.Header.Set("X-Authentik-Groups", "users,media")
	c1, isSSO := s.resolveClaims(reqViewer)
	if !isSSO || c1 == nil || c1.Username != "alice" || c1.Role != "viewer" {
		t.Fatalf("expected viewer role for alice, got %+v", c1)
	}

	reqAdmin := httptest.NewRequest(http.MethodGet, "/api/nodes", nil)
	reqAdmin.Header.Set("Remote-User", "bob")
	reqAdmin.Header.Set("Remote-Groups", "users,PulseGlass-Admin")
	c2, isSSO := s.resolveClaims(reqAdmin)
	if !isSSO || c2 == nil || c2.Username != "bob" || c2.Role != "admin" {
		t.Fatalf("expected admin role for bob, got %+v", c2)
	}
}

func TestRedactChannelConfigSecrets(t *testing.T) {
	raw := `{"url":"https://ntfy.sh","token":"tok123","bot_token":"123:XYZ","webhook_url":"https://discord.com/api/webhooks/1/secret"}`
	redacted := redactChannelConfig(raw)
	for _, secret := range []string{"tok123", "123:XYZ", "discord.com/api/webhooks/1/secret"} {
		if strings.Contains(redacted, secret) {
			t.Errorf("secret %q leaked in redacted config: %s", secret, redacted)
		}
	}
}

func TestSafeValidators(t *testing.T) {
	if !isSafeBackupFilename("pulseglass-20261227-220000.db") {
		t.Errorf("valid backup filename rejected")
	}
	for _, bad := range []string{"../etc/passwd.db", `a"b.db`, "foo.txt", "dir/file.db", ""} {
		if isSafeBackupFilename(bad) {
			t.Errorf("unsafe backup filename accepted: %q", bad)
		}
	}
	if !isSafeIntegrationURL("https://jellyfin.local:8096") || !isSafeIntegrationURL("") {
		t.Errorf("valid integration URL rejected")
	}
	for _, bad := range []string{"file:///etc/passwd", "javascript:alert(1)", "ftp://host", "http://bad host"} {
		if isSafeIntegrationURL(bad) {
			t.Errorf("unsafe integration URL accepted: %q", bad)
		}
	}
}
