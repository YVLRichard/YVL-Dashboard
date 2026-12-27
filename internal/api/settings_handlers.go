package api

import (
	"io"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"time"

	"github.com/google/uuid"

	"pulseglass/internal/models"
)

func isSafeAssetURL(raw string) bool {
	raw = strings.TrimSpace(raw)
	if raw == "" {
		return true
	}
	if strings.ContainsAny(raw, " \t\r\n'\"()<>\\") {
		return false
	}
	if strings.HasPrefix(raw, "/uploads/") && !strings.Contains(raw, "..") {
		return true
	}
	u, err := url.Parse(raw)
	if err != nil {
		return false
	}
	return (u.Scheme == "http" || u.Scheme == "https") && u.Host != ""
}

func isSafeLauncherURL(raw string) bool {
	raw = strings.TrimSpace(raw)
	if raw == "" {
		return false
	}
	if strings.ContainsAny(raw, " \t\r\n'\"<>\\") {
		return false
	}
	if strings.HasPrefix(raw, "/") && !strings.HasPrefix(raw, "//") {
		return true
	}
	u, err := url.Parse(raw)
	if err != nil {
		return false
	}
	return (u.Scheme == "http" || u.Scheme == "https") && u.Host != ""
}

func isSafeLauncherIcon(raw string) bool {
	raw = strings.TrimSpace(raw)
	if raw == "" {
		return true
	}
	if strings.HasPrefix(raw, "lucide:") {
		name := strings.TrimPrefix(raw, "lucide:")
		if name == "" || len(name) > 40 {
			return false
		}
		for _, r := range name {
			if !((r >= 'a' && r <= 'z') || (r >= '0' && r <= '9') || r == '-') {
				return false
			}
		}
		return true
	}
	return isSafeAssetURL(raw)
}

func isSafeHexColor(raw string) bool {
	raw = strings.TrimSpace(raw)
	if raw == "" {
		return true
	}
	if len(raw) != 7 || raw[0] != '#' {
		return false
	}
	for _, r := range raw[1:] {
		if !((r >= '0' && r <= '9') || (r >= 'a' && r <= 'f') || (r >= 'A' && r <= 'F')) {
			return false
		}
	}
	return true
}

func (s *Server) handleGetSettings(w http.ResponseWriter, r *http.Request) {
	settings, err := s.db.GetAppSettings()
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to load settings")
		return
	}
	writeJSON(w, http.StatusOK, settings)
}

