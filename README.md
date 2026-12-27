# PulseGlass — Dashboard de Monitoring Serveur Moderne

**PulseGlass** est une application web complète de monitoring serveur conçue en **Go** et **React (TypeScript + Tailwind CSS + Apache ECharts)**, packagée en un seul binaire embarqué sous **Docker**.

## Installation rapide (Docker Compose)

1. Copiez le fichier d'environnement :
   ```bash
   cp .env.example .env
   ```
2. Lancez la construction et le démarrage :
   ```bash
   docker compose up -d --build
   ```
3. Ouvrez `http://<IP_DU_SERVEUR>:8080` dans votre navigateur et créez votre compte administrateur.

## Déploiement derrière un Reverse Proxy (Traefik / Nginx Proxy Manager / Caddy)

1. Dans `.env`, activez :
   ```env
   COOKIE_SECURE=true
   TRUST_PROXY=true
   ```
2. Activez le support **WebSockets** dans votre reverse proxy (indispensable pour `/ws/metrics` et `/ws/agent`).

## Ajouter un serveur distant (Mode Agent)

1. Dans PulseGlass, ouvrez **Paramètres → Serveurs & Agents distants**.
2. Saisissez le nom du serveur (ex: `raspberry-pi-4`) et cliquez sur **Générer un token d'enrôlement**.
3. Déployez l'agent sur la machine distante :
   ```bash
   docker run -d \
     --name pulseglass-agent \
     --restart unless-stopped \
     --pid=host \
     -v /proc:/host/proc:ro \
     -v /sys:/host/sys:ro \
     -v /var/run/docker.sock:/var/run/docker.sock:ro \
     -e HOST_PROC=/host/proc \
     -e HOST_SYS=/host/sys \
     pulseglass:latest \
     --mode=agent \
     --hub=https://monitor.example.com \
     --token=<VOTRE_TOKEN> \
     --name=raspberry-pi-4
   ```
