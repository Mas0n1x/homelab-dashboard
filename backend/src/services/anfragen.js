/*
 * Homelab Dashboard
 * Copyright (c) 2024-2026 DEV Mas0n1x.
 * Licensed under the MIT License.
 */
// Anfragen aus SaleNet und Portfolio in einer Liste.
import * as salenet from './salenet.js';
import * as portfolio from './portfolio.js';

export async function sammleAnfragen() {
  const items = [];

  const recent = salenet.getRecent();
  if (recent?.orders) {
    for (const o of recent.orders) {
      items.push({
        ref: `salenet:order:${o.id}`,
        source: 'SaleNet', kind: 'order',
        title: o.package_name || 'Bestellung',
        sub: o.customer_name || o.customer_email || '',
        email: o.customer_email || null,
        amount: o.price != null ? `${String(o.price).replace(/\s*€/, '')} €${o.billing_cycle ? ' / ' + ({ monthly: 'Monat', yearly: 'Jahr' }[o.billing_cycle] || o.billing_cycle) : ''}` : null,
        status: o.status, time: o.created_at,
        isNew: o.status === 'pending',
      });
    }
  }
  if (recent?.contacts) {
    for (const c of recent.contacts) {
      items.push({
        ref: `salenet:contact:${c.id}`,
        source: 'SaleNet', kind: 'contact',
        title: c.subject || 'Kontaktanfrage',
        sub: c.name || c.email || '',
        email: c.email || null,
        message: c.message || null,
        status: c.status, time: c.created_at,
        isNew: c.status === 'new',
      });
    }
  }

  let portfolioReqs = [];
  try { portfolioReqs = await portfolio.getRequests(); } catch { /* Portfolio offline */ }
  if (Array.isArray(portfolioReqs)) {
    for (const p of portfolioReqs) {
      const id = p.id ?? p._id ?? `${p.email || ''}-${p.created_at || p.createdAt || ''}`;
      const status = p.status || 'new';
      items.push({
        ref: `portfolio:request:${id}`,
        source: 'Portfolio', kind: 'request',
        title: p.subject || p.projectType || p.title || p.name || 'Anfrage',
        sub: p.name || p.email || p.company || '',
        email: p.email || null,
        message: p.message || p.description || null,
        status, time: p.created_at || p.createdAt || p.date || '',
        isNew: ['new', 'pending', 'open', 'neu'].includes(String(status).toLowerCase()),
      });
    }
  }

  return items;
}
