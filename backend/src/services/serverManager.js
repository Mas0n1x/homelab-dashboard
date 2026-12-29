/*
 * Homelab Dashboard
 * Copyright (c) 2024-2026 DEV Mas0n1x.
 * Licensed under the MIT License.
 */
import { mitAltemPasswort } from './urlGeheimnis.js';
import Docker from 'dockerode';
import fs from 'fs';
import { getDb } from './database.js';
import { createGlancesClient } from './glances.js';
import { createProxmoxGuestClient } from './proxmoxGuest.js';
import { createSshDockerAgent } from './sshDockerAgent.js';
import { hostPruefung } from './sshHostKeys.js';
import { istKonfiguriert as proxmoxKonfiguriert, blockSpeicher, laufendeGaeste } from './proxmox.js';

class ServerManager {
  constructor() {
    this.connections = new Map();
  }

  init() {
    const db = getDb();
    const servers = db.prepare('SELECT * FROM servers').all();
    for (const server of servers) {
      this.connect(server);
    }
    console.log(`ServerManager initialized with ${servers.length} server(s)`);
  }

  connect(serverConfig) {
    // Beim Neuverbinden (Server bearbeitet, Neustart der Verbindung) zuerst die
    // alte SSH-Verbindung schließen — sonst bleibt pro Bearbeitung eine
    // dauerhafte Verbindung als Leiche zurück.
    this.connections.get(serverConfig.id)?.sshAgent?.close?.();

    let dockerInstance;
    let sshAgent;
    try {
      if (serverConfig.ssh_host) {
        // Sicherer Remote-Zugriff über SSH — kein offener Docker-Port nötig.
        // dockerode tunnelt `docker system dial-stdio` über die SSH-Verbindung.
        const keyPath = serverConfig.ssh_key_path || process.env.SSH_KEY_PATH;
        // readyTimeout: SSH-Handshake bricht nach 10 s ab, statt bei totem
        // Remote-Server unbegrenzt zu hängen und die Jobs zu blockieren.
        const sshOptions = { readyTimeout: 10000 };
        if (keyPath && fs.existsSync(keyPath)) {
          sshOptions.privateKey = fs.readFileSync(keyPath);
        }

        // NICHT `protocol: 'ssh'` benutzen: docker-modem baut dann für JEDE
        // Docker-Anfrage eine komplett neue SSH-Verbindung auf und schließt sie
        // sofort wieder (~3 Anmeldungen/s, siehe sshDockerAgent.js). Der eigene
        // Agent hält eine Verbindung offen und öffnet pro Aufruf nur einen
        // Exec-Kanal; bei `protocol: 'http'` reicht docker-modem ihn durch.
        // `host`/`port` unten landen nur im Host-Header, nie in einem Socket.
        sshAgent = createSshDockerAgent({
          host: serverConfig.ssh_host,
          port: serverConfig.ssh_port || 22,
          username: serverConfig.ssh_user || 'root',
          ...sshOptions,
          ...hostPruefung(serverConfig.ssh_host, serverConfig.ssh_port || 22),
        }, serverConfig.id);

        // Kein dockerode-`timeout` hier: der Transport ist ein ssh2-Stream
        // ohne socket.setTimeout -> würde bei jedem Docker-Call crashen. Das
        // App-seitige withTimeout() in index.js deckt hängende Aufrufe ab.
        dockerInstance = new Docker({
          protocol: 'http',
          host: serverConfig.ssh_host,
          port: serverConfig.ssh_port || 22,
          agent: sshAgent,
        });
      } else if (serverConfig.is_local || serverConfig.docker_socket) {
        dockerInstance = new Docker({
          socketPath: serverConfig.docker_socket || '/var/run/docker.sock'
        });
      } else if (serverConfig.docker_host) {
        const url = new URL(serverConfig.docker_host);
        dockerInstance = new Docker({
          host: url.hostname,
          port: url.port || 2376,
          protocol: url.protocol === 'https:' ? 'https' : 'http'
        });
      }
    } catch (err) {
      console.error(`[serverManager] Docker-Verbindung für ${serverConfig.id} fehlgeschlagen:`, err.message);
      dockerInstance = undefined;
    }

    // "proxmox://<vmid>" = VM ohne Glances (TrueNas): Messwerte aus Proxmox + Gast-Agent
    const gastVm = /^proxmox:\/\/(\d+)$/.exec(serverConfig.glances_url || '');
    const glancesClient = gastVm
      ? createProxmoxGuestClient(Number(gastVm[1]))
      : (serverConfig.glances_url ? createGlancesClient(serverConfig.glances_url) : null);

    // Der Proxmox-Host (Cerberus) meldet seine VM-Platten (LVM-Thin) nicht ueber
    // Glances — die Speicher aus der Proxmox-API in die Plattenliste mischen.
    if (glancesClient && proxmoxKonfiguriert() && serverConfig.id === (process.env.PROXMOX_SERVER_ID || 'cerberus')) {
      const original = glancesClient.getSystemStats.bind(glancesClient);
      glancesClient.getSystemStats = async () => {
        // Kopie: der Glances-Client teilt die Messung zwischen Aufrufern, ein Anhängen
        // am Original würde die Platten bei jedem Abruf verdoppeln.
        const stats = { ...(await original()) };
        try {
          stats.disk = [...(stats.disk || []), ...(await blockSpeicher())]
            .sort((a, b) => (b.total || 0) - (a.total || 0));
        } catch { /* Proxmox kurz weg: dann eben nur die Glances-Platten */ }
        try { stats.memory = await this.echterHostSpeicher(stats.memory, glancesClient); }
        catch { /* ohne Aufschlüsselung bleibt der Glances-Wert stehen */ }
        return stats;
      };
    }

    this.connections.set(serverConfig.id, {
      config: serverConfig,
      docker: dockerInstance,
      sshAgent,
      glances: glancesClient,
      // 'connected' = Docker-Zugriff, 'monitoring' = nur Glances, sonst 'disconnected'
      status: dockerInstance ? 'connected' : (glancesClient ? 'monitoring' : 'disconnected'),
      // Live-Erreichbarkeit: null = noch nicht geprüft, sonst Ergebnis der letzten
      // Messung (markSeen). Ohne das blieb der Status ewig auf dem Stand vom Start.
      reachable: null,
      lastSeen: null
    });
  }

