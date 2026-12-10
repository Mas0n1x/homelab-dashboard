import { chromium, devices } from '@playwright/test';
const SCR = process.env.SCR;
const b = await chromium.launch({ executablePath: '/usr/bin/chromium' });
const ctx = await b.newContext({ ...devices['Pixel 7'], viewport: { width: 390, height: 844 } });
const page = await ctx.newPage();
const T = (i, t, st, p, extra = {}) => ({ id: 't' + i, title: t, notes: '', status: st, priority: p, project: 'LawNet', due_date: null, sort_order: i, completed_at: null, created_at: '2026-12-01', updated_at: '2026-12-01', subtasks: [], estimate_minutes: null, tracked_seconds: 0, timer_running: false, ...extra });
const mails = [1,2,3,4].map(i => ({ id: 'm'+i, threadId: 't'+i, subject: ['Rechnung Dezember','Ticket #4812: Login geht nicht','Ihre Bestellung wurde versendet','Wartungsarbeiten am Sonntag'][i-1], from: [{ name: ['Stripe','SaleNet Support','Etsy','Hetzner'][i-1], email: 'a@b.de' }], to: [], receivedAt: new Date(Date.now()-i*3600e3).toISOString(), preview: 'Hallo Max, hier die Zusammenfassung deiner letzten Aktivitäten im System, bitte prüfe die Angaben und melde dich bei Rückfragen.', keywords: i%2 ? {} : { $seen: true }, hasAttachment: i===1, mailboxIds: { in: true }, accountEmail: 'max@mas0n1x.online', accountId: 'a', accountDisplayName: 'Mas0n1x', mailboxId: 'in' }));
const fx = {
  '/api/auth/refresh': { accessToken: 't', user: { id: 1, username: 'max' } },
  '/api/tasks': { tasks: [T(1,'Posteingang entfernen und Morgenbericht prüfen','open','high',{ due_date: '2026-12-10', subtasks:[{id:'s',title:'a',done:true},{id:'s2',title:'b',done:false}] }), T(2,'Update-Assistent auf ares testen','doing','medium',{timer_running:false,tracked_seconds:1800,estimate_minutes:60}), T(3,'Rechnung an Kunden schicken','open','low'), T(4,'Backup-Restore testen','done','medium',{completed_at:'2026-12-09'})], projects: ['LawNet'] },
  '/api/mail/overview': { accounts: [{ id: 1, email: 'max@mas0n1x.online', accountId: 'a', displayName: 'Mas0n1x', sortOrder: 0, folders: [{ id: 'in', name: 'Inbox', role: 'inbox', unread: 2, total: 4 }, { id: 'tr', name: 'Trash', role: 'trash', unread: 0, total: 0 }], unread: 2, total: 4, error: null }], totalUnread: 2 },
  '/api/mail/unified': { emails: mails },
  '/api/status/attention': { items: [], counts: { critical: 0, warning: 2, info: 0 } },
};
await page.addInitScript(() => localStorage.setItem('user', JSON.stringify({ id: 1, username: 'max' })));
await page.route('**/api/**', r => { const p = new URL(r.request().url()).pathname; r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(fx[p] ?? []) }); });
for (const [pfad, name] of [['/tasks', 'tasks'], ['/mail', 'mail']]) {
  await page.goto('http://127.0.0.1:3100' + pfad); await page.waitForTimeout(1800);
  await page.screenshot({ path: `${SCR}/${name}.png` });
}
await b.close();
