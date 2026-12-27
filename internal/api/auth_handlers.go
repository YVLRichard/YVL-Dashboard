package api

import (
	"net/http"
	"strings"

	"pulseglass/internal/auth"
)

var dummyPasswordHash = func() string {
	h, err := auth.HashPassword("pulseglass-timing-equalizer-placeholder")
	if err != nil {
		return ""
	}
	return h
}()

func (s *Server) handleAuthStatus(w http.ResponseWriter, r *http.Request) {
	count, err := s.db.CountUsers()
	if err != nil {
		writeError(w, http.StatusInternalServerError, "database error")
		return
	}

	authenticated := false
	var username string
	var role string
	ssoActive := false

	if claims, isSSO := s.resolveClaims(r); claims != nil {
		authenticated = true
		username = claims.Username
		role = claims.Role
		ssoActive = isSSO
	}

	writeJSON(w, http.StatusOK, map[string]any{
		"needs_setup":   count == 0 && !ssoActive,
		"authenticated": authenticated,
		"username":      username,
		"role":          role,
		"sso_active":    ssoActive,
		"sso_enabled":   s.cfg.SSOEnabled && s.cfg.TrustProxy,
	})
}

func (s *Server) handleSetup(w http.ResponseWriter, r *http.Request) {
	count, err := s.db.CountUsers()
	if err != nil {
		writeError(w, http.StatusInternalServerError, "database error")
		return
	}
	if count > 0 {
		writeError(w, http.StatusForbidden, "admin account already initialized")
		return
	}

	var req struct {
		Username string `json:"username"`
		Password string `json:"password"`
	}
	if err := decodeJSON(r, &req); err != nil {
		writeError(w, http.StatusBadRequest, "invalid request body")
		return
	}

	req.Username = strings.TrimSpace(req.Username)
	if len(req.Username) < 3 || len(req.Username) > 48 {
		writeError(w, http.StatusBadRequest, "username must be between 3 and 48 characters")
		return
	}
	if len(req.Password) < 8 {
		writeError(w, http.StatusBadRequest, "password must be at least 8 characters")
		return
	}

	hash, err := auth.HashPassword(req.Password)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to hash password")
		return
	}

	user, err := s.db.CreateUser(req.Username, hash, "admin")
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to create admin user")
		return
	}

	token, err := s.jwt.Generate(user.ID, user.Username, user.Role)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to create session")
		return
	}
	s.jwt.SetCookie(w, token)

	writeJSON(w, http.StatusCreated, map[string]any{
		"user": user,
	})
}

func (s *Server) handleLogin(w http.ResponseWriter, r *http.Request) {
	ip := s.clientIP(r)
	if !s.loginLimit.Allow(ip) {
		writeError(w, http.StatusTooManyRequests, "too many login attempts, please try again later")
		return
	}

	var req struct {
		Username string `json:"username"`
		Password string `json:"password"`
	}
	if err := decodeJSON(r, &req); err != nil {
		writeError(w, http.StatusBadRequest, "invalid request body")
		return
	}

	user, err := s.db.GetUserByUsername(strings.TrimSpace(req.Username))
	if err != nil || user == nil {
		if dummyPasswordHash != "" {
			_, _ = auth.VerifyPassword(req.Password, dummyPasswordHash)
		}
		writeError(w, http.StatusUnauthorized, "invalid credentials")
		return
	}

	ok, err := auth.VerifyPassword(req.Password, user.PasswordHash)
	if err != nil || !ok {
		writeError(w, http.StatusUnauthorized, "invalid credentials")
		return
	}

	s.loginLimit.Reset(ip)
	token, err := s.jwt.Generate(user.ID, user.Username, user.Role)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to create session")
		return
	}
	s.jwt.SetCookie(w, token)

	writeJSON(w, http.StatusOK, map[string]any{
		"user": user,
	})
}

func (s *Server) handleLogout(w http.ResponseWriter, r *http.Request) {
	s.jwt.ClearCookie(w)
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (s *Server) handleMe(w http.ResponseWriter, r *http.Request) {
	claims, _ := r.Context().Value(claimsCtxKey).(*auth.Claims)
	writeJSON(w, http.StatusOK, map[string]any{
		"id":       claims.UserID,
		"username": claims.Username,
		"role":     claims.Role,
	})
}