  // RAM des Proxmox-Hosts ohne die Reservierung der VMs. Der Host sieht für jede VM den
  // vollen Prozessspeicher (auch deren Seitencache und alles, was sie je angefasst haben) —
  // das ist „vergebener", nicht „genutzter" RAM. Echt genutzt =
  //   Host belegt − Speicher der KVM-Prozesse + tatsächlich belegter Speicher in den Gästen.
  // Gäste mit eigenem Glances (Mason, LawNet) liefern ihren echten Wert (gesamt − verfügbar);
  // alle anderen (TrueNas) zählen mit dem Proxmox-Wert, der bei TrueNas auch den ZFS-Cache enthält.
  async echterHostSpeicher(memory, glancesClient) {
    if (!memory?.total) return memory;
    const kvmRss = await glancesClient.getKvmRss();
    const gaeste = await laufendeGaeste();
    if (!kvmRss || !gaeste.length) return memory;

    let gaesteBelegt = 0;
    for (const g of gaeste) {
      let echt = g.mem;
      const verbindung = this.connections.get(g.name.toLowerCase());
      if (verbindung?.glances) {
        try {
          const s = await verbindung.glances.getSystemStats();
          if (s?.memory?.used) echt = s.memory.used;
        } catch { /* Gast-Glances kurz weg: Proxmox-Wert */ }
      }
      gaesteBelegt += Math.min(echt, g.maxmem || echt);
    }

    const used = Math.max(0, memory.used - kvmRss + gaesteBelegt);
    return {
      ...memory,
      used,
      free: Math.max(0, memory.total - used),
      percent: (used / memory.total) * 100,
      // Zur Anzeige/Fehlersuche: was der Host roh gemeldet hat und wie viel davon VM-Reservierung ist
      hostRoh: memory.used,
      vmReserviert: kvmRss,
    };
  }

  // Ergebnis einer echten Messung eintragen (Glances-Abruf im Alerting-Job).
  markSeen(serverId, ok) {
    const c = this.connections.get(serverId);
    if (!c) return;
    c.reachable = !!ok;
    if (ok) c.lastSeen = new Date().toISOString();
  }

  // Alle dauerhaften SSH-Verbindungen schließen (Graceful Shutdown).
  closeAll() {
    for (const verbindung of this.connections.values()) {
      try { verbindung.sshAgent?.close?.(); } catch { /* beim Herunterfahren egal */ }
    }
  }

