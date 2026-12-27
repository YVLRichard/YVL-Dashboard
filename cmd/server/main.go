package main

import (
	"context"
	"flag"
	"log"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	pulseglass "pulseglass"
	"pulseglass/internal/agent"
	"pulseglass/internal/alerts"
	"pulseglass/internal/api"
	"pulseglass/internal/collector"
	"pulseglass/internal/config"
	"pulseglass/internal/crypto"
	"pulseglass/internal/hub"
	"pulseglass/internal/maintenance"
	"pulseglass/internal/storage"
)

func main() {
	cfg := config.Load()

	modeFlag := flag.String("mode", cfg.Mode, "Execution mode: hub or agent")
	hubURLFlag := flag.String("hub", cfg.HubURL, "Hub URL for agent mode (e.g. wss://monitor.example.com)")
	tokenFlag := flag.String("token", cfg.AgentToken, "Enrollment/agent token for agent mode")
	nameFlag := flag.String("name", cfg.NodeName, "Display name for this node")
	listenFlag := flag.String("listen", cfg.ListenAddr, "HTTP listen address for hub mode")
	flag.Parse()

	cfg.Mode = *modeFlag
	cfg.HubURL = *hubURLFlag
	cfg.AgentToken = *tokenFlag
	cfg.NodeName = *nameFlag
	cfg.ListenAddr = *listenFlag

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	if cfg.Mode == "agent" {
		if cfg.HubURL == "" || cfg.AgentToken == "" {
			log.Fatal("agent mode requires --hub (or HUB_URL) and --token (or AGENT_TOKEN)")
		}
		col := collector.NewLocalCollector("agent", cfg.NodeName)
		defer col.Close()
		client := agent.NewClient(cfg.HubURL, cfg.AgentToken, col, time.Duration(cfg.CollectIntervalMs)*time.Millisecond)
		log.Printf("PulseGlass Agent starting (node=%s, hub=%s)", cfg.NodeName, cfg.HubURL)
		client.Run(ctx)
		return
	}

	// Hub mode
	db, err := storage.Open(cfg.DBPath)
	if err != nil {
		log.Fatalf("failed to open sqlite db: %v", err)
	}
	defer db.Close()

	settings, _ := db.GetAppSettings()
	interval := time.Duration(settings.RefreshSec * float64(time.Second))
	if interval < 500*time.Millisecond {
		interval = time.Duration(cfg.CollectIntervalMs) * time.Millisecond
	}

	if cfg.SSOEnabled && !cfg.TrustProxy {
		log.Printf("WARNING: SSO_ENABLED=true is ignored while TRUST_PROXY=false (enable TRUST_PROXY=true only behind a trusted reverse proxy)")
	}

	localCol := collector.NewLocalCollector("local", cfg.NodeName)
	defer localCol.Close()
	vault := crypto.NewVault(cfg.JWTSecret)
	alertEngine := alerts.NewEngine(db, vault)
	h := hub.New(db, localCol, alertEngine, "local", cfg.NodeName, interval)
	h.Start(ctx)

	maintMgr, err := maintenance.NewManager(db, cfg.JWTSecret, func(evt maintenance.Event) {
		h.BroadcastMaintenance(evt)
	})
	if err != nil {
		log.Fatalf("failed to initialize maintenance manager: %v", err)
	}
	maintMgr.Start(ctx)

	srv := api.NewServer(cfg, db, h, maintMgr, pulseglass.WebFS)
	srv.BackupScheduler().Start(ctx)
	httpServer := &http.Server{
		Addr:              cfg.ListenAddr,
		Handler:           srv.Handler(),
		ReadHeaderTimeout: 10 * time.Second,
	}

	go func() {
		log.Printf("PulseGlass Hub listening on %s (db=%s)", cfg.ListenAddr, cfg.DBPath)
		if err := httpServer.ListenAndServe(); err != nil && err != http.ErrServerClosed {
			log.Fatalf("http server error: %v", err)
		}
	}()

	<-ctx.Done()
	log.Println("shutting down gracefully...")
	shutCtx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	_ = httpServer.Shutdown(shutCtx)
}
