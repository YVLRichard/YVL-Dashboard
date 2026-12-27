package agent

import (
	"context"
	"encoding/json"
	"log"
	"net/http"
	"strings"
	"time"

	"github.com/gorilla/websocket"

	"pulseglass/internal/collector"
)

type Client struct {
	hubURL    string
	token     string
	collector collector.Collector
	interval  time.Duration
}

func NewClient(hubURL, token string, col collector.Collector, interval time.Duration) *Client {
	wsURL := strings.TrimRight(strings.TrimSpace(hubURL), "/")
	if strings.HasPrefix(wsURL, "https://") {
		wsURL = "wss://" + strings.TrimPrefix(wsURL, "https://")
	} else if strings.HasPrefix(wsURL, "http://") {
		wsURL = "ws://" + strings.TrimPrefix(wsURL, "http://")
	}
	if !strings.HasSuffix(wsURL, "/ws/agent") {
		wsURL += "/ws/agent"
	}
	if interval < 1*time.Second {
		interval = 2 * time.Second
	}
	return &Client{
		hubURL:    wsURL,
		token:     token,
		collector: col,
		interval:  interval,
	}
}

func (c *Client) Run(ctx context.Context) {
	backoff := 2 * time.Second
	for {
		if ctx.Err() != nil {
			return
		}
		err := c.connectAndStream(ctx)
		if err != nil {
			log.Printf("agent: disconnected from hub (%v), retrying in %s...", err, backoff)
		}
		select {
		case <-ctx.Done():
			return
		case <-time.After(backoff):
		}
		if backoff < 30*time.Second {
			backoff *= 2
		}
	}
}

func (c *Client) connectAndStream(ctx context.Context) error {
	headers := http.Header{}
	headers.Set("Authorization", "Bearer "+c.token)

	dialer := websocket.Dialer{
		HandshakeTimeout: 10 * time.Second,
	}
	conn, resp, err := dialer.DialContext(ctx, c.hubURL, headers)
	if err != nil {
		if resp != nil {
			log.Printf("agent: handshake failed with status %d", resp.StatusCode)
		}
		return err
	}
	defer conn.Close()
	log.Printf("agent: connected to hub %s", c.hubURL)

	ticker := time.NewTicker(c.interval)
	defer ticker.Stop()

	for {
		select {
		case <-ctx.Done():
			return nil
		case <-ticker.C:
			snap, err := c.collector.Collect(ctx)
			if err != nil {
				log.Printf("agent: collect error: %v", err)
				continue
			}
			payload, err := json.Marshal(snap)
			if err != nil {
				continue
			}
			_ = conn.SetWriteDeadline(time.Now().Add(10 * time.Second))
			if err := conn.WriteMessage(websocket.TextMessage, payload); err != nil {
				return err
			}
		}
	}
}