  getConnection(serverId = 'local') {
    return this.connections.get(serverId);
  }

  getDocker(serverId = 'local') {
    return this.connections.get(serverId)?.docker;
  }

  getGlances(serverId = 'local') {
    return this.connections.get(serverId)?.glances;
  }

  getAllServers() {
    const db = getDb();
    const servers = db.prepare('SELECT * FROM servers').all();
    return servers.map(s => ({
      ...s,
      status: this.connections.get(s.id)?.reachable === false
        ? 'disconnected'
        : (this.connections.get(s.id)?.status || 'disconnected'),
      lastSeen: this.connections.get(s.id)?.lastSeen || null
    }));
  }

  addServer(config) {
    const db = getDb();
    const id = config.id || `server-${Date.now()}`;
    db.prepare(
      'INSERT INTO servers (id, name, host, is_local, glances_url, docker_socket, docker_host, ssh_host, ssh_port, ssh_user, ssh_key_path) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    ).run(
      id, config.name, config.host, 0,
      config.glancesUrl || null, config.dockerSocket || null, config.dockerHost || null,
      config.sshHost || null, config.sshPort || null, config.sshUser || null, config.sshKeyPath || null
    );

    const server = db.prepare('SELECT * FROM servers WHERE id = ?').get(id);
    this.connect(server);
    return server;
  }

  // Ist mit dieser ID der Rechner gemeint, auf dem das Backend selbst läuft? Die ID
  // `local` allein sagt das nicht: nach einem Umzug kann der Eintrag per SSH auf einen
  // anderen Server zeigen — dann muss alles (Docker, Dateien) dorthin gehen.
  istDieserRechner(serverId) {
    return serverId === 'local' && !this.connections.get(serverId)?.config?.ssh_host;
  }

  removeServer(serverId) {
    if (serverId === 'local') {
      throw new Error('Cannot remove the local server');
    }
    const db = getDb();
    db.prepare('DELETE FROM servers WHERE id = ?').run(serverId);
    // Die dauerhafte SSH-Verbindung mitschließen, sonst bleibt sie nach dem
    // Entfernen des Servers offen.
    this.connections.get(serverId)?.sshAgent?.close?.();
    this.connections.delete(serverId);
  }

  updateServer(serverId, updates) {
    const db = getDb();
    const fields = [];
    const values = [];

    // camelCase (Frontend) und snake_case (DB) auf die DB-Spalte abbilden.
    const COL_MAP = {
      name: 'name', host: 'host',
      glancesUrl: 'glances_url', glances_url: 'glances_url',
      dockerSocket: 'docker_socket', docker_socket: 'docker_socket',
      dockerHost: 'docker_host', docker_host: 'docker_host',
      sshHost: 'ssh_host', ssh_host: 'ssh_host',
      sshPort: 'ssh_port', ssh_port: 'ssh_port',
      sshUser: 'ssh_user', ssh_user: 'ssh_user',
      sshKeyPath: 'ssh_key_path', ssh_key_path: 'ssh_key_path',
      provider: 'provider',
      location: 'location',
      monthlyCost: 'monthly_cost', monthly_cost: 'monthly_cost',
      currency: 'currency',
      expiresAt: 'expires_at', expires_at: 'expires_at',
      tunnelName: 'tunnel_name', tunnel_name: 'tunnel_name',
      notes: 'notes',
    };
    const seen = new Set();
    for (const [key, value] of Object.entries(updates)) {
      const col = COL_MAP[key];
      if (col && !seen.has(col)) {
        seen.add(col);
        fields.push(`${col} = ?`);
        values.push(col === 'glances_url'
          ? mitAltemPasswort(value, db.prepare('SELECT glances_url FROM servers WHERE id = ?').get(serverId)?.glances_url)
          : value);
      }
    }

    if (fields.length > 0) {
      fields.push("updated_at = datetime('now')");
      values.push(serverId);
      db.prepare(`UPDATE servers SET ${fields.join(', ')} WHERE id = ?`).run(...values);

      // Reconnect with new config
      const server = db.prepare('SELECT * FROM servers WHERE id = ?').get(serverId);
      if (server) this.connect(server);
    }

    return db.prepare('SELECT * FROM servers WHERE id = ?').get(serverId);
  }
}

const serverManager = new ServerManager();
export default serverManager;
