package api

import (
	"context"
	"net/http"
	"strings"

	"pulseglass/internal/auth"
)

var (
	defaultSSOUserHeaders = []string{
		"Remote-User",
		"X-Authentik-Username",
		"X-Forwarded-User",
		"X-Auth-Request-User",
		"X-Pocket-ID-User",
		"Remote-Email",
	}
	defaultSSOGroupsHeaders = []string{
		"Remote-Groups",
		"X-Authentik-Groups",
		"X-Forwarded-Groups",
		"X-Auth-Request-Groups",
		"X-Pocket-ID-Groups",
	}
)

// resolveClaims resolves the authenticated user from either Forward Auth SSO headers
// (ONLY when both SSOEnabled and TrustProxy are enabled to prevent header spoofing)
// or the HMAC-signed HttpOnly session cookie.
func (s *Server) resolveClaims(r *http.Request) (*auth.Claims, bool) {
	if s.cfg.SSOEnabled && s.cfg.TrustProxy {
		if claims := s.resolveSSOClaims(r); claims != nil {
			return claims, true
		}
	}

	if cookie, err := r.Cookie(auth.SessionCookieName); err == nil && cookie.Value != "" {
		if claims, err := s.jwt.Verify(cookie.Value); err == nil {
			if claims.Role == "" {
				claims.Role = "admin"
			}
			return claims, false
		}
	}

	return nil, false
}

func isValidSSOUsername(u string) bool {
	if u == "" || len(u) > 128 {
		return false
	}
	for _, r := range u {
		if r < 0x20 || r == 0x7f {
			return false
		}
	}
	return true
}

func (s *Server) resolveSSOClaims(r *http.Request) *auth.Claims {
	var user string
	if s.cfg.SSOUserHeader != "" {
		user = strings.TrimSpace(r.Header.Get(s.cfg.SSOUserHeader))
	} else {
		for _, h := range defaultSSOUserHeaders {
			if v := strings.TrimSpace(r.Header.Get(h)); v != "" {
				user = v
				break
			}
		}
	}
	if !isValidSSOUsername(user) {
		return nil
	}

	var groupsRaw string
	if s.cfg.SSOGroupsHeader != "" {
		groupsRaw = r.Header.Get(s.cfg.SSOGroupsHeader)
	} else {
		for _, h := range defaultSSOGroupsHeaders {
			if v := r.Header.Get(h); v != "" {
				groupsRaw = v
				break
			}
		}
	}

	role := s.cfg.SSODefaultRole
	if role != "admin" && role != "viewer" {
		role = "viewer"
	}

	if groupsRaw != "" && s.cfg.SSOAdminGroup != "" {
		adminGroups := splitTokens(s.cfg.SSOAdminGroup)
		userGroups := splitTokens(groupsRaw)
		for _, ug := range userGroups {
			for _, ag := range adminGroups {
				if strings.EqualFold(ug, ag) {
					role = "admin"
					break
				}
			}
			if role == "admin" {
				break
			}
		}
	}

	return &auth.Claims{
		UserID:   0,
		Username: user,
		Role:     role,
	}
}

func splitTokens(raw string) []string {
	f := func(r rune) bool {
		return r == ',' || r == ';' || r == '|' || r == ' '
	}
	parts := strings.FieldsFunc(raw, f)
	out := make([]string, 0, len(parts))
	for _, p := range parts {
		if t := strings.TrimSpace(p); t != "" {
			out = append(out, t)
		}
	}
	return out
}

func (s *Server) requireAuth(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		claims, _ := s.resolveClaims(r)
		if claims == nil {
			writeError(w, http.StatusUnauthorized, "authentication required")
			return
		}
		ctx := context.WithValue(r.Context(), claimsCtxKey, claims)
		next.ServeHTTP(w, r.WithContext(ctx))
	})
}

func (s *Server) requireAdmin(next http.Handler) http.Handler {
	return s.requireAuth(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		claims, _ := r.Context().Value(claimsCtxKey).(*auth.Claims)
		if claims == nil || claims.Role != "admin" {
			writeError(w, http.StatusForbidden, "admin role required")
			return
		}
		next.ServeHTTP(w, r)
	}))
}
