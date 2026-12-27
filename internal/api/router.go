package api

import (
	"encoding/json"
	"io/fs"
	"net"
	"net/http"
	"path/filepath"
	"strings"
	"time"

	"pulseglass/internal/auth"
	"pulseglass/internal/backup"
	"pulseglass/internal/config"
	"pulseglass/internal/crypto"
	"pulseglass/internal/hub"
	"pulseglass/internal/integrations"
	"pulseglass/internal/maintenance"
	"pulseglass/internal/storage"
)

type ctxKey string

const claimsCtxKey ctxKey = "claims"

type Server struct {
	cfg          *config.Config
	db           *storage.DB
	hub          *hub.Hub
	maint        *maintenance.Manager
	vault        *crypto.Vault
	integrations *integrations.Manager
	backups      *backup.Scheduler
	jwt          *auth.JWTManager
	loginLimit   *auth.RateLimiter
	webFS        fs.FS
}

func NewServer(cfg *config.Config, db *storage.DB, h *hub.Hub, m *maintenance.Manager, webFS fs.FS) *Server {
	settings, _ := db.GetAppSettings()
	bkEnabled := cfg.AutoBackupEnabled
	bkInterval := cfg.AutoBackupIntervalHours
	bkRetention := cfg.AutoBackupRetention
	if settings.AutoBackupIntervalHours > 0 {
		bkEnabled = settings.AutoBackupEnabled
		bkInterval = settings.AutoBackupIntervalHours
	}
	if settings.AutoBackupRetention > 0 {
		bkRetention = settings.AutoBackupRetention
	}
	return &Server{
		cfg:          cfg,
		db:           db,
		hub:          h,
		maint:        m,
		vault:        crypto.NewVault(cfg.JWTSecret),
		integrations: integrations.NewManager(),
		backups:      backup.NewScheduler(db, cfg.DataDir, bkEnabled, bkInterval, bkRetention),
		jwt:          auth.NewJWTManager(cfg.JWTSecret, cfg.CookieSecure),
		loginLimit:   auth.NewRateLimiter(5, 5*time.Minute, 10*time.Minute),
		webFS:        webFS,
	}
}

func (s *Server) BackupScheduler() *backup.Scheduler {
	return s.backups
}

