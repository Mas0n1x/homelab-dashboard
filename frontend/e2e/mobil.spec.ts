/*
 * Homelab Dashboard
 * Copyright (c) 2024-2026 DEV Mas0n1x.
 * Licensed under the MIT License.
 */
import { test, expect } from '@playwright/test';
import { mockApi } from './api';

test.describe('Handy', () => {
  test.skip(({ viewport }) => (viewport?.width ?? 1280) >= 768, 'nur auf schmalen Bildschirmen');

  test('untere Navigation hat fünf gleich breite Felder', async ({ page }) => {
    await mockApi(page);
    await page.goto('/');
    const nav = page.locator('nav.md\\:hidden').first();
    await expect(nav).toBeVisible();
    const felder = nav.locator('a, button');
    await expect(felder).toHaveCount(5);
    const breiten = await felder.evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().width)));
    expect(Math.max(...breiten) - Math.min(...breiten)).toBeLessThanOrEqual(1);
  });

  test('Aufgabe anlegen: Anlegen öffnet das Fenster mit allen Feldern, Speichern sendet', async ({ page }) => {
    const gesendet: unknown[] = [];
    await mockApi(page, {
      '/api/tasks': (route) => {
        if (route.request().method() === 'POST') { gesendet.push(route.request().postDataJSON()); return { id: 't1', title: 'Milch kaufen', status: 'open', priority: 'medium', subtasks: [] }; }
        return { tasks: [], projects: [] };
      },
    });
    await page.goto('/tasks');
    await page.getByPlaceholder('Neue Aufgabe hinzufügen...').fill('Milch kaufen');
    await page.getByRole('button', { name: 'Aufgabe anlegen' }).tap();
    const fenster = page.locator('.modal-panel');
    await expect(fenster.getByPlaceholder('Was ist zu tun?')).toHaveValue('Milch kaufen');
    expect(gesendet).toHaveLength(0);
    await fenster.getByRole('button', { name: 'Aufgabe anlegen' }).tap();
    await expect.poll(() => gesendet.length).toBeGreaterThan(0);
    expect(JSON.stringify(gesendet[0])).toContain('Milch kaufen');
  });

  test('Tippflächen der Hauptaktionen sind mindestens 40 px groß', async ({ page }) => {
    await mockApi(page);
    await page.goto('/tasks');
    const knopf = page.getByRole('button', { name: 'Aufgabe anlegen' });
    await expect(knopf).toBeVisible();
    const box = await knopf.boundingBox();
    expect(box!.height).toBeGreaterThanOrEqual(40);
    expect(box!.width).toBeGreaterThanOrEqual(40);
  });
});
