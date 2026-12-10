# Homelab Dashboard

Ein umfassendes, modernes Dashboard für deinen Raspberry Pi 5 Homelab-Server mit System-Monitoring, Docker-Management, E-Mail-Client, Web-Terminal und Productivity-Tracker.

![Dashboard Preview](https://img.shields.io/badge/Status-Active-brightgreen) ![License](https://img.shields.io/badge/License-MIT-blue) ![Platform](https://img.shields.io/badge/Platform-Raspberry%20Pi-red)

## Features

### Flotte und Monitoring
- Mehrere Server (Raspberry Pi, VMs, VPS, Proxmox-Gäste, TrueNAS) in einer Übersicht: CPU, RAM, Platten, Netzwerk, Temperaturen über **Glances** (v4 und v5)
- Langzeitmetriken mit Stundenwerten, Platten-Prognose („voll in ~N Tagen") und RAM-Trend gegen schleichende Speicherlecks
- Statusseite mit Verfügbarkeit (24 h / 7 d / 30 d / 90 d), stabiler Dienst-Kennung über Redeploys, „Neu"-/„Entfernt"-Marken und Anzeige **geplanter Wartung**
- **Pi-hole-Kachel** (v6): Blockrate, meistgeblockte Domains, aktivste Clients, Blocken pausieren
- Speedtest, Traffic-Übersicht, Reverse-Tunnel-Status

### Docker
- Container je Server (lokal und über SSH) starten, stoppen, neustarten, Logs, Details, Statistik, Shell im Browser (xterm.js)
- Compose-Projekte steuern und im Browser bearbeiten (mit `.bak`-Sicherung), Templates, Volumes, Netzwerke, Port-Übersicht, Aufräumen mit Vorschau
- **Update-Assistent:** Image-Digest-Prüfung ohne Pull, dann Austausch mit Health-Check — schlägt der Start oder der Health-Check fehl, kommt der alte Container automatisch zurück; währenddessen gilt ein kurzes Wartungsfenster

### Alarme und Betrieb
- Schwellwert-, Dienst-, Container-, Reboot- und Prognose-Alarme per Discord, Telegram und Web-Push, mit Ruhezeiten, Sammelmeldungen und **Wartungsfenstern**
- „Aufmerksamkeit"-Band auf der Startseite: was gerade Zuwendung braucht
- Morgenbericht (Einnahmen, Offenes, Termine, fällige Aufgaben, Probleme) an die Alarm-Kanäle
- Backup-Zentrale: Datenbank-Backups mit Zeitplan, Aufbewahrung, Restore-Test und Off-Site-Kopie per SFTP; Proxmox- und TrueNAS-Sicherungen im Blick

### Zentrale (Projekte, Geld, Business)
- **Projekte** bündeln Container-Gruppen, Repos (GitHub-Stand, CI), Aufgaben, Zeiten, Geld und Log-Fehler
- **Geld:** Einnahmen und Ausgaben nach Zahlungsdatum, wiederkehrende Buchungen, eigene Rechnungen, Rücklage, Jahresvergleich
- Anfragen und Kundendaten aus SaleNet, Portfolio und Etsy; Ein-Klick-Admin-Zugänge (SSO) zu den Diensten

### Mail
- Eigener Mailserver (Stalwart, JMAP) mit mehreren Postfächern, gemeinsamem Eingang, Suche, Anhängen und Verwaltung (Konten, Domains, DKIM)
- Externe Bilder blockiert, bis man sie freigibt; Inbound-Webhook über einen Cloudflare Worker
- **Handy:** Wischen nach rechts = gelesen/ungelesen, nach links = löschen (mit „Rückgängig"), feste Aktionsleiste im Leser, Vollbild-Verfassen

### Aufgaben und Zeit
- Liste und Kanban, Unteraufgaben, Fälligkeit, Projekte, Schnellerfassung (`@Projekt`, `!hoch`, `heute`)
- Zeiterfassung mit Uhr pro Aufgabe, Stundensätzen und Rechnungsbau
- **Handy:** Wischen = erledigt/löschen, Aktionen als Bottom-Sheet, große Tippflächen

### Weiteres
- Dateien-Explorer mit Upload, Freigabelinks (Token, Passwort, Ablauf), Web-Terminal
- Minecraft-Server (Konsole, Plugins, BlueMap), Discord-Bots (SaleNet, Portfolio) in einer eigenen Laufzeit
- Kalender, Notizen, Lesezeichen, Command Palette, Wetter, Glass-Theme mit Akzentfarben, installierbar als PWA

### Sicherheit
- JWT mit rotierenden Sitzungs-Cookies, einsehbare Sitzungen, Audit-Log
- **Login-Sperre in SQLite** (je IP und je Konto, wachsende Wartezeit, übersteht Neustarts)
- Content-Security-Policy mit Nonce, HSTS (nur über HTTPS), Permissions-Policy, Host-Key-Pinning für SSH
- Zugangsdaten für Mail verschlüsselt (`MAIL_CRYPT_KEY`)


## Tech-Stack

| Komponente | Technologie |
|------------|-------------|
| Frontend | Next.js 16, React 19, TypeScript, Tailwind CSS |
| State Management | Zustand, TanStack React Query |
| Charts | Recharts |
| Animationen | Framer Motion |
| Terminal | xterm.js |
| Backend | Node.js 24, Express, WebSocket (ws) |
| Datenbank | SQLite (better-sqlite3) |
| Auth | JWT, bcryptjs |
| Container | Docker, Dockerode |
| Mail-Server | Stalwart (JMAP) |
| Reverse Proxy | Nginx (Alpine) |
| Icons | Lucide React |

## Voraussetzungen

- Raspberry Pi 5 (oder anderer Linux-Host)
- Docker & Docker Compose
- Glances (mit Web-API aktiviert)

## Installation

### 1. Repository klonen

```bash
git clone <repo-url> homelab-dashboard
cd homelab-dashboard
```

### 2. Umgebungsvariablen konfigurieren

```bash
cp .env.example .env
# .env bearbeiten und JWT_SECRET setzen
```

### 3. Glances starten

**Option A: Direkt auf dem Host**
```bash
glances -w
```

**Option B: Als Docker Container (empfohlen)**
```bash
docker run -d --name glances \
  --restart=unless-stopped \
  -p 61208:61208 \
  -e GLANCES_OPT="-w" \
  -v /var/run/docker.sock:/var/run/docker.sock:ro \
  --pid host \
  nicolargo/glances:latest-full
```

### 4. Dashboard starten

```bash
docker-compose up -d --build
```

### 5. Dashboard öffnen

```
http://<raspberry-pi-ip>
```

Das Dashboard ist jetzt unter Port 80 erreichbar.

## Projektstruktur

```
homelab-dashboard/
├── docker-compose.yml / docker-compose.ares.yml   # Compose (allgemein / Produktivserver „ares")
├── nginx/                      # Reverse Proxy (Sicherheits-Header, Rate-Limit)
├── backend/                    # Node.js 24 + Express
│   ├── src/
│   │   ├── index.js            # Server, Routen, WebSocket
│   │   ├── routes/             # API-Routen je Bereich
│   │   ├── services/           # Fachlogik (Docker, Glances, Alarme, Backup, Pi-hole, …)
│   │   ├── db/
│   │   │   ├── schema.js       # Ausgangsschema (idempotent)
│   │   │   ├── einmalig.js     # einmalige Bereinigungen
│   │   │   └── migrations/     # nummerierte Migrationen (neue Tabellen hier anlegen)
│   │   ├── jobs/               # Hintergrundjobs
│   │   ├── middleware/ , ws/
│   └── test/                   # node:test
├── frontend/                   # Next.js 16 (App Router)
│   ├── src/app/                # Seiten
│   ├── src/components/ , stores/ , hooks/ , lib/
│   └── e2e/                    # Playwright-Rauchtests (Desktop und Handy)
├── bot-runtime/                # Discord-Bots (SaleNet, Portfolio)
└── cloudflare-worker/          # Mail-Eingang über Cloudflare Email Routing
```


## Konfiguration

### Umgebungsvariablen

| Variable | Standard | Beschreibung |
|----------|----------|--------------|
| `JWT_SECRET` | — | Secret für Token-Signierung (erforderlich) |
| `GLANCES_URL` | `http://host.docker.internal:61208` | URL zur Glances API |
| `DB_PATH` | `/app/data/dashboard.db` | Pfad zur SQLite-Datenbank |
| `CONFIG_PATH` | `/app/data/config.json` | Pfad zur Konfigurationsdatei |
| `PORT` | `3001` | Backend API Port |
| `STALWART_URL` | — | URL zum Stalwart Mail-Server |
| `STALWART_ADMIN_USER` | — | Stalwart Admin-Benutzername |
| `STALWART_ADMIN_PASSWORD` | — | Stalwart Admin-Passwort |
| `MAIL_WEBHOOK_SECRET` | — | Secret für eingehende Mail-Webhooks |
| `CLOUDFLARE_TUNNEL_TOKEN` | — | Cloudflare Tunnel Token (optional) |
| `CLOUDFLARE_API_TOKEN` | — | Cloudflare API Token (optional) |

### Service-Links konfigurieren

Service-Links werden im Docker-Bereich unter dem Tab **Services** verwaltet:

1. Navigiere zu **Docker** → Tab **Services**
2. Klicke auf **Service hinzufügen**
3. Gib Name, URL, Beschreibung, Icon und Kategorie ein
4. Klicke auf **Hinzufügen**

Services aus Docker-Containern werden automatisch erkannt und können über Overrides angepasst werden.

## API

Alle Routen liegen unter `/api` und verlangen ein JWT (Ausnahmen: `/api/auth`, `/api/health`, `/api/share`, Mail-Inbound und der Etsy-Rückruf).
Eine Übersicht der Bereiche steht in `backend/src/index.js`; die wichtigsten Präfixe:

| Präfix | Zweck |
|--------|-------|
| `/api/system`, `/api/servers`, `/api/metrics` | Flotte, Glances, Langzeitwerte |
| `/api/docker` | Container, Compose, Images, Updates, Aufräumen |
| `/api/services`, `/api/uptime`, `/api/status` | Dienste, Verfügbarkeit, Statusseite |
| `/api/alerts`, `/api/maintenance` | Kanäle, Schwellen, Wartungsfenster, Morgenbericht |
| `/api/proxmox`, `/api/pihole` | Proxmox, Pi-hole |
| `/api/projekte`, `/api/geld`, `/api/time`, `/api/tasks` | Zentrale, Geld, Zeiterfassung, Aufgaben |
| `/api/mail`, `/api/files`, `/api/shares` | Mail (JMAP), Dateien, Freigaben |
| `/api/salenet`, `/api/portfolio`, `/api/etsy`, `/api/bots` | Business und Bots |
| `/api/backup`, `/api/audit`, `/api/sso`, `/api/zugaenge` | Sicherung, Protokoll, Zugänge |

WebSocket: `/ws` (Live-Daten der Flotte), `/api/minecraft/console`.


## Docker Services

| Service | Image | Ports | Beschreibung |
|---------|-------|-------|--------------|
| frontend | Next.js (custom) | 3000 (intern) | Dashboard UI |
| backend | Node.js (custom) | 3001 (intern) | API Server |
| nginx | nginx:alpine | 80 (extern) | Reverse Proxy mit Rate Limiting |
| stalwart | stalwartlabs/stalwart | 25, 587, 465, 143, 993 | Mail-Server |

## Entwicklung

### Backend lokal starten
```bash
cd backend
npm install
npm run dev
```

### Frontend lokal starten
```bash
cd frontend
npm install
npm run dev
```

Frontend läuft auf `http://localhost:3000`, Backend auf `http://localhost:3001`.

### Tests

```bash
cd backend && npm test                 # node:test (Datenbank, Alarme, Backup, Login-Sperre, …)
cd frontend && npm run build           # enthält die Typprüfung
cd frontend && npm run test:e2e        # Playwright gegen den gebauten Server (Backend ersetzt)
```

Lokal ohne heruntergeladenen Browser: `PLAYWRIGHT_CHROMIUM=/usr/bin/chromium npm run test:e2e`.
Die CI (`.github/workflows/ci.yml`) führt alles bei jedem Push aus.

### Neue Tabellen / Schemaänderungen

Neue Migration als `backend/src/db/migrations/NNN-name.js` (`version`, `name`, `up(db)`) anlegen und in `migrations/index.js` eintragen.
Jede läuft genau einmal in einer Transaktion. Bestehende Migrationen nie ändern.

### Pi-hole anbinden

In der `.env` `PIHOLE_PASSWORD` (Passwort der Pi-hole-Oberfläche) setzen, optional `PIHOLE_URL`. Ohne Passwort bleibt die Kachel unsichtbar.


## Updates

```bash
git pull
docker-compose up -d --build
```

## Troubleshooting

### Dashboard lädt keine Daten

1. Prüfe ob Glances läuft:
   ```bash
   curl http://localhost:61208/api/4/cpu
   ```

2. Prüfe die Docker-Logs:
   ```bash
   docker-compose logs backend
   ```

### Container können nicht gesteuert werden

Stelle sicher, dass der Docker-Socket gemountet ist:
```yaml
volumes:
  - /var/run/docker.sock:/var/run/docker.sock:ro
```

### WebSocket verbindet nicht

Prüfe die Nginx-Konfiguration für WebSocket-Upgrade-Header:
```bash
docker-compose logs nginx
```

### Mail funktioniert nicht

1. Prüfe ob Stalwart läuft:
   ```bash
   docker-compose logs stalwart
   ```

2. Prüfe die Stalwart-Zugangsdaten in der `.env`-Datei.

## Lizenz

MIT License - Frei nutzbar für private und kommerzielle Zwecke.

---

Built with Next.js + Node.js for Raspberry Pi Homelab