func (s *Server) Handler() http.Handler {
	mux := http.NewServeMux()

	mux.HandleFunc("GET /api/auth/status", s.handleAuthStatus)
	mux.HandleFunc("POST /api/auth/setup", s.handleSetup)
	mux.HandleFunc("POST /api/auth/login", s.handleLogin)
	mux.HandleFunc("POST /api/auth/logout", s.handleLogout)

	mux.Handle("GET /api/auth/me", s.requireAuth(http.HandlerFunc(s.handleMe)))

	mux.Handle("GET /api/nodes", s.requireAuth(http.HandlerFunc(s.handleListNodes)))
	mux.Handle("PUT /api/nodes/{id}", s.requireAdmin(http.HandlerFunc(s.handleRenameNode)))
	mux.Handle("DELETE /api/nodes/{id}", s.requireAdmin(http.HandlerFunc(s.handleDeleteNode)))
	mux.Handle("GET /api/nodes/{id}/history", s.requireAuth(http.HandlerFunc(s.handleNodeHistory)))

	mux.Handle("GET /api/agents/tokens", s.requireAdmin(http.HandlerFunc(s.handleListTokens)))
	mux.Handle("POST /api/agents/tokens", s.requireAdmin(http.HandlerFunc(s.handleCreateToken)))
	mux.Handle("DELETE /api/agents/tokens/{id}", s.requireAdmin(http.HandlerFunc(s.handleDeleteToken)))

	mux.Handle("GET /api/settings", s.requireAuth(http.HandlerFunc(s.handleGetSettings)))
	mux.Handle("PUT /api/settings", s.requireAdmin(http.HandlerFunc(s.handleSaveSettings)))
	mux.Handle("POST /api/settings/background", s.requireAdmin(http.HandlerFunc(s.handleUploadBackground)))
	mux.Handle("POST /api/settings/backup/export", s.requireAdmin(http.HandlerFunc(s.handleExportBackup)))
	mux.Handle("POST /api/settings/backup/import", s.requireAdmin(http.HandlerFunc(s.handleImportBackup)))
	mux.Handle("POST /api/settings/backup/export-json", s.requireAdmin(http.HandlerFunc(s.handleExportJSON)))
	mux.Handle("POST /api/settings/backup/import-json", s.requireAdmin(http.HandlerFunc(s.handleImportJSON)))

	// SQLite automatic backups
	mux.Handle("GET /api/backups/sqlite", s.requireAdmin(http.HandlerFunc(s.handleSQLiteBackupsList)))
	mux.Handle("POST /api/backups/sqlite/run", s.requireAdmin(http.HandlerFunc(s.handleSQLiteBackupRun)))
	mux.Handle("GET /api/backups/sqlite/{name}/download", s.requireAdmin(http.HandlerFunc(s.handleSQLiteBackupDownload)))
	mux.Handle("DELETE /api/backups/sqlite/{name}", s.requireAdmin(http.HandlerFunc(s.handleSQLiteBackupDelete)))

	// Weather widget proxy
	mux.Handle("GET /api/weather", s.requireAuth(http.HandlerFunc(s.handleWeather)))

	// App Launcher API Integrations (50+ presets, AES-256-GCM secrets)
	mux.Handle("GET /api/integrations/presets", s.requireAuth(http.HandlerFunc(s.handleListIntegrationPresets)))
	mux.Handle("GET /api/integrations", s.requireAuth(http.HandlerFunc(s.handleListIntegrations)))
	mux.Handle("PUT /api/integrations/{appId}", s.requireAdmin(http.HandlerFunc(s.handleUpsertIntegration)))
	mux.Handle("DELETE /api/integrations/{appId}", s.requireAdmin(http.HandlerFunc(s.handleDeleteIntegration)))
	mux.Handle("GET /api/integrations/{appId}/stats", s.requireAuth(http.HandlerFunc(s.handleIntegrationStats)))
	mux.Handle("POST /api/integrations/test", s.requireAdmin(http.HandlerFunc(s.handleTestIntegration)))

	mux.HandleFunc("GET /api/public/status", s.handlePublicStatus)

	// Services & Dedicated Healthcheck
	mux.Handle("GET /api/services", s.requireAuth(http.HandlerFunc(s.handleListServices)))
	mux.Handle("GET /api/services/health", s.requireAuth(http.HandlerFunc(s.handleServicesHealth)))
	mux.Handle("GET /api/services/health/history", s.requireAuth(http.HandlerFunc(s.handleServicesHealthHistory)))
	mux.Handle("GET /api/services/{id}/history", s.requireAuth(http.HandlerFunc(s.handleServiceHistory)))
	mux.Handle("POST /api/services", s.requireAdmin(http.HandlerFunc(s.handleCreateService)))
	mux.Handle("PATCH /api/services/{id}", s.requireAdmin(http.HandlerFunc(s.handleUpdateService)))
	mux.Handle("DELETE /api/services/{id}", s.requireAdmin(http.HandlerFunc(s.handleDeleteService)))

	mux.Handle("GET /api/alerts/channels", s.requireAuth(http.HandlerFunc(s.handleListChannels)))
	mux.Handle("POST /api/alerts/channels", s.requireAdmin(http.HandlerFunc(s.handleCreateChannel)))
	mux.Handle("DELETE /api/alerts/channels/{id}", s.requireAdmin(http.HandlerFunc(s.handleDeleteChannel)))
	mux.Handle("POST /api/alerts/channels/{id}/test", s.requireAdmin(http.HandlerFunc(s.handleTestChannel)))

	mux.Handle("GET /api/alerts/rules", s.requireAuth(http.HandlerFunc(s.handleListRules)))
	mux.Handle("POST /api/alerts/rules", s.requireAdmin(http.HandlerFunc(s.handleCreateRule)))
	mux.Handle("DELETE /api/alerts/rules/{id}", s.requireAdmin(http.HandlerFunc(s.handleDeleteRule)))
	mux.Handle("GET /api/alerts/events", s.requireAuth(http.HandlerFunc(s.handleListEvents)))

	// Maintenance & OS Updates
	mux.Handle("GET /api/maintenance/overview", s.requireAuth(http.HandlerFunc(s.handleMaintenanceOverview)))
	mux.Handle("PUT /api/maintenance/nodes/{id}/ssh", s.requireAdmin(http.HandlerFunc(s.handleSaveMaintenanceSSH)))
	mux.Handle("POST /api/maintenance/check", s.requireAdmin(http.HandlerFunc(s.handleMaintenanceCheck)))
	mux.Handle("POST /api/maintenance/upgrade", s.requireAdmin(http.HandlerFunc(s.handleMaintenanceUpgrade)))
	mux.Handle("POST /api/maintenance/nodes/{id}/reboot", s.requireAdmin(http.HandlerFunc(s.handleMaintenanceReboot)))
	mux.Handle("GET /api/maintenance/jobs", s.requireAuth(http.HandlerFunc(s.handleMaintenanceJobs)))

	mux.Handle("GET /ws/metrics", s.requireAuth(http.HandlerFunc(s.handleMetricsWS)))
	mux.HandleFunc("GET /ws/agent", s.handleAgentWS)

	uploadDir := filepath.Join(s.cfg.DataDir, "uploads")
	uploadFS := http.StripPrefix("/uploads/", http.FileServer(http.Dir(uploadDir)))
	mux.HandleFunc("GET /uploads/", func(w http.ResponseWriter, r *http.Request) {
		if strings.HasSuffix(r.URL.Path, "/") {
			writeError(w, http.StatusNotFound, "not found")
			return
		}
		uploadFS.ServeHTTP(w, r)
	})

	mux.HandleFunc("/", s.handleSPA)

	return s.securityHeaders(mux)
}