func (s *Server) handleSaveSettings(w http.ResponseWriter, r *http.Request) {
	var req models.AppSettings
	if err := decodeJSON(r, &req); err != nil {
		writeError(w, http.StatusBadRequest, "invalid settings payload")
		return
	}

	req.LogoURL = strings.TrimSpace(req.LogoURL)
	req.BackgroundURL = strings.TrimSpace(req.BackgroundURL)
	if !isSafeAssetURL(req.LogoURL) || !isSafeAssetURL(req.BackgroundURL) {
		writeError(w, http.StatusBadRequest, "invalid image URL (must be http(s) or /uploads/)")
		return
	}
	if req.Title == "" {
		req.Title = "PulseGlass"
	}
	switch req.Theme {
	case "aurora", "obsidian", "oled", "catppuccin-mocha", "nord", "tokyo-night", "dracula":
	default:
		req.Theme = "aurora"
	}
	switch req.BackgroundAnimation {
	case "none", "starfield", "halo", "aurora", "waves", "grid", "particles", "fireflies", "matrix", "prism", "snow":
	default:
		req.BackgroundAnimation = "none"
	}
	if req.BackgroundAnimationOpacity < 0.05 || req.BackgroundAnimationOpacity > 1.0 {
		req.BackgroundAnimationOpacity = 0.75
	}
	req.BackgroundAnimationColor = strings.ToLower(strings.TrimSpace(req.BackgroundAnimationColor))
	if !isSafeHexColor(req.BackgroundAnimationColor) {
		req.BackgroundAnimationColor = ""
	}
	if req.BackgroundAnimationSpeed < 0.2 || req.BackgroundAnimationSpeed > 3.0 {
		req.BackgroundAnimationSpeed = 1.0
	}
	if req.BackgroundAnimationDensity < 0.3 || req.BackgroundAnimationDensity > 2.0 {
		req.BackgroundAnimationDensity = 1.0
	}
	if req.CardBlur < 0 || req.CardBlur > 40 {
		req.CardBlur = 18
	}
	if req.CardOpacity < 0.0 || req.CardOpacity > 1.0 {
		req.CardOpacity = 0.52
	}
	if req.TileStyles == nil {
		req.TileStyles = map[string]models.TileStyle{}
	} else {
		for k, st := range req.TileStyles {
			if st.Opacity != nil {
				v := *st.Opacity
				if v < 0 {
					v = 0
				} else if v > 1 {
					v = 1
				}
				st.Opacity = &v
			}
			if st.Blur != nil {
				b := *st.Blur
				if b < 0 {
					b = 0
				} else if b > 40 {
					b = 40
				}
				st.Blur = &b
			}
			req.TileStyles[k] = st
		}
	}
	req.WeatherCity = strings.TrimSpace(req.WeatherCity)
	if req.WeatherCity == "" {
		req.WeatherCity = "Paris"
	}
	if req.AutoBackupIntervalHours < 1 || req.AutoBackupIntervalHours > 720 {
		req.AutoBackupIntervalHours = 24
	}
	if req.AutoBackupRetention < 1 || req.AutoBackupRetention > 90 {
		req.AutoBackupRetention = 7
	}
	if req.TempUnit != "C" && req.TempUnit != "F" {
		req.TempUnit = "C"
	}
	if req.NetUnit != "bps" && req.NetUnit != "Bps" {
		req.NetUnit = "bps"
	}
	if req.RefreshSec != 0.5 && req.RefreshSec != 1 && req.RefreshSec != 2 && req.RefreshSec != 5 {
		req.RefreshSec = 1
	}
	if req.RetentionDays < 1 || req.RetentionDays > 90 {
		req.RetentionDays = 7
	}
	if req.HiddenWidgets == nil {
		req.HiddenWidgets = []string{}
	}
	if req.Layout == nil {
		req.Layout = map[string]any{}
	}
	if req.LauncherCategories == nil {
		req.LauncherCategories = []models.LauncherCategory{}
	} else {
		cleanCats := make([]models.LauncherCategory, 0, len(req.LauncherCategories))
		seenCatIDs := make(map[string]bool, len(req.LauncherCategories))
		for _, cat := range req.LauncherCategories {
			cat.ID = strings.TrimSpace(cat.ID)
			cat.Name = strings.TrimSpace(cat.Name)
			cat.ParentID = strings.TrimSpace(cat.ParentID)
			cat.Icon = strings.TrimSpace(cat.Icon)
			cat.Color = strings.ToLower(strings.TrimSpace(cat.Color))
			if cat.Name == "" {
				writeError(w, http.StatusBadRequest, "invalid launcher category name")
				return
			}
			if cat.Icon == "" {
				cat.Icon = "lucide:folder"
			}
			if !isSafeLauncherIcon(cat.Icon) {
				writeError(w, http.StatusBadRequest, "invalid launcher category icon")
				return
			}
			if !isSafeHexColor(cat.Color) {
				writeError(w, http.StatusBadRequest, "invalid launcher category color (must be #RRGGBB)")
				return
			}
			if cat.Color == "" {
				cat.Color = "#22d3ee"
			}
			if cat.ID == "" || seenCatIDs[cat.ID] {
				cat.ID = uuid.NewString()
			}
			seenCatIDs[cat.ID] = true
			cleanCats = append(cleanCats, cat)
		}
		// Enforce valid 2-level hierarchy (category -> subcategory) without cycles
		catByID := make(map[string]models.LauncherCategory, len(cleanCats))
		for _, c := range cleanCats {
			catByID[c.ID] = c
		}
		for i := range cleanCats {
			pid := cleanCats[i].ParentID
			if pid == "" {
				continue
			}
			parent, exists := catByID[pid]
			if !exists || pid == cleanCats[i].ID || parent.ParentID != "" {
				cleanCats[i].ParentID = ""
			}
		}
		req.LauncherCategories = cleanCats
	}

	validCatIDs := make(map[string]bool, len(req.LauncherCategories))
	for _, c := range req.LauncherCategories {
		validCatIDs[c.ID] = true
	}

	if req.LauncherApps == nil {
		req.LauncherApps = []models.LauncherApp{}
	} else {
		cleanApps := make([]models.LauncherApp, 0, len(req.LauncherApps))
		for _, app := range req.LauncherApps {
			app.ID = strings.TrimSpace(app.ID)
			app.Name = strings.TrimSpace(app.Name)
			app.URL = strings.TrimSpace(app.URL)
			app.Icon = strings.TrimSpace(app.Icon)
			app.IconColor = strings.TrimSpace(app.IconColor)
			app.BorderColor = strings.TrimSpace(app.BorderColor)
			if app.IconColor != "" && !isSafeHexColor(app.IconColor) {
				app.IconColor = ""
			}
			if app.BorderColor != "" && !isSafeHexColor(app.BorderColor) {
				app.BorderColor = ""
			}
			app.Category = strings.TrimSpace(app.Category)
			app.CategoryID = strings.TrimSpace(app.CategoryID)
			app.Description = strings.TrimSpace(app.Description)
			app.ServiceID = strings.TrimSpace(app.ServiceID)
			if app.CategoryID != "" && !validCatIDs[app.CategoryID] {
				app.CategoryID = ""
			}
			if app.Name == "" || !isSafeLauncherURL(app.URL) {
				writeError(w, http.StatusBadRequest, "invalid launcher app name or URL (must be http(s) or /path)")
				return
			}
			if !isSafeLauncherIcon(app.Icon) {
				writeError(w, http.StatusBadRequest, "invalid launcher app icon")
				return
			}
			if app.ID == "" {
				app.ID = uuid.NewString()
			}
			cleanApps = append(cleanApps, app)
		}
		req.LauncherApps = cleanApps
	}

	if err := s.db.SaveAppSettings(req); err != nil {
		writeError(w, http.StatusInternalServerError, "failed to save settings")
		return
	}
	s.hub.SetInterval(time.Duration(req.RefreshSec * float64(time.Second)))
	if s.backups != nil {
		s.backups.UpdateConfig(req.AutoBackupEnabled, req.AutoBackupIntervalHours, req.AutoBackupRetention)
	}
	writeJSON(w, http.StatusOK, req)
}

