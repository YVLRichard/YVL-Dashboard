# Architecture & Schéma SQLite — PulseGlass Dashboard

Ce document décrit l'arborescence complète du projet **PulseGlass** (Dashboard de monitoring serveur moderne) et le schéma de la base de données SQLite (mode WAL).

## 1. Arborescence du projet

```text
dashboard/
├── cmd/
│   └── server/
│       └── main.go                  # Point d'entrée unique (--mode=hub | --mode=agent)
├── internal/
│   ├── agent/
│   │   └── client.go                # Client WebSocket agent distant (reconnexion auto, push métriques)
│   ├── alerts/
│   │   ├── engine.go                # Moteur d'évaluation des règles d'alerte (CPU/RAM/Disque/Offline)
│   │   ├── notifier.go              # Interface Notifier extensible
│   │   ├── gotify.go                # Connecteur Gotify (URL, App Token, test d'envoi)
│   │   └── webhook.go               # Connecteur Webhook générique (POST JSON signé/personnalisable)
│   ├── api/
│   │   ├── router.go                # Routeur HTTP, middlewares sécurité (CSP, X-Frame-Options, etc.), SPA embed
│   │   ├── auth_handlers.go         # Setup initial, login, logout, /me
│   │   ├── node_handlers.go         # Liste des nœuds, détails, historique (1h/24h/7j), enrôlement agents
│   │   ├── settings_handlers.go     # Apparence, layout (react-grid-layout), préférences, upload fond d'écran
│   │   ├── services_handlers.go     # CRUD services surveillés (HTTP/TCP)
│   │   ├── alerts_handlers.go       # CRUD règles d'alertes, canaux (Gotify/Webhook), test, historique
│   │   └── ws_handlers.go           # WebSocket clients UI (temps réel) + WebSocket agents distants
│   ├── auth/
│   │   ├── password.go              # Hachage & vérification Argon2id
│   │   ├── jwt.go                   # Génération & validation JWT (cookies HttpOnly / SameSite=Strict)
│   │   └── ratelimit.go             # Protection brute-force par IP (token bucket)
│   ├── collector/
│   │   ├── collector.go             # Interface Collector abstraite + types Snapshot complets
│   │   ├── local.go                 # Collecteur système local via gopsutil/v4 (CPU, RAM, Swap, Temp, Load, Top procs, Disks, Net)
│   │   ├── docker.go                # Collecteur Docker via SDK officiel (conteneurs, CPU/RAM, ports, uptime)
│   │   ├── network_probe.go         # Latence Ping (Gateway + 1.1.1.1, moyenne & gigue/jitter), WAN/LAN IP
│   │   └── services_probe.go        # Sondes HTTP/TCP pour les services surveillés
│   ├── config/
│   │   └── config.go                # Chargement .env / env vars + génération auto de JWT_SECRET
│   ├── hub/
│   │   └── hub.go                   # Gestionnaire temps réel (état des nœuds, diffusion WS, stockage périodique)
│   ├── models/
│   │   └── models.go                # Modèles métier partagés (User, Node, MetricPoint, AlertRule, Settings, etc.)
│   └── storage/
│       ├── db.go                    # Initialisation SQLite (WAL, foreign keys, migrations)
│       ├── users.go                 # Requêtes utilisateurs
│       ├── nodes.go                 # Requêtes nœuds & tokens d'enrôlement agents
│       ├── metrics.go               # Insertion & requêtes d'historique (1h/24h/7j) + purge rétention
│       ├── settings.go              # Persistance apparence, layout et préférences
│       ├── services.go              # Persistance services surveillés
│       └── alerts.go                # Persistance règles, canaux et journal d'alertes
├── web/
│   ├── dist/                        # Build Vite embarqué dans le binaire Go via //go:embed
│   ├── src/
│   │   ├── api/
│   │   │   └── client.ts            # Client REST + gestion WebSocket temps réel avec reconnexion
│   │   ├── components/
│   │   │   ├── Header.tsx           # Logo/Titre, badge LIVE pulsant, horloge, sélecteur de serveur
│   │   │   ├── Sidebar.tsx          # Navigation fluide (Globale / Détail / Docker / Alertes / Paramètres)
│   │   │   ├── GlassCard.tsx        # Composant carte Glassmorphism réutilisable (blur/opacité dynamiques)
│   │   │   ├── AuthScreen.tsx       # Écran de création admin (1er lancement) & Login sécurisé
│   │   │   └── charts/
│   │   │       └── AreaChart.tsx    # Graphique ECharts lisse avec dégradés néon (CPU/RAM/Réseau)
│   │   ├── context/
│   │   │   ├── AuthContext.tsx      # État utilisateur et sessions
│   │   │   ├── SettingsContext.tsx  # Thème, fond d'écran, flou, opacité, unités, layout
│   │   │   └── MetricsContext.tsx   # Flux WebSocket temps réel + sélection du nœud actif
│   │   ├── pages/
│   │   │   ├── OverviewPage.tsx     # Vue globale multi-serveurs + grille drag & drop (react-grid-layout)
│   │   │   ├── ServerDetailPage.tsx # Détail CPU par cœur, Top processus, Réseau/Ping, Disques, Services/UPS
│   │   │   ├── DockerPage.tsx       # Vue conteneurs Docker (actifs/total, stats CPU/RAM, ports, filtres)
│   │   │   ├── AlertsPage.tsx       # Règles d'alertes, canaux Gotify & Webhook, test & historique
│   │   │   └── SettingsPage.tsx     # Apparence, Mise en page, Préférences, Serveurs / Agents (enrôlement)
│   │   ├── types/
│   │   │   └── index.ts             # Types TypeScript miroirs du backend Go
│   │   ├── utils/
│   │   │   └── format.ts            # Formatage unités (°C/°F, bits/s vs B/s, uptime, tailles)
│   │   ├── App.tsx
│   │   ├── main.tsx
│   │   └── index.css                # Tailwind + styles Glassmorphism + polices Inter / JetBrains Mono
│   ├── index.html
│   ├── package.json
│   ├── postcss.config.js
│   ├── tailwind.config.js
│   ├── tsconfig.json
│   └── vite.config.ts
├── embed.go                         # Directive //go:embed web/dist
├── go.mod
├── Dockerfile                       # Multi-stage : Node (Vite) -> Go (CGO-free SQLite) -> Alpine minimal
├── docker-compose.yml               # Prêt à l'emploi (/proc, /sys, /var/run/docker.sock:ro, volume data)
├── .env.example                     # Exemple de configuration d'environnement
└── README.md                        # Guide d'installation, reverse proxy et déploiement d'agents distants
```
