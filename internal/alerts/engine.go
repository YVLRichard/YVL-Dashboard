package alerts

import (
	"context"
	"fmt"
	"log"
	"strings"
	"sync"
	"time"

	"pulseglass/internal/crypto"
	"pulseglass/internal/models"
	"pulseglass/internal/storage"
)

type Engine struct {
	db             *storage.DB
	vault          *crypto.Vault
	mu             sync.Mutex
	breachSince    map[string]time.Time
	cooldownUntil  map[string]time.Time
	cooldownPeriod time.Duration
}

func NewEngine(db *storage.DB, vault *crypto.Vault) *Engine {
	return &Engine{
		db:             db,
		vault:          vault,
		breachSince:    make(map[string]time.Time),
		cooldownUntil:  make(map[string]time.Time),
		cooldownPeriod: 10 * time.Minute,
	}
}

func (e *Engine) buildChannelNotifier(ch models.NotificationChannel) (Notifier, error) {
	if e.vault != nil {
		if plain, err := e.vault.Decrypt(ch.ConfigJSON); err == nil {
			ch.ConfigJSON = plain
		}
	}
	return BuildNotifier(ch)
}

func (e *Engine) RemoveNode(nodeID string) {
	suffix := ":" + nodeID
	e.mu.Lock()
	defer e.mu.Unlock()
	for k := range e.breachSince {
		if strings.HasSuffix(k, suffix) {
			delete(e.breachSince, k)
		}
	}
	for k := range e.cooldownUntil {
		if strings.HasSuffix(k, suffix) {
			delete(e.cooldownUntil, k)
		}
	}
}

func (e *Engine) EvaluateSnapshot(ctx context.Context, snap *models.MetricSnapshot) {
	rules, err := e.db.ListAlertRules()
	if err != nil || len(rules) == 0 {
		return
	}

	now := time.Now()
	maxDisk := 0.0
	for _, d := range snap.Disks {
		if d.UsedPercent > maxDisk {
			maxDisk = d.UsedPercent
		}
	}

	for _, rule := range rules {
		if !rule.Enabled || rule.Metric == "offline" {
			continue
		}
		if rule.NodeID != "*" && rule.NodeID != snap.NodeID {
			continue
		}

		var val float64
		var unit string
		switch rule.Metric {
		case "cpu":
			val = snap.CPUPercent
			unit = "%"
		case "ram":
			val = snap.RAMPercent
			unit = "%"
		case "disk":
			val = maxDisk
			unit = "%"
		case "temp":
			val = snap.TempCelsius
			unit = "°C"
		default:
			continue
		}

		key := rule.ID + ":" + snap.NodeID
		e.mu.Lock()
		if val >= rule.Threshold {
			since, exists := e.breachSince[key]
			if !exists {
				e.breachSince[key] = now
				e.mu.Unlock()
				continue
			}
			if now.Sub(since) >= time.Duration(rule.DurationSec)*time.Second {
				if cd, ok := e.cooldownUntil[key]; !ok || now.After(cd) {
					e.cooldownUntil[key] = now.Add(e.cooldownPeriod)
					e.mu.Unlock()
					msg := fmt.Sprintf("[%s] %s atteint %.1f%s (seuil: %.1f%s)",
						snap.NodeName, rule.Metric, val, unit, rule.Threshold, unit)
					e.trigger(ctx, rule, snap.NodeID, "warning", msg)
					continue
				}
			}
		} else {
			delete(e.breachSince, key)
		}
		e.mu.Unlock()
	}
}

func (e *Engine) EvaluateOffline(ctx context.Context, node models.Node) {
	rules, err := e.db.ListAlertRules()
	if err != nil {
		return
	}
	now := time.Now()
	for _, rule := range rules {
		if !rule.Enabled || rule.Metric != "offline" {
			continue
		}
		if rule.NodeID != "*" && rule.NodeID != node.ID {
			continue
		}
		key := rule.ID + ":" + node.ID
		e.mu.Lock()
		if cd, ok := e.cooldownUntil[key]; ok && now.Before(cd) {
			e.mu.Unlock()
			continue
		}
		e.cooldownUntil[key] = now.Add(e.cooldownPeriod)
		e.mu.Unlock()

		msg := fmt.Sprintf("Le serveur %s (%s) est hors ligne !", node.Name, node.IPLAN)
		e.trigger(ctx, rule, node.ID, "critical", msg)
	}
}

func (e *Engine) trigger(ctx context.Context, rule models.AlertRule, nodeID, severity, message string) {
	_ = e.db.InsertAlertEvent(rule.ID, nodeID, severity, message)
	_ = e.db.MarkAlertRuleTriggered(rule.ID, time.Now())

	ch, err := e.db.GetNotificationChannel(rule.ChannelID)
	if err != nil || ch == nil || !ch.Enabled {
		return
	}
	notifier, err := e.buildChannelNotifier(*ch)
	if err != nil {
		log.Printf("alerts: build notifier error: %v", err)
		return
	}
	if err := notifier.Send(ctx, Notification{
		Title:    "PulseGlass Alerte: " + rule.Name,
		Message:  message,
		Severity: severity,
		NodeID:   nodeID,
	}); err != nil {
		log.Printf("alerts: send notification error (%s): %v", ch.Name, err)
	}
}

// NotifyServiceTransition broadcasts automatic alerts on service up->down and down->up transitions
// to all enabled notification channels (ntfy, Discord, Gotify, Telegram, Webhook).
func (e *Engine) NotifyServiceTransition(ctx context.Context, svc models.ServiceStatus, isUp bool) {
	var title, message, severity string
	if isUp {
		title = fmt.Sprintf("Service rétabli : %s", svc.Name)
		message = fmt.Sprintf("✅ %s (%s) est de nouveau EN LIGNE (%d ms).", svc.Name, svc.Target, svc.LatencyMs)
		severity = "recovery"
	} else {
		title = fmt.Sprintf("Service hors ligne : %s", svc.Name)
		errDetail := svc.Error
		if errDetail == "" {
			errDetail = "injoignable"
		}
		message = fmt.Sprintf("🔴 %s (%s) est HORS LIGNE (%s).", svc.Name, svc.Target, errDetail)
		severity = "critical"
	}

	_ = e.db.InsertAlertEvent("service:"+svc.ID, "service:"+svc.Name, severity, message)

	channels, err := e.db.ListNotificationChannels()
	if err != nil {
		return
	}
	for _, ch := range channels {
		if !ch.Enabled {
			continue
		}
		notifier, err := e.buildChannelNotifier(ch)
		if err != nil {
			log.Printf("alerts: build notifier error (%s): %v", ch.Name, err)
			continue
		}
		if err := notifier.Send(ctx, Notification{
			Title:    title,
			Message:  message,
			Severity: severity,
			NodeID:   svc.ID,
		}); err != nil {
			log.Printf("alerts: service transition notify error (%s): %v", ch.Name, err)
		}
	}
}
