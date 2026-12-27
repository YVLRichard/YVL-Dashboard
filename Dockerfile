# Stage 1: Build React + Vite + Tailwind frontend
FROM --platform=$BUILDPLATFORM node:22.12-alpine AS frontend-builder
WORKDIR /src/web

COPY web/package.json ./
RUN npm install --no-audit --no-fund

COPY web/ ./
RUN npm run build

# Stage 2: Build Go backend with embedded frontend (CGO-free SQLite)
FROM --platform=$BUILDPLATFORM golang:alpine AS backend-builder
ARG TARGETOS
ARG TARGETARCH
WORKDIR /src

RUN apk add --no-cache git ca-certificates

COPY go.mod ./
COPY embed.go ./
COPY cmd/ ./cmd/
COPY internal/ ./internal/
COPY --from=frontend-builder /src/web/dist ./web/dist

RUN GOTOOLCHAIN=auto go mod tidy && CGO_ENABLED=0 GOOS=${TARGETOS:-linux} GOARCH=${TARGETARCH} go build -ldflags="-s -w" -o /out/pulseglass ./cmd/server

# Stage 3: Minimal production image (non-root)
FROM alpine:3.20
RUN apk add --no-cache ca-certificates tzdata \
    && addgroup -g 10001 -S pulseglass \
    && adduser -u 10001 -G pulseglass -S pulseglass \
    && mkdir -p /data \
    && chown -R pulseglass:pulseglass /data

COPY --from=backend-builder /out/pulseglass /usr/local/bin/pulseglass

USER pulseglass

ENV DATA_DIR=/data \
    LISTEN_ADDR=:8080

EXPOSE 8080
VOLUME ["/data"]

ENTRYPOINT ["/usr/local/bin/pulseglass"]
