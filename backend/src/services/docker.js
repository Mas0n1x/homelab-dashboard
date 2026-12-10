/*
 * Homelab Dashboard
 * Copyright (c) 2024-2026 DEV Mas0n1x.
 * Licensed under the MIT License.
 */
import Docker from 'dockerode';
import os from 'node:os';
import serverManager from './serverManager.js';
import { readRemoteFile, writeRemoteFile } from './sshFile.js';

// Default local Docker instance
const defaultDocker = new Docker({ socketPath: '/var/run/docker.sock' });

function getDockerInstance(dockerInstance) {
  return dockerInstance || defaultDocker;
}

// Gleichzeitige gleiche Abfragen teilen sich EINEN Aufruf. Jeder offene Browser-Tab, der
// Alarm-, Discovery- und Uptime-Job fragen dieselbe Liste im selben Moment ab; über SSH
// belegte jede einen der 8 Kanäle der gemeinsamen Verbindung, beim Start liefen sie voll.
// Bewusst nur laufende Aufrufe geteilt, kein Zwischenspeicher: nach Start/Stopp eines
// Containers kommt sofort der frische Stand.
const laufend = new WeakMap();
function geteilt(dockerInstance, schluessel, abruf) {
  const objekt = dockerInstance || defaultDocker;
  let karte = laufend.get(objekt);
  if (!karte) { karte = new Map(); laufend.set(objekt, karte); }
  if (karte.has(schluessel)) return karte.get(schluessel);
  const versprechen = Promise.resolve().then(abruf).finally(() => karte.delete(schluessel));
  karte.set(schluessel, versprechen);
  return versprechen;
}

export function getContainers(dockerInstance) {
  return geteilt(dockerInstance, 'containers', () => holeContainers(dockerInstance));
}

// Rohliste der Docker-API, geteilt zwischen Container-Ansicht, Discovery und Alarmjob
export function listContainersGeteilt(dockerInstance) {
  return geteilt(dockerInstance, 'roh', () => getDockerInstance(dockerInstance).listContainers({ all: true }));
}

