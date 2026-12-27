package healthcheck

import (
	"context"
	"net"
	"sync"
	"time"
)

const (
	dnsCacheTTL     = 5 * time.Minute
	dnsMaxInFlight  = 6
	dnsLookupTimout = 3 * time.Second
)

type dnsEntry struct {
	ip        string
	expiresAt time.Time
}

// DNSCache is an IPv4-only DNS cache with TTL (5 min) and a semaphore
// to prevent saturating Docker's embedded DNS resolver (127.0.0.11).
type DNSCache struct {
	mu       sync.RWMutex
	entries  map[string]dnsEntry
	sem      chan struct{}
	resolver *net.Resolver
}

func NewDNSCache() *DNSCache {
	return &DNSCache{
		entries:  make(map[string]dnsEntry),
		sem:      make(chan struct{}, dnsMaxInFlight),
		resolver: &net.Resolver{PreferGo: true},
	}
}

func (c *DNSCache) LookupIPv4(ctx context.Context, host string) (string, error) {
	if ip := net.ParseIP(host); ip != nil {
		return host, nil
	}

	now := time.Now()
	c.mu.RLock()
	if ent, ok := c.entries[host]; ok && now.Before(ent.expiresAt) {
		c.mu.RUnlock()
		return ent.ip, nil
	}
	c.mu.RUnlock()

	select {
	case c.sem <- struct{}{}:
		defer func() { <-c.sem }()
	case <-ctx.Done():
		return "", ctx.Err()
	}

	// Double-check after acquiring semaphore
	now = time.Now()
	c.mu.RLock()
	if ent, ok := c.entries[host]; ok && now.Before(ent.expiresAt) {
		c.mu.RUnlock()
		return ent.ip, nil
	}
	c.mu.RUnlock()

	lookupCtx, cancel := context.WithTimeout(ctx, dnsLookupTimout)
	defer cancel()

	ips, err := c.resolver.LookupIP(lookupCtx, "ip4", host)
	if err != nil || len(ips) == 0 {
		// Fallback to generic lookup if ip4-only failed (e.g. IPv6-only host)
		ips, err = c.resolver.LookupIP(lookupCtx, "ip", host)
		if err != nil || len(ips) == 0 {
			return "", err
		}
	}

	resolved := ips[0].String()
	c.mu.Lock()
	c.entries[host] = dnsEntry{
		ip:        resolved,
		expiresAt: time.Now().Add(dnsCacheTTL),
	}
	c.mu.Unlock()
	return resolved, nil
}

// DialContext resolves host via the IPv4 DNS cache and dials the resulting IP.
func (c *DNSCache) DialContext(dialer *net.Dialer) func(ctx context.Context, network, addr string) (net.Conn, error) {
	return func(ctx context.Context, network, addr string) (net.Conn, error) {
		host, port, err := net.SplitHostPort(addr)
		if err != nil {
			return dialer.DialContext(ctx, network, addr)
		}
		ip, err := c.LookupIPv4(ctx, host)
		if err != nil {
			return nil, err
		}
		return dialer.DialContext(ctx, network, net.JoinHostPort(ip, port))
	}
}
