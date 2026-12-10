/*
 * Homelab Dashboard
 * Copyright (c) 2024-2026 DEV Mas0n1x.
 * Licensed under the MIT License.
 */
import type { Page, Route } from '@playwright/test';

export const NUTZER = { id: 1, username: 'max' };

type Antwort = object | string | number | boolean | null | ((route: Route) => unknown);

/** Feste Antworten je Pfad; alles andere liefert eine leere Liste. */
const FIXTURES: Record<string, Antwort> = {
  '/api/auth/refresh': { accessToken: 'test-token', user: NUTZER },
  '/api/servers': [],
  '/api/tasks': { tasks: [], projects: [] },
  '/api/mail/overview': { accounts: [], totalUnread: 0 },
  '/api/status/attention': { items: [], counts: { critical: 0, warning: 0, info: 0 } },
  '/api/pihole': { enabled: false },
  '/api/geld': {
    jahr: 2026, fixMonat: 0, einnahmen: 0, ausgaben: 0, gewinn: 0, vorjahrEinnahmen: 0, ruecklage: 0,
    einstellungen: { ruecklageProzent: 30 }, grenzen: { vorjahr: 25000, laufend: 100000 },
    monate: [], kategorien: [], posten: [], offen: [], quellen: [], buchungen: [],
  },
  '/api/status/board': { groups: [], summary: { up: 0, down: 0, total: 0, servers: 0 }, generatedAt: new Date().toISOString() },
};

/** Ersetzt das Backend: Anmeldung gilt als erfolgt, Daten sind leer. */
export async function mockApi(page: Page, extra: Record<string, Antwort> = {}) {
  const fixtures = { ...FIXTURES, ...extra };
  await page.addInitScript((nutzer) => { localStorage.setItem('user', JSON.stringify(nutzer)); }, NUTZER);
  await page.route('**/api/**', async (route) => {
    const pfad = new URL(route.request().url()).pathname;
    const treffer = fixtures[pfad];
    const body = typeof treffer === 'function' ? (treffer as (r: Route) => unknown)(route) : treffer;
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(body === undefined ? [] : body),
    });
  });
}
