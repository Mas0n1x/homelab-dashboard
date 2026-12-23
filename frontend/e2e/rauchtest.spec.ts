/*
 * Homelab Dashboard
 * Copyright (c) 2024-2026 DEV Mas0n1x.
 * Licensed under the MIT License.
 */
import { test, expect } from '@playwright/test';
import { mockApi } from './api';

const SEITEN = [
  { pfad: '/', titel: /Gute(n)? (Morgen|Tag|Abend|Nacht)/ },
  { pfad: '/docker', titel: /Docker/i },
  { pfad: '/mail', titel: /Mail/ },
  { pfad: '/tasks', titel: /Aufgaben/ },
  { pfad: '/geld', titel: /Geld/ },
  { pfad: '/status', titel: /Status|Systeme|Dienste/i },
];

for (const seite of SEITEN) {
  test(`${seite.pfad} lädt ohne Skriptfehler und ohne waagerechtes Scrollen`, async ({ page }) => {
    const fehler: string[] = [];
    page.on('pageerror', (e) => fehler.push(e.message));
    await mockApi(page);
    await page.goto(seite.pfad);
    await expect(page.locator('main')).toContainText(seite.titel, { timeout: 15_000 });
    // Das Seitenlayout darf nie breiter als der Bildschirm sein (Handy!).
    const breiter = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
    expect(breiter, 'Seite scrollt waagerecht').toBe(false);
    expect(fehler).toEqual([]);
  });
}

test('Anmeldeseite zeigt die Fehlermeldung des Servers', async ({ page }) => {
  await page.route('**/api/auth/login', (r) => r.fulfill({ status: 401, contentType: 'application/json', body: JSON.stringify({ error: 'Ungültige Anmeldedaten' }) }));
  await page.goto('/login');
  await page.getByPlaceholder('admin').fill('max');
  await page.getByPlaceholder('********').fill('falsch');
  await page.locator('button[type="submit"]').click();
  await expect(page.getByText('Ungültige Anmeldedaten')).toBeVisible();
});

test('Ohne Sitzung leitet das Dashboard auf die Anmeldung um', async ({ page }) => {
  await page.route('**/api/auth/refresh', (r) => r.fulfill({ status: 401, contentType: 'application/json', body: '{}' }));
  await page.goto('/tasks');
  await expect(page).toHaveURL(/\/login$/);
});