async function holeContainers(dockerInstance) {
  try {
    const containers = await listContainersGeteilt(dockerInstance);

    return containers.map(container => ({
      id: container.Id,
      shortId: container.Id.substring(0, 12),
      name: container.Names[0]?.replace(/^\//, '') || 'unknown',
      image: container.Image,
      state: container.State,
      status: container.Status,
      created: container.Created,
      ports: container.Ports.map(p => ({
        private: p.PrivatePort,
        public: p.PublicPort,
        type: p.Type
      })),
      project: container.Labels?.['com.docker.compose.project'] || null,
      service: container.Labels?.['com.docker.compose.service'] || null,
      labels: container.Labels || {}
    }));
  } catch (error) {
    console.error('Error fetching containers:', error.message);
    throw error;
  }
}

// Wie `docker stats`: der freigebbare Datei-Cache zählt nicht als belegter RAM.
// cgroup v1 nennt ihn total_inactive_file, v2 inactive_file.
export function ramNutzung(memoryStats = {}) {
  const usage = memoryStats.usage || 0;
  const cache = memoryStats.stats?.total_inactive_file ?? memoryStats.stats?.inactive_file ?? 0;
  return cache < usage ? usage - cache : usage;
}

export async function getContainerStats(containerId, dockerInstance) {
  const docker = getDockerInstance(dockerInstance);
  try {
    const container = docker.getContainer(containerId);
    const stats = await container.stats({ stream: false });

    const cpuDelta = stats.cpu_stats.cpu_usage.total_usage - stats.precpu_stats.cpu_usage.total_usage;
    const systemDelta = stats.cpu_stats.system_cpu_usage - stats.precpu_stats.system_cpu_usage;
    const cpuPercent = systemDelta > 0 ? (cpuDelta / systemDelta) * stats.cpu_stats.online_cpus * 100 : 0;

    const memUsage = ramNutzung(stats.memory_stats);
    const memLimit = stats.memory_stats.limit || 1;
    const memPercent = (memUsage / memLimit) * 100;

    return {
      cpu: cpuPercent.toFixed(2),
      memory: {
        usage: memUsage,
        limit: memLimit,
        percent: memPercent.toFixed(2)
      },
      network: stats.networks || {}
    };
  } catch (error) {
    console.error('Error fetching container stats:', error.message);
    throw error;
  }
}

export async function startContainer(containerId, dockerInstance) {
  const docker = getDockerInstance(dockerInstance);
  try {
    const container = docker.getContainer(containerId);
    await container.start();
    return { success: true, message: 'Container started' };
  } catch (error) {
    console.error('Error starting container:', error.message);
    throw error;
  }
}

export async function stopContainer(containerId, dockerInstance) {
  const docker = getDockerInstance(dockerInstance);
  try {
    const container = docker.getContainer(containerId);
    await container.stop();
    return { success: true, message: 'Container stopped' };
  } catch (error) {
    console.error('Error stopping container:', error.message);
    throw error;
  }
}

export async function restartContainer(containerId, dockerInstance) {
  const docker = getDockerInstance(dockerInstance);
  try {
    const container = docker.getContainer(containerId);
    await container.restart();
    return { success: true, message: 'Container restarted' };
  } catch (error) {
    console.error('Error restarting container:', error.message);
    throw error;
  }
}

export async function updateRestartPolicy(containerId, policy, dockerInstance) {
  const docker = getDockerInstance(dockerInstance);
  try {
    const container = docker.getContainer(containerId);
    await container.update({ RestartPolicy: { Name: policy, MaximumRetryCount: policy === 'on-failure' ? 5 : 0 } });
    return { success: true, message: `Restart policy updated to ${policy}` };
  } catch (error) {
    console.error('Error updating restart policy:', error.message);
    throw error;
  }
}

/**
 * Entfernt die Docker-Stream-Header (1 Byte Kanal, 3 Byte Null, 4 Byte Länge)
 * aus einem vollständigen Log-Puffer. Ohne das stehen Steuerzeichen vor jeder Zeile.
 */
export function entmultiplexiere(puffer) {
  const buf = Buffer.isBuffer(puffer) ? puffer : Buffer.from(puffer);
  const teile = [];
  let pos = 0;
  while (pos + 8 <= buf.length) {
    const kanal = buf[pos];
    const laenge = buf.readUInt32BE(pos + 4);
    // Kein gültiger Header → Puffer war gar nicht gemultiplext (z. B. TTY).
    if (kanal > 2 || buf[pos + 1] || buf[pos + 2] || buf[pos + 3]) return buf.toString('utf8');
    teile.push(buf.subarray(pos + 8, pos + 8 + laenge));
    pos += 8 + laenge;
  }
  return Buffer.concat(teile).toString('utf8');
}

export async function getContainerLogs(containerId, tail = 100, dockerInstance) {
  const docker = getDockerInstance(dockerInstance);
  try {
    const container = docker.getContainer(containerId);
    const [logs, info] = await Promise.all([
      container.logs({ stdout: true, stderr: true, tail: tail, timestamps: true }),
      container.inspect(),
    ]);

    // Ohne TTY liefert Docker einen gemultiplexten Strom (8-Byte-Header je Block).
    return info?.Config?.Tty ? logs.toString('utf8') : entmultiplexiere(logs);
  } catch (error) {
    console.error('Error fetching container logs:', error.message);
    throw error;
  }
}

export function getDockerInfo(dockerInstance) {
  return geteilt(dockerInstance, 'info', () => holeDockerInfo(dockerInstance));
}

async function holeDockerInfo(dockerInstance) {
  const docker = getDockerInstance(dockerInstance);
  try {
    const info = await docker.info();
    return {
      containers: info.Containers,
      containersRunning: info.ContainersRunning,
      containersPaused: info.ContainersPaused,
      containersStopped: info.ContainersStopped,
      images: info.Images,
      dockerVersion: info.ServerVersion,
      os: info.OperatingSystem,
      architecture: info.Architecture,
      memTotal: info.MemTotal,
      cpus: info.NCPU
    };
  } catch (error) {
    console.error('Error fetching Docker info:', error.message);
    throw error;
  }
}

export async function getContainerDetails(containerId, dockerInstance) {
  const docker = getDockerInstance(dockerInstance);
  try {
    const container = docker.getContainer(containerId);
    const inspect = await container.inspect();

    return {
      id: inspect.Id,
      shortId: inspect.Id.substring(0, 12),
      name: inspect.Name.replace(/^\//, ''),
      image: inspect.Config.Image,
      state: inspect.State.Status,
      running: inspect.State.Running,
      paused: inspect.State.Paused,
      restarting: inspect.State.Restarting,
      pid: inspect.State.Pid,
      exitCode: inspect.State.ExitCode,
      startedAt: inspect.State.StartedAt,
      finishedAt: inspect.State.FinishedAt,
      restartCount: inspect.RestartCount,
      platform: inspect.Platform,
      created: inspect.Created,
      ports: Object.entries(inspect.NetworkSettings.Ports || {}).map(([containerPort, hostBindings]) => ({
        container: containerPort,
        host: hostBindings ? hostBindings.map(h => `${h.HostIp || '0.0.0.0'}:${h.HostPort}`).join(', ') : null
      })),
      mounts: inspect.Mounts.map(m => ({
        type: m.Type,
        source: m.Source,
        destination: m.Destination,
        mode: m.Mode,
        rw: m.RW
      })),
      env: inspect.Config.Env || [],
      networks: Object.keys(inspect.NetworkSettings.Networks || {}),
      labels: inspect.Config.Labels || {}
    };
  } catch (error) {
    console.error('Error fetching container details:', error.message);
    throw error;
  }
}

// ==================== IMAGES ====================

export async function getImages(dockerInstance) {
  const docker = getDockerInstance(dockerInstance);
  try {
    const images = await docker.listImages({ all: true });
    const containers = await docker.listContainers({ all: true });

    const usedImageIds = new Set(containers.map(c => c.ImageID));

    return images.map(image => ({
      id: image.Id,
      shortId: image.Id.replace('sha256:', '').substring(0, 12),
      repoTags: image.RepoTags || ['<none>:<none>'],
      repoDigests: image.RepoDigests || [],
      size: image.Size,
      created: image.Created,
      inUse: usedImageIds.has(image.Id),
      labels: image.Labels || {}
    }));
  } catch (error) {
    console.error('Error fetching images:', error.message);
    throw error;
  }
}

export async function deleteImage(imageId, force = false, dockerInstance) {
  const docker = getDockerInstance(dockerInstance);
  try {
    const image = docker.getImage(imageId);
    await image.remove({ force });
    return { success: true, message: 'Image deleted' };
  } catch (error) {
    console.error('Error deleting image:', error.message);
    throw error;
  }
}

export async function pruneImages(dockerInstance) {
  const docker = getDockerInstance(dockerInstance);
  try {
    const result = await docker.pruneImages({ filters: { dangling: { false: true } } });
    return {
      success: true,
      imagesDeleted: result.ImagesDeleted || [],
      spaceReclaimed: result.SpaceReclaimed || 0
    };
  } catch (error) {
    console.error('Error pruning images:', error.message);
    throw error;
  }
}

// ==================== VOLUMES ====================

export async function getVolumes(dockerInstance) {
  const docker = getDockerInstance(dockerInstance);
  try {
    const { Volumes } = await docker.listVolumes();
    const containers = await docker.listContainers({ all: true });

    const usedVolumes = new Set();
    containers.forEach(c => {
      (c.Mounts || []).forEach(m => {
        if (m.Type === 'volume' && m.Name) {
          usedVolumes.add(m.Name);
        }
      });
    });

    return Promise.all((Volumes || []).map(async (vol) => {
      let size = null;
      try {
        const volume = docker.getVolume(vol.Name);
        const inspect = await volume.inspect();
        size = inspect.UsageData?.Size || null;
      } catch (e) {
        // Size not available
      }

      return {
        name: vol.Name,
        driver: vol.Driver,
        mountpoint: vol.Mountpoint,
        created: vol.CreatedAt,
        scope: vol.Scope,
        labels: vol.Labels || {},
        inUse: usedVolumes.has(vol.Name),
        size
      };
    }));
  } catch (error) {
    console.error('Error fetching volumes:', error.message);
    throw error;
  }
}

export async function deleteVolume(volumeName, force = false, dockerInstance) {
  const docker = getDockerInstance(dockerInstance);
  try {
    const volume = docker.getVolume(volumeName);
    await volume.remove({ force });
    return { success: true, message: 'Volume deleted' };
  } catch (error) {
    console.error('Error deleting volume:', error.message);
    throw error;
  }
}

export async function pruneVolumes(dockerInstance) {
  const docker = getDockerInstance(dockerInstance);
  try {
    const result = await docker.pruneVolumes();
    return {
      success: true,
      volumesDeleted: result.VolumesDeleted || [],
      spaceReclaimed: result.SpaceReclaimed || 0
    };
  } catch (error) {
    console.error('Error pruning volumes:', error.message);
    throw error;
  }
}

// ==================== NETWORKS ====================

export async function getNetworks(dockerInstance) {
  const docker = getDockerInstance(dockerInstance);
  try {
    const networks = await docker.listNetworks();

    return Promise.all(networks.map(async (net) => {
      const network = docker.getNetwork(net.Id);
      const inspect = await network.inspect();

      return {
        id: net.Id,
        shortId: net.Id.substring(0, 12),
        name: net.Name,
        driver: net.Driver,
        scope: net.Scope,
        internal: inspect.Internal || false,
        ipam: inspect.IPAM?.Config || [],
        containers: Object.entries(inspect.Containers || {}).map(([id, info]) => ({
          id,
          name: info.Name,
          ipv4: info.IPv4Address,
          ipv6: info.IPv6Address
        })),
        created: inspect.Created,
        labels: net.Labels || {}
      };
    }));
  } catch (error) {
    console.error('Error fetching networks:', error.message);
    throw error;
  }
}

// ==================== SYSTEM ====================

export async function systemPrune(options = {}, dockerInstance) {
  const docker = getDockerInstance(dockerInstance);
  try {
    const results = {
      containers: null,
      images: null,
      volumes: null,
      networks: null
    };

    if (options.containers) {
      results.containers = await docker.pruneContainers();
    }
    if (options.images) {
      results.images = await docker.pruneImages({ filters: { dangling: { false: true } } });
    }
    if (options.volumes) {
      results.volumes = await docker.pruneVolumes();
    }
    if (options.networks) {
      results.networks = await docker.pruneNetworks();
    }

    return { success: true, results };
  } catch (error) {
    console.error('Error pruning system:', error.message);
    throw error;
  }
}

// ==================== COMPOSE ACTIONS ====================

export async function getComposeProjects(dockerInstance) {
  const docker = getDockerInstance(dockerInstance);
  try {
    const containers = await docker.listContainers({ all: true });
    const projects = new Map();

    containers.forEach(c => {
      const project = c.Labels?.['com.docker.compose.project'] || null;
      if (!project) return;
      if (!projects.has(project)) {
        projects.set(project, {
          name: project,
          workingDir: c.Labels?.['com.docker.compose.project.working_dir'] || null,
          configFiles: c.Labels?.['com.docker.compose.project.config_files'] || null,
          containers: [],
        });
      }
      projects.get(project).containers.push({
        id: c.Id,
        name: c.Names[0]?.replace(/^\//, '') || 'unknown',
        service: c.Labels?.['com.docker.compose.service'] || '',
        state: c.State,
        image: c.Image,
      });
    });

    return Array.from(projects.values());
  } catch (error) {
    console.error('Error fetching compose projects:', error.message);
    throw error;
  }
}

export async function composeAction(projectName, action, dockerInstance) {
  const docker = getDockerInstance(dockerInstance);
  try {
    const containers = await docker.listContainers({ all: true });
    const projectContainers = containers.filter(
      c => c.Labels?.['com.docker.compose.project'] === projectName
    );

    const results = [];
    for (const c of projectContainers) {
      const container = docker.getContainer(c.Id);
      try {
        if (action === 'stop') await container.stop();
        else if (action === 'start') await container.start();
        else if (action === 'restart') await container.restart();
        results.push({ id: c.Id, name: c.Names[0]?.replace(/^\//, ''), success: true });
      } catch (e) {
        results.push({ id: c.Id, name: c.Names[0]?.replace(/^\//, ''), success: false, error: e.message });
      }
    }

    return { project: projectName, action, results };
  } catch (error) {
    console.error('Error performing compose action:', error.message);
    throw error;
  }
}

// ==================== COMPOSE FILE EDITOR ====================

// Ermittelt Docker-Instanz, SSH-Config und den Host-Pfad der Compose-Datei
// eines Projekts anhand der Container-Labels. Zentral für lokales (/host-Mount)
// wie entferntes (SSH/SFTP) Lesen/Schreiben.
async function resolveComposeTarget(projectName, serverId) {
  const conn = serverManager.getConnection(serverId);
  const docker = conn?.docker || defaultDocker;

  const containers = await docker.listContainers({ all: true });
  const projectContainer = containers.find(
    c => c.Labels?.['com.docker.compose.project'] === projectName
  );
  if (!projectContainer) throw new Error('Project not found');

  const configFiles = projectContainer.Labels?.['com.docker.compose.project.config_files'];
  const workingDir = projectContainer.Labels?.['com.docker.compose.project.working_dir'];
  if (!configFiles) throw new Error('Compose file path not found in container labels');

  const hostPath = configFiles.split(',')[0];
  const sshConfig = conn?.config?.ssh_host ? conn.config : null;
  return { hostPath, workingDir, sshConfig };
}

export async function getComposeFile(projectName, serverId = 'local') {
  const { hostPath, workingDir, sshConfig } = await resolveComposeTarget(projectName, serverId);

  // Remote-Server: Datei direkt über SFTP vom Host lesen.
  if (sshConfig) {
    const content = await readRemoteFile(sshConfig, hostPath);
    return { content, path: hostPath, workingDir, remote: true };
  }

  // Lokaler Server: Host-Dateisystem ist unter /host gemountet.
  const mappedPath = `/host${hostPath}`;
  const { readFileSync } = await import('fs');
  try {
    const content = readFileSync(mappedPath, 'utf-8');
    return { content, path: hostPath, workingDir, remote: false };
  } catch (error) {
    throw new Error(`Cannot read compose file: ${error.message}`);
  }
}

export async function saveComposeFile(projectName, content, serverId = 'local') {
  const { hostPath, sshConfig } = await resolveComposeTarget(projectName, serverId);

  // Remote-Server: Datei über SFTP schreiben (.bak-Sicherung inklusive).
  if (sshConfig) {
    await writeRemoteFile(sshConfig, hostPath, content);
    return { path: hostPath, saved: true, remote: true };
  }

  // Lokaler Server: Host-Dateisystem ist unter /host gemountet.
  const mappedPath = `/host${hostPath}`;
  const { writeFileSync, copyFileSync, existsSync } = await import('fs');

  // Create backup before saving
  const backupPath = `${mappedPath}.bak`;
  if (existsSync(mappedPath)) {
    copyFileSync(mappedPath, backupPath);
  }

  writeFileSync(mappedPath, content, 'utf-8');
  return { path: hostPath, saved: true, remote: false };
}

// ==================== IMAGE UPDATE CHECK ====================

// Baut aus dem Inspect des alten Containers die Angaben für den neuen.
function neuanlageAngaben(inspect) {
  const kurzId = inspect.Id.substring(0, 12);
  const config = { ...inspect.Config };
  const hostConfig = { ...inspect.HostConfig };
  const modus = hostConfig.NetworkMode || 'default';
  const ohneEigenesNetz = modus === 'host' || modus === 'none' || modus.startsWith('container:');

  if (config.Hostname === kurzId || ohneEigenesNetz) delete config.Hostname;
  if (modus.startsWith('container:')) delete config.ExposedPorts;

  // Namenlose Volumes mitnehmen — sonst startet der neue Container mit leeren.
  const belegt = new Set([
    ...(hostConfig.Binds || []).map(b => b.split(':')[1]),
    ...(hostConfig.Mounts || []).map(m => m.Target),
  ]);
  const volumes = (inspect.Mounts || [])
    .filter(m => m.Type === 'volume' && m.Name && !belegt.has(m.Destination))
    .map(m => `${m.Name}:${m.Destination}${m.RW === false ? ':ro' : ''}`);
  if (volumes.length) hostConfig.Binds = [...(hostConfig.Binds || []), ...volumes];

  const netze = ohneEigenesNetz ? [] : Object.entries(inspect.NetworkSettings?.Networks || {})
    .map(([netz, e]) => [netz, {
      Aliases: (e.Aliases || []).filter(a => a !== kurzId),
      Links: e.Links,
      IPAMConfig: e.IPAMConfig,
    }])
    // Das Hauptnetz kommt zuerst; weitere werden nach dem Anlegen verbunden,
    // weil ältere Docker-APIs beim Anlegen nur eines annehmen.
    .sort(([a], [b]) => (b === modus) - (a === modus));

  return { config, hostConfig, netze };
}

const STARTPRUEFUNG_MS = 3000;
// Hat das Image einen HEALTHCHECK, muss der neue Container „healthy" werden.
const GESUNDHEIT_MAX_MS = 90000;

/** Wartet, bis ein frisch gestarteter Container stabil läuft; wirft sonst. */
async function pruefeNeuenContainer(neu, { startPruefungMs, gesundheitMaxMs }) {
  await new Promise(r => setTimeout(r, startPruefungMs));
  const ende = Date.now() + gesundheitMaxMs;
  for (;;) {
    const stand = (await neu.inspect()).State;
    if (!stand.Running || stand.Restarting) {
      throw new Error(`Der neue Container läuft nicht (Exit-Code ${stand.ExitCode})`);
    }
    const gesundheit = stand.Health?.Status;
    if (!gesundheit) return 'laeuft';
    if (gesundheit === 'healthy') return 'gesund';
    if (gesundheit === 'unhealthy') throw new Error('Der Health-Check des neuen Containers schlägt fehl');
    if (Date.now() >= ende) throw new Error(`Der neue Container wurde nicht innerhalb von ${Math.round(gesundheitMaxMs / 1000)} s gesund`);
    await new Promise(r => setTimeout(r, Math.min(2000, Math.max(50, gesundheitMaxMs / 10))));
  }
}

// Reihenfolge: erst Image holen, alten Container nur umbenennen und stoppen,
// neuen anlegen und starten. Gelöscht wird der alte erst, wenn der neue läuft —
// sonst kommt er zurück.
export async function pullAndRecreate(containerId, dockerInstance, { startPruefungMs = STARTPRUEFUNG_MS, gesundheitMaxMs = GESUNDHEIT_MAX_MS } = {}) {
  const docker = getDockerInstance(dockerInstance);
  try {
    const inspect = await docker.getContainer(containerId).inspect();
    const name = inspect.Name.replace(/^\//, '');
    const eigener = os.hostname();
    if (!dockerInstance && eigener.length >= 12 && inspect.Id.startsWith(eigener)) {
      throw Object.assign(new Error('Das Dashboard kann seinen eigenen Container nicht ersetzen — bitte per docker compose aktualisieren.'), { statusCode: 409 });
    }
    if (inspect.HostConfig?.AutoRemove) {
      throw Object.assign(new Error('Container mit --rm lassen sich nicht sicher ersetzen.'), { statusCode: 409 });
    }

    const pullStream = await docker.pull(inspect.Config.Image);
    await new Promise((resolve, reject) => {
      docker.modem.followProgress(pullStream, (err, output) => {
        if (err) reject(err);
        else resolve(output);
      });
    });

    const alt = docker.getContainer(inspect.Id);
    const lief = !!inspect.State?.Running;
    const { config, hostConfig, netze } = neuanlageAngaben(inspect);

    await alt.rename({ name: `${name}-alt-${Date.now()}` });
    let neu;
    let gesundheit = lief ? 'laeuft' : 'gestoppt';
    try {
      if (lief) await alt.stop();
      neu = await docker.createContainer({
        ...config,
        name,
        HostConfig: hostConfig,
        ...(netze.length ? { NetworkingConfig: { EndpointsConfig: Object.fromEntries(netze.slice(0, 1)) } } : {}),
      });
      for (const [netz, endpoint] of netze.slice(1)) {
        await docker.getNetwork(netz).connect({ Container: neu.id, EndpointConfig: endpoint });
      }
      if (lief) {
        await neu.start();
        // Ein Start ohne Fehler heißt noch nicht, dass der Prozess oben bleibt —
        // und mit HEALTHCHECK zählt erst „healthy".
        gesundheit = await pruefeNeuenContainer(neu, { startPruefungMs, gesundheitMaxMs });
      }
    } catch (error) {
      try { await (neu || docker.getContainer(name)).remove({ force: true }); } catch { /* nicht angelegt */ }
      try {
        await alt.rename({ name });
        if (lief) await alt.start();
        error.message = `Aktualisierung abgebrochen, alter Container wiederhergestellt: ${error.message}`;
      } catch (rueckfall) {
        error.message = `${error.message} — Wiederherstellen fehlgeschlagen: ${rueckfall.message}`;
      }
      throw error;
    }

    try { await alt.remove(); } catch (e) { console.warn(`Alter Container von ${name} blieb liegen: ${e.message}`); }
    return { success: true, newId: neu.id, name, image: inspect.Config.Image, gesundheit };
  } catch (error) {
    console.error('Error pulling and recreating:', error.message);
    throw error;
  }
}

// ==================== DISK USAGE ====================

export async function getDiskUsage(dockerInstance) {
  const docker = getDockerInstance(dockerInstance);
  try {
    const df = await docker.df();

    const containers = (df.Containers || []).map(c => ({
      id: c.Id?.substring(0, 12),
      name: c.Names?.[0]?.replace(/^\//, '') || 'unknown',
      size: c.SizeRw || 0,
      rootFs: c.SizeRootFs || 0,
      state: c.State,
    }));

    const images = (df.Images || []).map(i => ({
      id: i.Id?.replace('sha256:', '').substring(0, 12),
      repo: i.RepoTags?.[0] || '<none>',
      size: i.Size || 0,
      shared: i.SharedSize || 0,
      unique: (i.Size || 0) - (i.SharedSize || 0),
    }));

    const volumes = (df.Volumes || []).map(v => ({
      name: v.Name,
      size: v.UsageData?.Size || 0,
      refCount: v.UsageData?.RefCount || 0,
    }));

    const buildCache = (df.BuildCache || []).reduce((sum, b) => sum + (b.Size || 0), 0);

    return { containers, images, volumes, buildCache };
  } catch (error) {
    console.error('Error fetching disk usage:', error.message);
    throw error;
  }
}

// ==================== CONTAINER STATS BATCH ====================

export function getAllContainerStats(dockerInstance) {
  return geteilt(dockerInstance, 'stats-alle', () => holeAlleContainerStats(dockerInstance));
}

// Höchstens so viele stats-Aufrufe gleichzeitig: jeder braucht ~1 s (Docker misst über zwei
// Stichproben) und belegt über SSH einen der 8 Kanäle. Alle 11 auf einmal sperrten die
// Verbindung für Container-Liste und Info — bei halb abgebrochenen Aufrufen dauerhaft.
const STATS_PARALLEL = 4;

async function holeAlleContainerStats(dockerInstance) {
  const docker = getDockerInstance(dockerInstance);
  try {
    const containers = await docker.listContainers({ filters: { status: ['running'] } });
    const statsFuer = async (c) => {
      try {
        const container = docker.getContainer(c.Id);
        const stats = await container.stats({ stream: false });

        const cpuDelta = stats.cpu_stats.cpu_usage.total_usage - stats.precpu_stats.cpu_usage.total_usage;
        const systemDelta = stats.cpu_stats.system_cpu_usage - stats.precpu_stats.system_cpu_usage;
        const cpuPercent = systemDelta > 0 ? (cpuDelta / systemDelta) * stats.cpu_stats.online_cpus * 100 : 0;
        const memUsage = ramNutzung(stats.memory_stats);
        const memLimit = stats.memory_stats.limit || 1;

        return {
          id: c.Id.substring(0, 12),
          name: c.Names[0]?.replace(/^\//, ''),
          cpu: parseFloat(cpuPercent.toFixed(2)),
          memUsage,
          memLimit,
          memPercent: parseFloat(((memUsage / memLimit) * 100).toFixed(2)),
        };
      } catch {
        return null;
      }
    };

    const results = [];
    for (let i = 0; i < containers.length; i += STATS_PARALLEL) {
      results.push(...await Promise.all(containers.slice(i, i + STATS_PARALLEL).map(statsFuer)));
    }
    return results.filter(Boolean);
  } catch (error) {
    console.error('Error fetching all container stats:', error.message);
    return [];
  }
}

// ==================== PORTS OVERVIEW ====================

export async function getPortsOverview(dockerInstance) {
  const docker = getDockerInstance(dockerInstance);
  try {
    const containers = await docker.listContainers({ all: true });
    const ports = [];

    containers.forEach(container => {
      (container.Ports || []).forEach(port => {
        if (port.PublicPort) {
          ports.push({
            containerName: container.Names[0]?.replace(/^\//, '') || 'unknown',
            containerId: container.Id.substring(0, 12),
            containerState: container.State,
            publicPort: port.PublicPort,
            privatePort: port.PrivatePort,
            type: port.Type,
            ip: port.IP || '0.0.0.0'
          });
        }
      });
    });

    return ports.sort((a, b) => a.publicPort - b.publicPort);
  } catch (error) {
    console.error('Error fetching ports overview:', error.message);
    throw error;
  }
}
