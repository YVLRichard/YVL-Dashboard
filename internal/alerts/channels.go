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

type NtfyConfig struct {
	URL      string `json:"url"`      // e.g. https://ntfy.sh
	Topic    string `json:"topic"`    // e.g. pulseglass-alerts
	Token    string `json:"token"`    // optional Bearer token
	Priority string `json:"priority"` // optional: default, high, urgent
}

type NtfyNotifier struct {
	cfg    NtfyConfig
	client *http.Client
}

func NewNtfyNotifier(cfg NtfyConfig) *NtfyNotifier {
	return &NtfyNotifier{
		cfg:    cfg,
		client: &http.Client{Timeout: 8 * time.Second},
	}
}

func (n *NtfyNotifier) Send(ctx context.Context, notif Notification) error {
	base := strings.TrimRight(strings.TrimSpace(n.cfg.URL), "/")
	topic := strings.TrimLeft(strings.TrimSpace(n.cfg.Topic), "/")
	if base == "" || topic == "" {
		return fmt.Errorf("ntfy url and topic are required")
	}
	endpoint := base + "/" + topic

	req, err := http.NewRequestWithContext(ctx, http.MethodPost, endpoint, bytes.NewBufferString(notif.Message))
	if err != nil {
		return err
	}
	req.Header.Set("Title", notif.Title)
	prio := strings.TrimSpace(n.cfg.Priority)
	if prio == "" {
		if notif.Severity == "critical" {
			prio = "urgent"
		} else if notif.Severity == "recovery" || notif.Severity == "info" {
			prio = "default"
		} else {
			prio = "high"
		}
	}
	req.Header.Set("Priority", prio)
	if notif.Severity == "critical" {
		req.Header.Set("Tags", "rotating_light")
	} else if notif.Severity == "recovery" {
		req.Header.Set("Tags", "white_check_mark")
	} else {
		req.Header.Set("Tags", "warning")
	}
	if tok := strings.TrimSpace(n.cfg.Token); tok != "" {
		req.Header.Set("Authorization", "Bearer "+tok)
	}

	resp, err := n.client.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	if resp.StatusCode >= 300 {
		return fmt.Errorf("ntfy returned status %d", resp.StatusCode)
	}
	return nil
}

type DiscordConfig struct {
	WebhookURL string `json:"webhook_url"`
	Username   string `json:"username,omitempty"`
}

type DiscordNotifier struct {
	cfg    DiscordConfig
	client *http.Client
}

func NewDiscordNotifier(cfg DiscordConfig) *DiscordNotifier {
	return &DiscordNotifier{
		cfg:    cfg,
		client: &http.Client{Timeout: 8 * time.Second},
	}
}

func (d *DiscordNotifier) Send(ctx context.Context, notif Notification) error {
	url := strings.TrimSpace(d.cfg.WebhookURL)
	if url == "" {
		return fmt.Errorf("discord webhook_url is required")
	}
	color := 0xf59e0b // amber
	switch notif.Severity {
	case "critical":
		color = 0xf43f5e // rose
	case "recovery":
		color = 0x10b981 // emerald
	case "info":
		color = 0x22d3ee // cyan
	}

	username := strings.TrimSpace(d.cfg.Username)
	if username == "" {
		username = "PulseGlass"
	}

	body := map[string]any{
		"username": username,
		"embeds": []map[string]any{
			{
				"title":       notif.Title,
				"description": notif.Message,
				"color":       color,
				"timestamp":   time.Now().UTC().Format(time.RFC3339),
			},
		},
	}
	raw, err := json.Marshal(body)
	if err != nil {
		return err
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, url, bytes.NewReader(raw))
	if err != nil {
		return err
	}
	req.Header.Set("Content-Type", "application/json")
	resp, err := d.client.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	if resp.StatusCode >= 300 {
		return fmt.Errorf("discord returned status %d", resp.StatusCode)
	}
	return nil
}

type TelegramConfig struct {
	BotToken string `json:"bot_token"`
	ChatID   string `json:"chat_id"`
}

type TelegramNotifier struct {
	cfg    TelegramConfig
	client *http.Client
}

func NewTelegramNotifier(cfg TelegramConfig) *TelegramNotifier {
	return &TelegramNotifier{
		cfg:    cfg,
		client: &http.Client{Timeout: 8 * time.Second},
	}
}

func (t *TelegramNotifier) Send(ctx context.Context, notif Notification) error {
	token := strings.TrimSpace(t.cfg.BotToken)
	chatID := strings.TrimSpace(t.cfg.ChatID)
	if token == "" || chatID == "" {
		return fmt.Errorf("telegram bot_token and chat_id are required")
	}
	endpoint := fmt.Sprintf("https://api.telegram.org/bot%s/sendMessage", token)
	text := fmt.Sprintf("*%s*\n%s", notif.Title, notif.Message)
	body := map[string]any{
		"chat_id":    chatID,
		"text":       text,
		"parse_mode": "Markdown",
	}
	raw, err := json.Marshal(body)
	if err != nil {
		return err
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, endpoint, bytes.NewReader(raw))
	if err != nil {
		return err
	}
	req.Header.Set("Content-Type", "application/json")
	resp, err := t.client.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	if resp.StatusCode >= 300 {
		return fmt.Errorf("telegram returned status %d", resp.StatusCode)
	}
	return nil
}
