package alerts

import (
	"context"
	"encoding/json"
	"fmt"
	"sync"

	"pulseglass/internal/models"
)

type Notification struct {
	Title    string
	Message  string
	Severity string
	NodeID   string
}

type Notifier interface {
	Send(ctx context.Context, n Notification) error
}

type NotifierFactory func(configJSON string) (Notifier, error)

var (
	registryMu sync.RWMutex
	registry   = make(map[string]NotifierFactory)
)

func RegisterNotifier(typ string, factory NotifierFactory) {
	registryMu.Lock()
	defer registryMu.Unlock()
	registry[typ] = factory
}

func IsNotifierSupported(typ string) bool {
	registryMu.RLock()
	defer registryMu.RUnlock()
	_, ok := registry[typ]
	return ok
}

func init() {
	RegisterNotifier("gotify", func(configJSON string) (Notifier, error) {
		var cfg GotifyConfig
		if err := json.Unmarshal([]byte(configJSON), &cfg); err != nil {
			return nil, fmt.Errorf("invalid gotify config: %w", err)
		}
		return NewGotifyNotifier(cfg), nil
	})
	RegisterNotifier("webhook", func(configJSON string) (Notifier, error) {
		var cfg WebhookConfig
		if err := json.Unmarshal([]byte(configJSON), &cfg); err != nil {
			return nil, fmt.Errorf("invalid webhook config: %w", err)
		}
		return NewWebhookNotifier(cfg), nil
	})
	RegisterNotifier("ntfy", func(configJSON string) (Notifier, error) {
		var cfg NtfyConfig
		if err := json.Unmarshal([]byte(configJSON), &cfg); err != nil {
			return nil, fmt.Errorf("invalid ntfy config: %w", err)
		}
		return NewNtfyNotifier(cfg), nil
	})
	RegisterNotifier("discord", func(configJSON string) (Notifier, error) {
		var cfg DiscordConfig
		if err := json.Unmarshal([]byte(configJSON), &cfg); err != nil {
			return nil, fmt.Errorf("invalid discord config: %w", err)
		}
		return NewDiscordNotifier(cfg), nil
	})
	RegisterNotifier("telegram", func(configJSON string) (Notifier, error) {
		var cfg TelegramConfig
		if err := json.Unmarshal([]byte(configJSON), &cfg); err != nil {
			return nil, fmt.Errorf("invalid telegram config: %w", err)
		}
		return NewTelegramNotifier(cfg), nil
	})
}

func BuildNotifier(ch models.NotificationChannel) (Notifier, error) {
	registryMu.RLock()
	factory, ok := registry[ch.Type]
	registryMu.RUnlock()
	if !ok {
		return nil, fmt.Errorf("unsupported notifier type: %s", ch.Type)
	}
	return factory(ch.ConfigJSON)
}
