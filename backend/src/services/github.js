/*
 * Homelab Dashboard
 * Copyright (c) 2024-2026 DEV Mas0n1x.
 * Licensed under the MIT License.
 */
// Commits, CI-Stand und offene Issues je Repo. Ohne GITHUB_TOKEN nur öffentliche
// Repos und 60 Abfragen pro Stunde — deshalb 30 Minuten Zwischenspeicher.
const TTL = 30 * 60 * 1000;
const cache = new Map();

// Der Name landet in einer URL: nur "besitzer/repo", keine Pfadtricks.
export const istRepoName = (s) => /^[\w-]+\/[\w.-]+$/.test(String(s)) && !String(s).includes('..');

async function hole(pfad) {
  const antwort = await fetch(`https://api.github.com${pfad}`, {
    headers: {
      Accept: 'application/vnd.github+json',
      'User-Agent': 'homelab-dashboard',
      ...(process.env.GITHUB_TOKEN ? { Authorization: `Bearer ${process.env.GITHUB_TOKEN}` } : {}),
    },
    signal: AbortSignal.timeout(8000),
  });
  if (antwort.ok) return antwort.json();
  if (antwort.status === 404) throw new Error('Repo nicht gefunden oder privat (dafür GITHUB_TOKEN setzen)');
  if (antwort.status === 403 || antwort.status === 429) throw new Error('GitHub-Abfragelimit erreicht, später erneut');
  throw new Error(`GitHub antwortet mit ${antwort.status}`);
}

export async function repoStand(name) {
  if (!istRepoName(name)) return { name, error: 'Ungültiger Repo-Name' };
  const alt = cache.get(name);
  if (alt && Date.now() - alt.at < (alt.daten.error ? 5 * 60 * 1000 : TTL)) return alt.daten;

  let daten;
  try {
    const [commits, laeufe, issues] = await Promise.all([
      hole(`/repos/${name}/commits?per_page=8`),
      hole(`/repos/${name}/actions/runs?per_page=1`).catch(() => null),
      hole(`/repos/${name}/issues?state=open&per_page=20`).catch(() => []),
    ]);
    const lauf = laeufe?.workflow_runs?.[0];
    daten = {
      name,
      url: `https://github.com/${name}`,
      commits: commits.map((c) => ({ sha: c.sha.slice(0, 7), message: c.commit.message.split('\n')[0], at: c.commit.author?.date, url: c.html_url })),
      ci: lauf ? { status: lauf.status === 'completed' ? lauf.conclusion : 'running', url: lauf.html_url, at: lauf.updated_at } : null,
      issues: issues.map((i) => ({ number: i.number, title: i.title, pr: !!i.pull_request, user: i.user?.login, at: i.created_at, url: i.html_url })),
    };
  } catch (error) {
    daten = { name, url: `https://github.com/${name}`, error: error.message };
  }
  cache.set(name, { daten, at: Date.now() });
  return daten;
}
