module pulseglass

go 1.23.0

require (
	github.com/docker/docker v27.3.1+incompatible
	github.com/golang-jwt/jwt/v5 v5.2.1
	github.com/google/uuid v1.6.0
	github.com/gorilla/websocket v1.5.3
	github.com/shirou/gopsutil/v4 v4.24.10
	golang.org/x/crypto v0.29.0
	modernc.org/sqlite v1.34.1
)
replace github.com/docker/go-connections => github.com/docker/go-connections v0.5.0
