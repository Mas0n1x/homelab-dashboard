/*
 * Homelab Dashboard
 * Copyright (c) 2024-2026 DEV Mas0n1x.
 * Licensed under the MIT License.
 */
// Ein Projekt bündelt Compose-Projekte, Repos, Aufgaben, Zeiten und Geld.
import crypto from 'crypto';
import { getDb } from './database.js';
import serverManager from './serverManager.js';
import { istRepoName, repoStand } from './github.js';
import { sammlePosten } from './geld.js';
import { getContainerLogs } from './docker.js';
import { ortszeit } from './ortszeit.js';
import { withTimeout } from '../jobs/hilfen.js';

const QUELLEN = ['salenet', 'etsy', 'portfolio'];
const liste = (json) => { try { const v = JSON.parse(json || '[]'); return Array.isArray(v) ? v : []; } catch { return []; } };

const ausZeile = (z) => ({
  id: z.id, name: z.name, description: z.description || '', color: z.color,
  compose: liste(z.compose), repos: liste(z.repos), links: liste(z.links), sources: liste(z.sources), sortOrder: z.sort_order,
});

export const alleProjekte = () => getDb().prepare('SELECT * FROM projects ORDER BY sort_order, name COLLATE NOCASE').all().map(ausZeile);
export const einProjekt = (id) => { const z = getDb().prepare('SELECT * FROM projects WHERE id = ?').get(id); return z ? ausZeile(z) : null; };

const texte = (v, max) => [...new Set((Array.isArray(v) ? v : []).map((s) => String(s).trim()).filter(Boolean))].slice(0, max);

