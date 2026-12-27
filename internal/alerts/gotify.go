package alerts

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"strings"
	"time"
)

type GotifyConfig struct {
	URL      string `json:"url"`
	Token    string `json:"token"`
	Priority int    `json:"priority"`
}

type GotifyNotifier struct {
	cfg    GotifyConfig
	client *http.Client
}

func NewGotifyNotifier(cfg GotifyConfig) *GotifyNotifier {
	if cfg.Priority <= 0 {
		cfg.Priority = 6
	}
	return &GotifyNotifier{
		cfg:    cfg,
		client: &http.Client{Timeout: 8 * time.Second},
	}
}

func (g *GotifyNotifier) Send(ctx context.Context, n Notification) error {
	base := strings.TrimRight(strings.TrimSpace(g.cfg.URL), "/")
	if base == "" || g.cfg.Token == "" {
		return fmt.Errorf("gotify url and token are required")
	}

	priority := g.cfg.Priority
	if n.Severity == "critical" {
		priority = 9
	}

	payload := map[string]any{
		"title":    n.Title,
		"message":  n.Message,
		"priority": priority,
	}
	body, err := json.Marshal(payload)
	if err != nil {
		return err
	}

	req, err := http.NewRequestWithContext(ctx, http.MethodPost, base+"/message", bytes.NewReader(body))
	if err != nil {
		return err
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("X-Gotify-Key", g.cfg.Token)

	resp, err := g.client.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()

	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return fmt.Errorf("gotify returned status %d", resp.StatusCode)
	}
	return nil
}
