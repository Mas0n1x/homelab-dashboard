/*
 * Homelab Dashboard
 * Copyright (c) 2024-2026 DEV Mas0n1x.
 * Licensed under the MIT License.
 */
// Posteingang, Projekte, Geld und Morgenbericht.
import { authedFetch } from './api';

/** Wie fetchApi, reicht aber die Fehlermeldung des Servers durch. */
async function ruf<T>(pfad: string, method = 'GET', body?: unknown): Promise<T> {
  const res = await authedFetch(pfad, { method, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  const daten = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((daten as { error?: string }).error || `Fehler ${res.status}`);
  return daten as T;
}

export type EintragArt = 'anfrage' | 'kuendigung' | 'ticket' | 'termin' | 'bestellung' | 'mail' | 'github' | 'alarm';
export interface Eintrag {
  ref: string; art: EintragArt; quelle: string; titel: string; wer?: string; text?: string; zeit: string | null;
  href?: string; extern?: string; schwere?: string; projekt?: string; status: 'offen' | 'spaeter' | 'erledigt'; bis?: string;
}
export interface Posteingang { items: Eintrag[]; fehler: { quelle: string; error: string }[]; offen: number }

export const getPosteingang = (neu = false) => ruf<Posteingang>(`/posteingang${neu ? '?neu=1' : ''}`);
export const setEintrag = (ref: string, aktion: 'erledigt' | 'spaeter' | 'zurueck', bis?: string) =>
  ruf('/posteingang/zustand', 'POST', { ref, aktion, bis });
export const neueAufgabe = (data: { title: string; notes?: string; project?: string }) => ruf('/tasks', 'POST', data);

export interface Link_ { label: string; url: string }
export interface ProjektEingabe { name: string; description: string; color: string; compose: string[]; repos: string[]; links: Link_[]; sources: string[] }
export interface Projekt extends ProjektEingabe { id: string }
export interface ProjektKarte extends Projekt {
  services: { total: number; online: number; offline: number };
  openTasks: number; hoursMonth: number; einnahmen: number; ausgaben: number;
}
export interface Posten { type: 'einnahme' | 'ausgabe'; title: string; amount: number; date: string; source: string; category: string; projectId?: string | null }
export interface RepoStand {
  name: string; url: string; error?: string;
  commits?: { sha: string; message: string; at: string; url: string }[];
  ci?: { status: string; url: string; at: string } | null;
  issues?: { number: number; title: string; pr: boolean; url: string }[];
}
export interface ProjektDetails extends Projekt {
  services: { serviceId: string; serverId: string; server: string; name: string; url: string | null; container: string | null; state: 'online' | 'offline' | 'unbekannt' }[];
  tasks: { id: string; title: string; status: string; priority: string; due_date: string | null }[];
  hoursMonth: number;
  money: { einnahmen: number; ausgaben: number; posten: Posten[] };
  repoData: RepoStand[];
}
export interface FehlerBericht { containers: number; nichtLesbar: string[]; errors: { container: string; count: number; last: string }[] }

export const getProjekte = () => ruf<ProjektKarte[]>('/projekte');
export const getProjektNamen = () => ruf<{ id: string; name: string; color: string }[]>('/projekte/namen');
export const getProjekt = (id: string) => ruf<ProjektDetails>(`/projekte/${id}`);
export const getProjektFehler = (id: string) => ruf<FehlerBericht>(`/projekte/${id}/fehler`);
export const getComposeAuswahl = () => ruf<{ name: string; services: number; projectId: string | null }[]>('/projekte/compose');
export const saveProjekt = (data: ProjektEingabe, id?: string) => ruf<{ id: string }>(id ? `/projekte/${id}` : '/projekte', id ? 'PUT' : 'POST', data);
export const deleteProjekt = (id: string) => ruf(`/projekte/${id}`, 'DELETE');

export type Rhythmus = 'einmalig' | 'monatlich' | 'jaehrlich';
export interface BuchungEingabe {
  type: 'einnahme' | 'ausgabe'; title: string; amount: number; category: string; projectId: string | null;
  interval: Rhythmus; date: string; endDate: string | null; notes: string;
}
export interface Buchung extends BuchungEingabe { id: string }
export interface Geld {
  jahr: number; fixMonat: number; einnahmen: number; ausgaben: number; gewinn: number; vorjahrEinnahmen: number; ruecklage: number;
  einstellungen: { ruecklageProzent: number };
  grenzen: { vorjahr: number; laufend: number };
  monate: { monat: string; einnahmen: number; ausgaben: number }[];
  kategorien: { name: string; amount: number }[];
  posten: Posten[];
  offen: { id: string; number: string; customer: string; amount: number; dueAt: string | null; source: string; overdue: boolean }[];
  quellen: { id: string; name: string; status: 'ok' | 'aus' | 'fehler'; error?: string; count: number }[];
  buchungen: Buchung[];
}

export const getGeld = (jahr: number) => ruf<Geld>(`/geld?jahr=${jahr}`);
export const saveBuchung = (data: BuchungEingabe, id?: string) => ruf(id ? `/geld/buchungen/${id}` : '/geld/buchungen', id ? 'PUT' : 'POST', data);
export const deleteBuchung = (id: string) => ruf(`/geld/buchungen/${id}`, 'DELETE');
export const setBezahlt = (id: string) => ruf(`/geld/rechnungen/${id.replace('eigen:', '')}/bezahlt`, 'PUT', {});
export const setRuecklage = (ruecklageProzent: number) => ruf('/geld/einstellungen', 'PUT', { ruecklageProzent });

export interface Morgenbericht {
  enabled: boolean; at: string; channels: string[]; money: boolean; lastSent: string | null;
  available: { id: string | number; name: string; type: string }[];
}
export const getMorgenbericht = () => ruf<Morgenbericht>('/alerts/morning');
export const setMorgenbericht = (data: Pick<Morgenbericht, 'enabled' | 'at' | 'channels' | 'money'>) => ruf<Morgenbericht>('/alerts/morning', 'PUT', data);
export const getBerichtVorschau = () => ruf<{ title: string; message: string }>('/alerts/morning/preview');
export const sendeMorgenbericht = () => ruf<{ sent: number; total: number }>('/alerts/morning/send', 'POST');

export const euro = (n: number) => n.toLocaleString('de-DE', { style: 'currency', currency: 'EUR' });