export function pruefeProjekt(body) {
  const name = String(body?.name || '').trim().slice(0, 60);
  if (!name) return { fehler: 'Name erforderlich' };
  const repos = texte(body.repos, 10).map((r) => r.replace(/^https?:\/\/github\.com\//i, '').replace(/(\.git)?\/?$/, ''));
  if (repos.some((r) => !istRepoName(r))) return { fehler: 'Repos als „besitzer/name“ angeben' };
  const links = (Array.isArray(body.links) ? body.links : [])
    .map((l) => ({ label: String(l?.label || '').trim().slice(0, 60), url: String(l?.url || '').trim() }))
    .filter((l) => l.url).slice(0, 20);
  // Nur http(s), sonst ließe sich ein javascript:-Link ablegen.
  if (links.some((l) => !/^https?:\/\//i.test(l.url))) return { fehler: 'Links müssen mit http:// oder https:// beginnen' };
  const farbe = /^#[0-9a-f]{6}$/i.test(body.color || '') ? body.color : '#6366f1';
  return {
    werte: [name, String(body.description || '').slice(0, 500), farbe, JSON.stringify(texte(body.compose, 40)),
      JSON.stringify(repos), JSON.stringify(links), JSON.stringify(texte(body.sources, 3).filter((s) => QUELLEN.includes(s)))],
  };
}

export function speichereProjekt(id, werte) {
  const db = getDb();
  if (id) {
    const alt = einProjekt(id);
    if (!alt) return null;
    db.transaction(() => {
      db.prepare('UPDATE projects SET name = ?, description = ?, color = ?, compose = ?, repos = ?, links = ?, sources = ? WHERE id = ?').run(...werte, id);
      // Aufgaben, Zeiten und Sätze hängen am Namen — beim Umbenennen mitziehen.
      if (alt.name !== werte[0]) {
        for (const tabelle of ['tasks', 'time_entries']) db.prepare(`UPDATE ${tabelle} SET project = ? WHERE project = ?`).run(werte[0], alt.name);
        db.prepare('UPDATE OR IGNORE billing_rates SET project = ? WHERE project = ?').run(werte[0], alt.name);
      }
    })();
    return id;
  }
  const neu = crypto.randomUUID();
  db.prepare('INSERT INTO projects (id, name, description, color, compose, repos, links, sources) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').run(neu, ...werte);
  return neu;
}

export function loescheProjekt(id) {
  const db = getDb();
  db.prepare('UPDATE money_entries SET project_id = NULL WHERE project_id = ?').run(id);
  db.prepare('DELETE FROM projects WHERE id = ?').run(id);
}

/** Zuletzt gesehene Dienste mit ihrem Zustand aus der letzten Prüfung. */
function alleDienste() {
  const seit = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
  return getDb().prepare(`
    SELECT r.service_id, r.server_id, r.name, r.url, r.project, r.container_name,
           l.online, u.reason AS ungeprueft, s.name AS server
    FROM service_registry r
    LEFT JOIN uptime_latest l ON l.server_id = r.server_id AND l.service_id = r.service_id
    LEFT JOIN uptime_unchecked u ON u.server_id = r.server_id AND u.service_id = r.service_id
    LEFT JOIN servers s ON s.id = r.server_id
    WHERE r.last_seen > ?
    ORDER BY r.name COLLATE NOCASE
  `).all(seit).map((d) => ({
    serviceId: d.service_id, serverId: d.server_id, server: d.server || d.server_id, name: d.name, url: d.url,
    compose: d.project || '', container: d.container_name,
    state: d.ungeprueft ? 'unbekannt' : d.online === 1 ? 'online' : d.online === 0 ? 'offline' : 'unbekannt',
  }));
}

const gehoertZu = (projekt, compose) => projekt.compose.some((c) => c.toLowerCase() === compose.toLowerCase());

/** Compose-Projekte für die Auswahl, mit dem Projekt, das sie schon belegt. */
export function composeAuswahl() {
  const projekte = alleProjekte();
  const zaehler = new Map();
  for (const d of alleDienste()) if (d.compose) zaehler.set(d.compose, (zaehler.get(d.compose) || 0) + 1);
  return [...zaehler].sort(([a], [b]) => a.localeCompare(b))
    .map(([name, services]) => ({ name, services, projectId: projekte.find((p) => gehoertZu(p, name))?.id || null }));
}

function aufgabenVon(name) {
  return getDb().prepare(`SELECT id, title, status, priority, due_date FROM tasks
    WHERE lower(project) = lower(?) AND status != 'done' ORDER BY due_date IS NULL, due_date, sort_order`).all(name);
}

function stundenImMonat(name) {
  const monat = ortszeit().datum.slice(0, 7);
  const z = getDb().prepare(`SELECT COALESCE(SUM(seconds), 0) AS s FROM time_entries
    WHERE lower(project) = lower(?) AND substr(started_at, 1, 7) = ?`).get(name, monat);
  return Math.round(z.s / 360) / 10;
}

const geldVon = (posten, id) => {
  const meine = posten.filter((p) => p.projectId === id);
  const summe = (type) => Math.round(meine.filter((p) => p.type === type).reduce((s, p) => s + p.amount, 0) * 100) / 100;
  return { einnahmen: summe('einnahme'), ausgaben: summe('ausgabe'), posten: meine.slice(0, 10) };
};

export async function uebersicht() {
  const dienste = alleDienste();
  const { posten } = await sammlePosten(Number(ortszeit().datum.slice(0, 4)));
  return alleProjekte().map((p) => {
    const meine = dienste.filter((d) => gehoertZu(p, d.compose));
    const { einnahmen, ausgaben } = geldVon(posten, p.id);
    return {
      ...p,
      services: { total: meine.length, online: meine.filter((d) => d.state === 'online').length, offline: meine.filter((d) => d.state === 'offline').length },
      openTasks: aufgabenVon(p.name).length,
      hoursMonth: stundenImMonat(p.name),
      einnahmen,
      ausgaben,
    };
  });
}

export async function details(id) {
  const projekt = einProjekt(id);
  if (!projekt) return null;
  const [{ posten }, repos] = await Promise.all([
    sammlePosten(Number(ortszeit().datum.slice(0, 4))),
    Promise.all(projekt.repos.map(repoStand)),
  ]);
  return {
    ...projekt,
    services: alleDienste().filter((d) => gehoertZu(projekt, d.compose)),
    tasks: aufgabenVon(projekt.name),
    hoursMonth: stundenImMonat(projekt.name),
    money: geldVon(posten, id),
    repoData: repos,
  };
}

// Zeilen, die nach einem Fehler aussehen. Zahlen werden vor dem Gruppieren geglättet.
const FEHLER = /\b(error|fatal|panic|exception|unhandled|critical|traceback)\b|\bERR\b/i;

export function gruppiereFehler(text, container, gruppen = new Map()) {
  for (const roh of String(text).split('\n')) {
    // Docker stellt jeder Zeile einen binären Kopf voran: ab dem Zeitstempel lesen.
    const ab = roh.search(/\d{4}-\d\d-\d\dT\d\d:/);
    const zeile = (ab > 0 ? roh.slice(ab) : roh).replace(/\x1b\[[0-9;]*m/g, '').replace(/[\x00-\x08]/g, '').trim();
    if (!zeile || !FEHLER.test(zeile)) continue;
    const muster = `${container}|${zeile.replace(/^\S*\d{4}-\d\d-\d\d[T ][\d:.,]+Z?\S*\s*/, '').replace(/\b[0-9a-f]{8,}\b/gi, '#').replace(/\d+/g, '#').slice(0, 160)}`;
    const g = gruppen.get(muster) || { container, count: 0, last: '' };
    g.count += 1;
    g.last = zeile.slice(0, 400);
    gruppen.set(muster, g);
  }
  return gruppen;
}

/** Auf Anforderung: die letzten 300 Logzeilen jedes Containers nach Fehlern durchsuchen. */
export async function fehler(id) {
  const projekt = einProjekt(id);
  if (!projekt) return null;
  const ziele = alleDienste().filter((d) => gehoertZu(projekt, d.compose) && d.container).slice(0, 20);
  const gruppen = new Map();
  const nichtLesbar = [];
  await Promise.all(ziele.map(async (d) => {
    try {
      const hier = serverManager.istDieserRechner(d.serverId);
      const docker = hier ? undefined : serverManager.getDocker(d.serverId);
      if (!hier && !docker) throw new Error('kein Docker-Zugriff');
      gruppiereFehler(await withTimeout(getContainerLogs(d.container, 300, docker), 10000, 'logs'), d.container, gruppen);
    } catch {
      nichtLesbar.push(d.container);
    }
  }));
  return { containers: ziele.length, nichtLesbar, errors: [...gruppen.values()].sort((a, b) => b.count - a.count).slice(0, 30) };
}
