package backup

import (
	"context"
	"fmt"
	"log"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"sync"
	"time"

	"pulseglass/internal/storage"
)

type BackupFileInfo struct {
	Name      string    `json:"name"`
	SizeBytes int64     `json:"size_bytes"`
	CreatedAt time.Time `json:"created_at"`
}

type Scheduler struct {
	db        *storage.DB
	backupDir string

	mu            sync.RWMutex
	runMu         sync.Mutex // serializes RunNow to prevent concurrent VACUUM INTO collisions
	enabled       bool
	intervalHours int
	retention     int
	lastRun       *time.Time
	lastError     string
}

func NewScheduler(db *storage.DB, dataDir string, enabled bool, intervalHours, retention int) *Scheduler {
	if intervalHours < 1 {
		intervalHours = 24
	}
	if retention < 1 {
		retention = 7
	}
	dir := filepath.Join(dataDir, "backups")
	_ = os.MkdirAll(dir, 0o750)
	return &Scheduler{
		db:            db,
		backupDir:     dir,
		enabled:       enabled,
		intervalHours: intervalHours,
		retention:     retention,
	}
}

func (s *Scheduler) BackupDir() string {
	return s.backupDir
}

func (s *Scheduler) UpdateConfig(enabled bool, intervalHours, retention int) {
	if intervalHours < 1 {
		intervalHours = 24
	}
	if retention < 1 {
		retention = 7
	}
	s.mu.Lock()
	s.enabled = enabled
	s.intervalHours = intervalHours
	s.retention = retention
	s.mu.Unlock()
}

func (s *Scheduler) Status() map[string]any {
	s.mu.RLock()
	defer s.mu.RUnlock()
	files, _ := s.ListBackups()
	return map[string]any{
		"enabled":        s.enabled,
		"interval_hours": s.intervalHours,
		"retention":      s.retention,
		"backup_dir":     s.backupDir,
		"last_run":       s.lastRun,
		"last_error":     s.lastError,
		"files":          files,
	}
}

func (s *Scheduler) Start(ctx context.Context) {
	go s.loop(ctx)
}

func (s *Scheduler) loop(ctx context.Context) {
	// Check every 15 minutes whether a scheduled backup is due
	ticker := time.NewTicker(15 * time.Minute)
	defer ticker.Stop()

	// Run initial backup if none exists yet and auto-backup is enabled
	s.mu.RLock()
	en := s.enabled
	s.mu.RUnlock()
	if en {
		if files, err := s.ListBackups(); err == nil && len(files) == 0 {
			if _, err := s.RunNow(); err != nil {
				log.Printf("backup: initial sqlite backup failed: %v", err)
			}
		}
	}

	for {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
			s.mu.RLock()
			enabled := s.enabled
			interval := time.Duration(s.intervalHours) * time.Hour
			lastRun := s.lastRun
			s.mu.RUnlock()

			if !enabled {
				continue
			}
			due := lastRun == nil
			if !due {
				due = time.Since(*lastRun) >= interval
			} else if files, err := s.ListBackups(); err == nil && len(files) > 0 {
				due = time.Since(files[0].CreatedAt) >= interval
			}
			if due {
				if _, err := s.RunNow(); err != nil {
					log.Printf("backup: scheduled sqlite backup failed: %v", err)
				}
			}
		}
	}
}

func (s *Scheduler) RunNow() (*BackupFileInfo, error) {
	s.runMu.Lock()
	defer s.runMu.Unlock()

	if err := os.MkdirAll(s.backupDir, 0o750); err != nil {
		return nil, err
	}
	now := time.Now().UTC()
	baseName := fmt.Sprintf("pulseglass-%s", now.Format("20060102-150405"))
	filename := baseName + ".db"
	dest := filepath.Join(s.backupDir, filename)
	for i := 1; i <= 50; i++ {
		if _, err := os.Stat(dest); os.IsNotExist(err) {
			break
		}
		filename = fmt.Sprintf("%s-%d.db", baseName, i)
		dest = filepath.Join(s.backupDir, filename)
	}

	if err := s.db.VacuumInto(dest); err != nil {
		s.mu.Lock()
		s.lastError = err.Error()
		s.mu.Unlock()
		return nil, err
	}
	_ = os.Chmod(dest, 0o600)

	info, err := os.Stat(dest)
	if err != nil {
		return nil, err
	}

	s.mu.Lock()
	s.lastRun = &now
	s.lastError = ""
	retention := s.retention
	s.mu.Unlock()

	s.rotate(retention)

	return &BackupFileInfo{
		Name:      filename,
		SizeBytes: info.Size(),
		CreatedAt: info.ModTime().UTC(),
	}, nil
}

func (s *Scheduler) ListBackups() ([]BackupFileInfo, error) {
	entries, err := os.ReadDir(s.backupDir)
	if err != nil {
		if os.IsNotExist(err) {
			return []BackupFileInfo{}, nil
		}
		return nil, err
	}
	out := make([]BackupFileInfo, 0, len(entries))
	for _, e := range entries {
		if e.IsDir() || !strings.HasSuffix(e.Name(), ".db") {
			continue
		}
		info, err := e.Info()
		if err != nil {
			continue
		}
		out = append(out, BackupFileInfo{
			Name:      e.Name(),
			SizeBytes: info.Size(),
			CreatedAt: info.ModTime().UTC(),
		})
	}
	sort.Slice(out, func(i, j int) bool {
		return out[i].CreatedAt.After(out[j].CreatedAt)
	})
	return out, nil
}

func (s *Scheduler) rotate(keep int) {
	if keep < 1 {
		return
	}
	files, err := s.ListBackups()
	if err != nil || len(files) <= keep {
		return
	}
	for _, f := range files[keep:] {
		_ = os.Remove(filepath.Join(s.backupDir, f.Name))
	}
}
