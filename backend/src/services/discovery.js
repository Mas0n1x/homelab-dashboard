/*
 * Homelab Dashboard
 * Copyright (c) 2024-2026 DEV Mas0n1x.
 * Licensed under the MIT License.
 */
import serverManager from './serverManager.js';
import { listContainersGeteilt } from './docker.js';
import { getIngressHostMap, publicUrlFromPorts } from './tunnelIngress.js';

let previousDiscovered = new Map();

// Letzter erfolgreicher Discovery-Lauf je Server, gefüllt vom 30-s-Hintergrundjob.
// Die Statusseite liest NUR hier — sonst löste jeder Seitenaufruf pro Server
// einen frischen Docker-Aufruf über SSH aus, und genau das ließ sie ewig laden.
const discoverySnapshots = new Map();

export function setDiscoverySnapshot(serverId, services) {
  discoverySnapshots.set(serverId, { services, at: Date.now() });
}

export function getDiscoverySnapshot(serverId) {
  return discoverySnapshots.get(serverId) || null;
}

// Ports that indicate a database or non-web service
const DB_PORTS = new Set([5432, 3306, 27017, 6379, 11211, 9200, 5672, 4369, 15672, 2181, 9092]);
// Ports that are typically web-accessible
const WEB_PORTS = new Set([80, 443, 3000, 3001, 4000, 5000, 5173, 8000, 8080, 8081, 8090, 8096, 8123, 8384, 8443, 8888, 9000, 9090, 61208]);
// Nicht-HTTP-Ports (Mail, SSH, Sync-Protokolle): nie als Web-URL wählen —
// sonst probt der Uptime-Check den falschen Port und meldet den Dienst offline.
const NON_WEB_PORTS = new Set([22, 25, 110, 143, 465, 587, 993, 995, 21027, 22000, 24007]);

// Container names to always skip (our own dashboard containers)
const SKIP_CONTAINERS = new Set(['homelab-frontend', 'homelab-backend', 'homelab-nginx']);

// Docker-Netzwerke, in denen der Backend-Container selbst mithängt (siehe
// docker-compose.yml). Ein Container auf einem dieser Netze ist per
// Docker-DNS direkt unter Compose-Service-/Containername erreichbar -
// zuverlässiger als über die öffentliche Host-IP (Firewall/Hairpin-NAT) oder
// gar unmöglich, wenn der Port nur auf 127.0.0.1 des Hosts gebunden ist.
const SAME_NETWORK_NAMES = new Set(['homelab-dashboard_homelab-network', 'minecraft_default']);

// Compose-Projekte, die nicht aufs Dashboard gehören (z. B. abgeschaltete Dienste).
const SKIP_PROJECTS = new Set([]);

// Known name mappings for common images
const IMAGE_NAMES = {
  'nginx': 'Web Server',
  'postgres': 'PostgreSQL',
  'mysql': 'MySQL',
  'redis': 'Redis',
  'mongo': 'MongoDB',
};

