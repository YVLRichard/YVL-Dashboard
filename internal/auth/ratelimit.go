package auth

import (
	"sync"
	"time"
)

type bucket struct {
	attempts    int
	windowStart time.Time
	blockedTil  time.Time
}

type RateLimiter struct {
	mu          sync.Mutex
	buckets     map[string]*bucket
	maxAttempts int
	window      time.Duration
	blockFor    time.Duration
}

func NewRateLimiter(maxAttempts int, window, blockFor time.Duration) *RateLimiter {
	return &RateLimiter{
		buckets:     make(map[string]*bucket),
		maxAttempts: maxAttempts,
		window:      window,
		blockFor:    blockFor,
	}
}

func (r *RateLimiter) Allow(key string) bool {
	r.mu.Lock()
	defer r.mu.Unlock()

	now := time.Now()
	if len(r.buckets) > 1024 {
		for k, entry := range r.buckets {
			if now.After(entry.blockedTil) && now.Sub(entry.windowStart) > r.window {
				delete(r.buckets, k)
			}
		}
	}

	b, ok := r.buckets[key]
	if !ok {
		r.buckets[key] = &bucket{attempts: 1, windowStart: now}
		return true
	}

	if now.Before(b.blockedTil) {
		return false
	}

	if now.Sub(b.windowStart) > r.window {
		b.attempts = 1
		b.windowStart = now
		return true
	}

	b.attempts++
	if b.attempts > r.maxAttempts {
		b.blockedTil = now.Add(r.blockFor)
		return false
	}
	return true
}

func (r *RateLimiter) Reset(key string) {
	r.mu.Lock()
	defer r.mu.Unlock()
	delete(r.buckets, key)
}