func (s *Server) handleUploadBackground(w http.ResponseWriter, r *http.Request) {
	r.Body = http.MaxBytesReader(w, r.Body, 8<<20)
	if err := r.ParseMultipartForm(8 << 20); err != nil {
		writeError(w, http.StatusBadRequest, "file too large (max 8MB)")
		return
	}

	file, header, err := r.FormFile("file")
	if err != nil {
		writeError(w, http.StatusBadRequest, "missing file field")
		return
	}
	defer file.Close()

	ext := strings.ToLower(filepath.Ext(header.Filename))
	switch ext {
	case ".jpg", ".jpeg", ".png", ".webp":
	default:
		writeError(w, http.StatusBadRequest, "unsupported image format (jpg, png, webp)")
		return
	}

	uploadDir := filepath.Join(s.cfg.DataDir, "uploads")
	if err := os.MkdirAll(uploadDir, 0o750); err != nil {
		writeError(w, http.StatusInternalServerError, "failed to create upload directory")
		return
	}

	filename := "bg-" + uuid.NewString()[:8] + ext
	dstPath := filepath.Join(uploadDir, filename)
	dst, err := os.Create(dstPath)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to save image")
		return
	}
	defer dst.Close()

	if _, err := io.Copy(dst, file); err != nil {
		writeError(w, http.StatusInternalServerError, "failed to write image")
		return
	}

	writeJSON(w, http.StatusCreated, map[string]string{
		"url": "/uploads/" + filename,
	})
}