func (s *Server) securityHeaders(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("X-Frame-Options", "DENY")
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("Referrer-Policy", "strict-origin-when-cross-origin")
		w.Header().Set("Permissions-Policy", "camera=(), microphone=(), geolocation=()")
		w.Header().Set("Content-Security-Policy",
			"default-src 'self'; "+
				"script-src 'self'; "+
				"worker-src 'self'; "+
				"manifest-src 'self'; "+
				"style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; "+
				"font-src 'self' https://fonts.gstatic.com data:; "+
				"img-src 'self' data: https: http:; "+
				"connect-src 'self' ws: wss:;")
		next.ServeHTTP(w, r)
	})
}

func (s *Server) handleSPA(w http.ResponseWriter, r *http.Request) {
	if strings.HasPrefix(r.URL.Path, "/api/") || strings.HasPrefix(r.URL.Path, "/ws/") {
		writeError(w, http.StatusNotFound, "not found")
		return
	}

	sub, err := fs.Sub(s.webFS, "web/dist")
	if err != nil {
		http.Error(w, "frontend bundle missing", http.StatusInternalServerError)
		return
	}

	reqPath := strings.TrimPrefix(filepath.Clean(r.URL.Path), "/")
	if reqPath == "" || reqPath == "." {
		reqPath = "index.html"
	}

	if f, err := sub.Open(reqPath); err == nil {
		_ = f.Close()
		if reqPath == "sw.js" || reqPath == "manifest.webmanifest" {
			w.Header().Set("Cache-Control", "no-cache")
		}
		if reqPath == "manifest.webmanifest" {
			w.Header().Set("Content-Type", "application/manifest+json; charset=utf-8")
		}
		http.FileServer(http.FS(sub)).ServeHTTP(w, r)
		return
	}

	indexBytes, err := fs.ReadFile(sub, "index.html")
	if err != nil {
		http.Error(w, "index.html not found", http.StatusNotFound)
		return
	}
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	_, _ = w.Write(indexBytes)
}

func (s *Server) clientIP(r *http.Request) string {
	if s.cfg.TrustProxy {
		if xff := r.Header.Get("X-Forwarded-For"); xff != "" {
			parts := strings.Split(xff, ",")
			return strings.TrimSpace(parts[0])
		}
		if xri := r.Header.Get("X-Real-IP"); xri != "" {
			return strings.TrimSpace(xri)
		}
	}
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		return r.RemoteAddr
	}
	return host
}

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}

func writeError(w http.ResponseWriter, status int, msg string) {
	writeJSON(w, status, map[string]string{"error": msg})
}

func decodeJSON(r *http.Request, dst any) error {
	dec := json.NewDecoder(http.MaxBytesReader(nil, r.Body, 1<<20))
	dec.DisallowUnknownFields()
	return dec.Decode(dst)
}
