/*
 * Homelab Dashboard
 * Copyright (c) 2024-2026 DEV Mas0n1x.
 * Licensed under the MIT License.
 */
import { promises as fs, existsSync, copyFileSync, createReadStream, createWriteStream } from 'fs';
import path from 'path';
import { pipeline } from 'stream/promises';
import { verlangeUngeschuetzt } from './geschuetzt.js';

// Host-Dateisystem ist nur unterhalb von /srv gemountet (docker-compose.yml:
// "/srv:/host/srv:rw") — alles außerhalb ist im Container gar nicht vorhanden.
const HOST_MOUNT_ROOT = '/host';
const ALLOWED_PREFIX = '/srv';

// Bildet einen vom Frontend kommenden Host-Pfad (z. B. "/srv/homelab-dashboard")
// sicher auf den gemounteten Container-Pfad ab. Wirft bei Verlassen von /srv
// (auch über "..") oder bei relativen Pfaden.
export function resolveLocalPath(hostPath) {
  const normalized = path.posix.normalize(`/${hostPath || '/'}`);
  if (normalized !== ALLOWED_PREFIX && !normalized.startsWith(`${ALLOWED_PREFIX}/`)) {
    const err = new Error(`Pfad außerhalb des freigegebenen Bereichs (${ALLOWED_PREFIX}): ${normalized}`);
    err.statusCode = 400;
    throw err;
  }
  verlangeUngeschuetzt(normalized);
  return { hostPath: normalized, containerPath: path.posix.join(HOST_MOUNT_ROOT, normalized) };
}

// Wie resolveLocalPath, prüft aber zusätzlich das Ziel hinter Verknüpfungen.
async function echterPfad(hostPath) {
  const { containerPath } = resolveLocalPath(hostPath);
  const echt = await fs.realpath(containerPath).catch(async () => {
    const eltern = await fs.realpath(path.posix.dirname(containerPath)).catch(() => path.posix.dirname(containerPath));
    return path.posix.join(eltern, path.posix.basename(containerPath));
  });
  verlangeUngeschuetzt(echt);
  return { containerPath, echt };
}

export async function listLocalDir(hostPath) {
  const { echt: containerPath } = await echterPfad(hostPath);
  const entries = await fs.readdir(containerPath, { withFileTypes: true });
  const result = await Promise.all(entries.map(async (e) => {
    let size = 0, mtime = null;
    try {
      const st = await fs.stat(path.posix.join(containerPath, e.name));
      size = st.size;
      mtime = st.mtimeMs;
    } catch { /* kaputte Symlinks o. ä. — ignorieren, Eintrag bleibt sichtbar */ }
    return {
      name: e.name,
      type: e.isDirectory() ? 'dir' : (e.isSymbolicLink() ? 'link' : 'file'),
      size,
      mtime,
    };
  }));
  return result.sort((a, b) => (a.type === b.type ? a.name.localeCompare(b.name) : a.type === 'dir' ? -1 : 1));
}

export async function readLocalFileBuffer(hostPath) {
  const { echt } = await echterPfad(hostPath);
  return fs.readFile(echt);
}

/** Zum Ausliefern großer Dateien, ohne sie in den Speicher zu laden. */
export async function openLocalFile(hostPath) {
  const { echt } = await echterPfad(hostPath);
  const st = await fs.stat(echt);
  if (!st.isFile()) throw new Error('Keine Datei');
  return { size: st.size, stream: createReadStream(echt) };
}

export async function writeLocalFileBuffer(hostPath, buffer) {
  const { echt } = await echterPfad(hostPath);
  if (existsSync(echt)) {
    copyFileSync(echt, `${echt}.bak`);
  }
  await fs.mkdir(path.posix.dirname(echt), { recursive: true });
  await fs.writeFile(echt, buffer);
  return true;
}

/** Schreibt erst daneben; ein abgebrochener Upload lässt die alte Datei stehen. */
export async function writeLocalStream(hostPath, quelle) {
  const { echt } = await echterPfad(hostPath);
  await fs.mkdir(path.posix.dirname(echt), { recursive: true });
  const tmp = `${echt}.upload`;
  let size = 0;
  try {
    await pipeline(quelle, async function* (teile) {
      for await (const t of teile) { size += t.length; yield t; }
    }, createWriteStream(tmp));
    const alt = await fs.stat(echt).catch(() => null);
    if (alt) {
      copyFileSync(echt, `${echt}.bak`);
      await fs.copyFile(tmp, echt); // Besitzer und Rechte der alten Datei bleiben
    } else {
      await fs.rename(tmp, echt);
    }
  } finally {
    await fs.rm(tmp, { force: true });
  }
  return size;
}

export async function mkdirLocal(hostPath) {
  const { echt } = await echterPfad(hostPath);
  await fs.mkdir(echt, { recursive: false });
  return true;
}

export async function removeLocal(hostPath, isDir) {
  // Gelöscht wird der Eintrag selbst (bei Verknüpfungen also nicht das Ziel).
  const { containerPath } = await echterPfad(hostPath);
  if (isDir) await fs.rmdir(containerPath);
  else await fs.unlink(containerPath);
  return true;
}
