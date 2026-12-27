package api

import (
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"sync"
	"time"
)

const (
	weatherCacheMaxEntries = 100
	weatherMaxBodyBytes    = 512 << 10 // 512 KiB
)

type weatherCacheItem struct {
	data      map[string]any
	expiresAt time.Time
}

var (
	weatherMu    sync.RWMutex
	weatherCache = make(map[string]weatherCacheItem)
	weatherHTTP  = &http.Client{Timeout: 6 * time.Second}
)

// handleWeather proxies Open-Meteo (free, no API key required) so the Weather widget
// works cleanly under strict Content-Security-Policy without direct browser calls.
func (s *Server) handleWeather(w http.ResponseWriter, r *http.Request) {
	city := strings.TrimSpace(r.URL.Query().Get("city"))
	if len(city) > 80 {
		city = city[:80]
	}
	latStr := strings.TrimSpace(r.URL.Query().Get("lat"))
	lonStr := strings.TrimSpace(r.URL.Query().Get("lon"))
	unit := strings.ToUpper(strings.TrimSpace(r.URL.Query().Get("unit")))
	if unit != "F" {
		unit = "C"
	}

	if city == "" && (latStr == "" || lonStr == "") {
		city = "Paris"
	}

	cacheKey := strings.ToLower(fmt.Sprintf("%s|%s|%s|%s", city, latStr, lonStr, unit))
	now := time.Now()
	weatherMu.RLock()
	if ent, ok := weatherCache[cacheKey]; ok && now.Before(ent.expiresAt) {
		weatherMu.RUnlock()
		writeJSON(w, http.StatusOK, ent.data)
		return
	}
	weatherMu.RUnlock()

	var lat, lon float64
	resolvedCity := city
	if latStr != "" && lonStr != "" {
		var err1, err2 error
		lat, err1 = strconv.ParseFloat(latStr, 64)
		lon, err2 = strconv.ParseFloat(lonStr, 64)
		if err1 != nil || err2 != nil || lat < -90 || lat > 90 || lon < -180 || lon > 180 {
			writeError(w, http.StatusBadRequest, "invalid coordinates")
			return
		}
		if resolvedCity == "" {
			resolvedCity = fmt.Sprintf("%.2f, %.2f", lat, lon)
		}
	} else {
		geoURL := fmt.Sprintf("https://geocoding-api.open-meteo.com/v1/search?name=%s&count=1&language=fr&format=json", url.QueryEscape(city))
		req, err := http.NewRequestWithContext(r.Context(), http.MethodGet, geoURL, nil)
		if err != nil {
			writeError(w, http.StatusBadRequest, "invalid city")
			return
		}
		resp, err := weatherHTTP.Do(req)
		if err != nil {
			writeError(w, http.StatusBadGateway, "weather geocoding unavailable")
			return
		}
		defer resp.Body.Close()
		if resp.StatusCode >= 400 {
			writeError(w, http.StatusBadGateway, "weather geocoding error")
			return
		}
		var geo struct {
			Results []struct {
				Name      string  `json:"name"`
				Country   string  `json:"country"`
				Latitude  float64 `json:"latitude"`
				Longitude float64 `json:"longitude"`
			} `json:"results"`
		}
		if err := json.NewDecoder(io.LimitReader(resp.Body, weatherMaxBodyBytes)).Decode(&geo); err != nil || len(geo.Results) == 0 {
			writeError(w, http.StatusNotFound, "city not found")
			return
		}
		lat = geo.Results[0].Latitude
		lon = geo.Results[0].Longitude
		resolvedCity = geo.Results[0].Name
	}

	tempUnit := "celsius"
	if unit == "F" {
		tempUnit = "fahrenheit"
	}
	meteoURL := fmt.Sprintf(
		"https://api.open-meteo.com/v1/forecast?latitude=%.4f&longitude=%.4f&current=temperature_2m,relative_humidity_2m,apparent_temperature,weather_code,wind_speed_10m,is_day&daily=temperature_2m_max,temperature_2m_min,weather_code&forecast_days=4&temperature_unit=%s&timezone=auto",
		lat, lon, tempUnit,
	)
	req, err := http.NewRequestWithContext(r.Context(), http.MethodGet, meteoURL, nil)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "weather request error")
		return
	}
	resp, err := weatherHTTP.Do(req)
	if err != nil {
		writeError(w, http.StatusBadGateway, "weather forecast unavailable")
		return
	}
	defer resp.Body.Close()
	if resp.StatusCode >= 400 {
		writeError(w, http.StatusBadGateway, "weather forecast error")
		return
	}

	var raw struct {
		Current struct {
			Temperature float64 `json:"temperature_2m"`
			Humidity    int     `json:"relative_humidity_2m"`
			Apparent    float64 `json:"apparent_temperature"`
			WeatherCode int     `json:"weather_code"`
			WindSpeed   float64 `json:"wind_speed_10m"`
			IsDay       int     `json:"is_day"`
		} `json:"current"`
		Daily struct {
			Time        []string  `json:"time"`
			TempMax     []float64 `json:"temperature_2m_max"`
			TempMin     []float64 `json:"temperature_2m_min"`
			WeatherCode []int     `json:"weather_code"`
		} `json:"daily"`
	}
	if err := json.NewDecoder(io.LimitReader(resp.Body, weatherMaxBodyBytes)).Decode(&raw); err != nil {
		writeError(w, http.StatusBadGateway, "invalid weather response")
		return
	}

	daily := make([]map[string]any, 0, len(raw.Daily.Time))
	for i := range raw.Daily.Time {
		var tmax, tmin float64
		var code int
		if i < len(raw.Daily.TempMax) {
			tmax = raw.Daily.TempMax[i]
		}
		if i < len(raw.Daily.TempMin) {
			tmin = raw.Daily.TempMin[i]
		}
		if i < len(raw.Daily.WeatherCode) {
			code = raw.Daily.WeatherCode[i]
		}
		daily = append(daily, map[string]any{
			"date":         raw.Daily.Time[i],
			"temp_max":     tmax,
			"temp_min":     tmin,
			"weather_code": code,
		})
	}

	result := map[string]any{
		"city":         resolvedCity,
		"latitude":     lat,
		"longitude":    lon,
		"unit":         unit,
		"temperature":  raw.Current.Temperature,
		"apparent":     raw.Current.Apparent,
		"humidity":     raw.Current.Humidity,
		"wind_speed":   raw.Current.WindSpeed,
		"weather_code": raw.Current.WeatherCode,
		"is_day":       raw.Current.IsDay == 1,
		"daily":        daily,
		"fetched_at":   time.Now().Unix(),
	}

	weatherMu.Lock()
	if len(weatherCache) >= weatherCacheMaxEntries {
		for k, v := range weatherCache {
			if now.After(v.expiresAt) {
				delete(weatherCache, k)
			}
		}
		if len(weatherCache) >= weatherCacheMaxEntries {
			// Clear oldest arbitrary entry to stay strictly bounded
			for k := range weatherCache {
				delete(weatherCache, k)
				break
			}
		}
	}
	weatherCache[cacheKey] = weatherCacheItem{
		data:      result,
		expiresAt: time.Now().Add(10 * time.Minute),
	}
	weatherMu.Unlock()

	writeJSON(w, http.StatusOK, result)
}
