package collector

import (
	"bufio"
	"context"
	"encoding/hex"
	"fmt"
	"io"
	"math"
	"net"
	"net/http"
	"os"
	"strings"
	"sync"
	"time"

	"pulseglass/internal/models"
)

type NetworkProbe struct {
	mu           sync.RWMutex
	ipLAN        string
	ipWAN        string
	gatewayIP    string
	pingGwMs     float64
	pingDNSMs    float64
	pingJitterMs float64
	dnsSamples   []float64
}

func NewNetworkProbe() *NetworkProbe {
	return NewNetworkProbeWithContext(context.Background())
}

func NewNetworkProbeWithContext(ctx context.Context) *NetworkProbe {
	np := &NetworkProbe{
		ipLAN:     detectLANIP(),
		gatewayIP: detectGatewayIP(),
	}
	go np.runLoop(ctx)
	return np
}

func (np *NetworkProbe) Snapshot() models.NetworkInfo {
	np.mu.RLock()
	defer np.mu.RUnlock()
	return models.NetworkInfo{
		IPLAN:        np.ipLAN,
		IPWAN:        np.ipWAN,
		GatewayIP:    np.gatewayIP,
		PingGwMs:     np.pingGwMs,
		PingDNSMs:    np.pingDNSMs,
		PingJitterMs: np.pingJitterMs,
	}
}

func (np *NetworkProbe) runLoop(ctx context.Context) {
	np.refreshWAN()
	np.measureLatency()

	latTicker := time.NewTicker(10 * time.Second)
	wanTicker := time.NewTicker(15 * time.Minute)
	defer latTicker.Stop()
	defer wanTicker.Stop()

	for {
		select {
		case <-ctx.Done():
			return
		case <-latTicker.C:
			np.measureLatency()
		case <-wanTicker.C:
			np.refreshWAN()
		}
	}
}

func (np *NetworkProbe) refreshWAN() {
	client := &http.Client{Timeout: 4 * time.Second}
	resp, err := client.Get("https://api.ipify.org")
	if err != nil {
		return
	}
	defer resp.Body.Close()
	b, err := io.ReadAll(io.LimitReader(resp.Body, 64))
	if err != nil {
		return
	}
	ip := strings.TrimSpace(string(b))
	if net.ParseIP(ip) != nil {
		np.mu.Lock()
		np.ipWAN = ip
		np.mu.Unlock()
	}
}

func (np *NetworkProbe) measureLatency() {
	dnsMs := tcpPing("1.1.1.1:53", 2*time.Second)

	np.mu.RLock()
	gw := np.gatewayIP
	np.mu.RUnlock()

	var gwMs float64
	if gw != "" {
		gwMs = tcpPingAny(gw, []string{"53", "80", "443"}, 1*time.Second)
	}

	np.mu.Lock()
	if gwMs > 0 {
		np.pingGwMs = round2(gwMs)
	}
	if dnsMs > 0 {
		np.dnsSamples = append(np.dnsSamples, dnsMs)
		if len(np.dnsSamples) > 10 {
			np.dnsSamples = np.dnsSamples[len(np.dnsSamples)-10:]
		}
		var sum float64
		for _, s := range np.dnsSamples {
			sum += s
		}
		np.pingDNSMs = round2(sum / float64(len(np.dnsSamples)))
		if len(np.dnsSamples) >= 2 {
			var diffSum float64
			for i := 1; i < len(np.dnsSamples); i++ {
				diffSum += math.Abs(np.dnsSamples[i] - np.dnsSamples[i-1])
			}
			np.pingJitterMs = round2(diffSum / float64(len(np.dnsSamples)-1))
		}
	}
	np.mu.Unlock()
}

func tcpPing(addr string, timeout time.Duration) float64 {
	start := time.Now()
	conn, err := net.DialTimeout("tcp", addr, timeout)
	elapsed := float64(time.Since(start).Microseconds()) / 1000.0
	if err != nil {
		return 0
	}
	_ = conn.Close()
	return elapsed
}

func tcpPingAny(host string, ports []string, timeout time.Duration) float64 {
	for _, p := range ports {
		start := time.Now()
		conn, err := net.DialTimeout("tcp", net.JoinHostPort(host, p), timeout)
		elapsed := float64(time.Since(start).Microseconds()) / 1000.0
		if err == nil {
			_ = conn.Close()
			return elapsed
		}
		if strings.Contains(err.Error(), "refused") {
			return elapsed
		}
	}
	return 0
}

func detectLANIP() string {
	conn, err := net.DialTimeout("udp", "1.1.1.1:80", 1*time.Second)
	if err == nil {
		defer conn.Close()
		if addr, ok := conn.LocalAddr().(*net.UDPAddr); ok {
			return addr.IP.String()
		}
	}
	ifaces, err := net.Interfaces()
	if err != nil {
		return "127.0.0.1"
	}
	for _, iface := range ifaces {
		if iface.Flags&net.FlagUp == 0 || iface.Flags&net.FlagLoopback != 0 {
			continue
		}
		addrs, _ := iface.Addrs()
		for _, a := range addrs {
			if ipnet, ok := a.(*net.IPNet); ok && ipnet.IP.To4() != nil {
				return ipnet.IP.String()
			}
		}
	}
	return "127.0.0.1"
}

func detectGatewayIP() string {
	procPath := "/proc/net/route"
	if hp := os.Getenv("HOST_PROC"); hp != "" {
		procPath = hp + "/net/route"
	}
	f, err := os.Open(procPath)
	if err != nil {
		return ""
	}
	defer f.Close()

	scanner := bufio.NewScanner(f)
	scanner.Scan()
	for scanner.Scan() {
		fields := strings.Fields(scanner.Text())
		if len(fields) >= 3 && fields[1] == "00000000" {
			b, err := hex.DecodeString(fields[2])
			if err == nil && len(b) == 4 {
				return fmt.Sprintf("%d.%d.%d.%d", b[3], b[2], b[1], b[0])
			}
		}
	}
	return ""
}