// Stabile Dienst-Kennung. FRÜHER hing sie an der Container-ID — die ändert sich
// bei JEDEM Deploy (`compose up --build` legt einen neuen Container an), also
// galt der Dienst danach als brandneu und die komplette Uptime-Historie war weg.
// Jetzt zählt die Identität aus Sicht des Betriebs: Compose-Projekt + Dienstname,
// ersatzweise der Container-Name. Ein Redeploy behält damit seine Historie, ein
// wirklich entferntes Compose-Projekt verschwindet dagegen sauber.
export function stableServiceId(serverId, composeProject, composeService, containerName) {
  const slug = (v) => String(v || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

  const key = composeProject && composeService
    ? `${slug(composeProject)}/${slug(composeService)}`
    : slug(composeService || composeProject || containerName);

  return `svc:${serverId}:${key}`;
}

export async function discoverServices(serverId = 'local') {
  const docker = serverManager.getDocker(serverId);
  if (!docker) return [];

  // Host für die anklickbaren Service-URLs: echter Host des jeweiligen Servers
  // (lokal = Pi-LAN-IP, remote = dessen öffentliche IP) statt hardcoded.
  const host = serverManager.getConnection(serverId)?.config?.host || '192.168.2.103';

  // Öffentliche Hostnamen aus dem Cloudflare-Tunnel — nur für den Pi (der
  // einzige Server hinter diesem Tunnel). Bei Ausfall: leere Tabelle, dann
  // bleibt es bei den IP-URLs.
  const ingressMap = serverId === 'local' ? await getIngressHostMap() : null;

  try {
    const containers = await listContainersGeteilt(docker);

    const services = containers
      .filter(c => {
        const name = c.Names[0]?.replace(/^\//, '') || '';
        const project = c.Labels?.['com.docker.compose.project'] || '';

        // Skip our own dashboard containers
        if (SKIP_CONTAINERS.has(name)) return false;

        // Umgezogene Projekte ausblenden (Container ODER Compose-Projekt)
        if (SKIP_PROJECTS.has(project) || SKIP_PROJECTS.has(name)) return false;

        // Explicit opt-out
        if (c.Labels?.['dashboard.enable'] === 'false') return false;

        // Explicit opt-in always works
        if (c.Labels?.['dashboard.enable'] === 'true') return true;

        // Auto-detect: include if container has public port mappings
        const hasPublicPort = c.Ports?.some(p => p.PublicPort && !DB_PORTS.has(p.PrivatePort));
        return hasPublicPort;
      })
      .map(c => {
        const name = c.Names[0]?.replace(/^\//, '') || 'unknown';
        const composeService = c.Labels?.['com.docker.compose.service'] || '';
        const composeProject = c.Labels?.['com.docker.compose.project'] || '';

        // Teilt der Container ein Docker-Netz mit dem Backend selbst, per
        // Compose-Servicename direkt ansprechbar statt über Host-IP/Port.
        const sharesNetwork = serverManager.istDieserRechner(serverId) && Object.keys(c.NetworkSettings?.Networks || {})
          .some(n => SAME_NETWORK_NAMES.has(n));
        const sameNetworkUrl = sharesNetwork ? detectSameNetworkUrl(c.Ports, composeService || name) : null;

        return {
          id: stableServiceId(serverId, composeProject, composeService, name),
          // Alte, container-gebundene Kennung — nur noch für die einmalige
          // Migration der Uptime-Historie auf die stabile Kennung.
          legacyId: `docker-${c.Id.substring(0, 12)}`,
          source: 'docker',
          containerId: c.Id,
          containerName: name,
          serverId,
          name: c.Labels?.['dashboard.name'] || formatContainerName(composeService || name),
          icon: c.Labels?.['dashboard.icon'] || guessIcon(composeService || name, c.Image),
          // `url` bleibt das Prüfziel für den Uptime-Check (LAN-IP:Port, im
          // Container auf host.docker.internal umgebogen) — bei gemeinsamem
          // Docker-Netz aber bevorzugt der interne Name (zuverlässiger, klappt
          // auch bei Ports, die auf dem Host nur an 127.0.0.1 gebunden sind).
          url: c.Labels?.['dashboard.url'] || sameNetworkUrl || detectUrlFromPorts(c.Ports, host),
          // `publicUrl` ist die Adresse zum Anklicken: erst ein ausdrückliches
          // Label, sonst der öffentliche Cloudflare-Hostname zum passenden Port.
          publicUrl: c.Labels?.['dashboard.url'] || publicUrlFromPorts(c.Ports, ingressMap) || null,
          description: c.Labels?.['dashboard.description'] || formatDescription(composeProject, composeService, c.Image),
          category: c.Labels?.['dashboard.category'] || guessCategory(composeProject, composeService, name),
          order: parseInt(c.Labels?.['dashboard.order'] || '999'),
          state: c.State,
          status: c.Status,
          // Ports, die nur an einer bestimmten Adresse lauschen (z. B. der Docker-Brücke).
          bind: [...new Set((c.Ports || []).filter(p => p.PublicPort && /^\d+\.\d+\.\d+\.\d+$/.test(p.IP) && p.IP !== '0.0.0.0').map(p => p.IP))],
          image: c.Image,
          project: composeProject || name
        };
      });

    setDiscoverySnapshot(serverId, services);
    return services;
  } catch (error) {
    console.error(`Discovery error for server ${serverId}:`, error.message);
    // Snapshot NICHT leeren: ein einzelner SSH-Aussetzer darf nicht dazu führen,
    // dass die Statusseite alle Dienste eines Servers als verschwunden meldet.
    return [];
  }
}

function formatContainerName(name) {
  // Turn "mas0n1x-portfolio" into "Mas0n1x Portfolio" etc.
  return name
    .replace(/[-_]/g, ' ')
    .replace(/\b\w/g, l => l.toUpperCase());
}

function formatDescription(project, service, image) {
  if (project && service && project !== service) {
    return `${formatContainerName(project)} — ${formatContainerName(service)}`;
  }
  // Extract base image name
  const baseImage = image?.split(':')[0]?.split('/').pop() || '';
  return baseImage ? `Image: ${baseImage}` : '';
}

function guessIcon(name, image) {
  const lower = (name + ' ' + image).toLowerCase();

  if (lower.includes('wiki')) return 'book-open';
  if (lower.includes('portfolio')) return 'globe';
  if (lower.includes('dashboard') || lower.includes('lspd')) return 'shield';
  if (lower.includes('personal')) return 'users';
  if (lower.includes('map') || lower.includes('leaflet') || lower.includes('karte')) return 'map';
  if (lower.includes('bot') || lower.includes('discord')) return 'bot';
  if (lower.includes('monitor') || lower.includes('glances') || lower.includes('grafana')) return 'activity';
  if (lower.includes('handbuch') || lower.includes('docs') || lower.includes('book')) return 'file-text';
  if (lower.includes('cloudflare') || lower.includes('tunnel')) return 'cloud';
  if (lower.includes('nginx') || lower.includes('proxy') || lower.includes('traefik')) return 'server';
  if (lower.includes('postgres') || lower.includes('mysql') || lower.includes('mongo') || lower.includes('redis') || lower.includes('db')) return 'database';
  if (lower.includes('mail') || lower.includes('smtp')) return 'mail';
  if (lower.includes('git') || lower.includes('gitea') || lower.includes('gitlab')) return 'git-branch';
  if (lower.includes('download') || lower.includes('torrent')) return 'download';
  if (lower.includes('media') || lower.includes('plex') || lower.includes('jellyfin')) return 'play';
  if (lower.includes('home') || lower.includes('hass')) return 'home';
  if (lower.includes('sales') || lower.includes('shop') || lower.includes('store')) return 'shopping-cart';

  return 'box';
}

function guessCategory(project, service, name) {
  const lower = (project + ' ' + service + ' ' + name).toLowerCase();

  if (lower.includes('lspd') || lower.includes('corleone') || lower.includes('personal') || lower.includes('handbuch') || lower.includes('karte')) return 'LSPD';
  if (lower.includes('portfolio') || lower.includes('mas0n1x')) return 'Portfolio';
  if (lower.includes('monitor') || lower.includes('glances') || lower.includes('grafana')) return 'Monitoring';
  if (lower.includes('wiki') || lower.includes('docs') || lower.includes('handbuch')) return 'Dokumentation';
  if (lower.includes('db') || lower.includes('postgres') || lower.includes('mysql') || lower.includes('redis')) return 'Datenbank';

  return 'Dienste';
}

// Prüfziel über den Docker-internen Namen statt Host-IP - funktioniert auch
// für Ports, die auf dem Host nur an 127.0.0.1 gebunden sind (dann über die
// öffentliche IP oder host.docker.internal unerreichbar).
function detectSameNetworkUrl(ports, containerHost) {
  if (!ports || ports.length === 0 || !containerHost) return null;
  const privatePorts = ports.filter(p => p.PrivatePort && !DB_PORTS.has(p.PrivatePort));
  if (privatePorts.length === 0) return null;

  const port =
    privatePorts.find(p => WEB_PORTS.has(p.PrivatePort)) ||
    privatePorts.find(p => !NON_WEB_PORTS.has(p.PrivatePort)) ||
    privatePorts[0];

  if (!port) return null;
  const protocol = port.PrivatePort === 443 || port.PrivatePort === 8443 ? 'https' : 'http';
  return `${protocol}://${containerHost}:${port.PrivatePort}`;
}

function detectUrlFromPorts(ports, host = '192.168.2.103') {
  if (!ports || ports.length === 0) return null;

  const publicPorts = ports.filter(p => p.PublicPort && !DB_PORTS.has(p.PrivatePort));

  if (publicPorts.length === 0) return null;

  // Bekannte Web-Ports bevorzugen; sonst ein Nicht-Mail-/Sync-Port; als letztes
  // irgendein Port. Mail-Only-Dienste (Stalwart) behalten so ein Prüfziel — der
  // Uptime-Check fällt dann auf einen TCP-Verbindungstest zurück.
  const webPort =
    publicPorts.find(p => WEB_PORTS.has(p.PrivatePort)) ||
    publicPorts.find(p => !NON_WEB_PORTS.has(p.PrivatePort)) ||
    publicPorts[0];

  if (webPort) {
    const protocol = webPort.PrivatePort === 443 || webPort.PrivatePort === 8443 ? 'https' : 'http';
    return `${protocol}://${host}:${webPort.PublicPort}`;
  }

  return null;
}

export function hasDiscoveryChanged(serverId, newDiscovered) {
  const key = serverId;
  const prev = previousDiscovered.get(key);

  if (!prev) {
    previousDiscovered.set(key, newDiscovered);
    return true;
  }

  const prevIds = new Set(prev.map(s => s.id));
  const newIds = new Set(newDiscovered.map(s => s.id));

  const changed = prevIds.size !== newIds.size ||
    newDiscovered.some(s => !prevIds.has(s.id)) ||
    newDiscovered.some(s => {
      const prevService = prev.find(p => p.id === s.id);
      return prevService && (prevService.state !== s.state || prevService.url !== s.url);
    });

  if (changed) {
    previousDiscovered.set(key, newDiscovered);
  }

  return changed;
}
