/*
 * Homelab Dashboard
 * Copyright (c) 2024-2026 DEV Mas0n1x.
 * Licensed under the MIT License.
 */
'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { motion } from 'framer-motion';
import { Lock, User, Activity, AlertCircle, Loader2, ScanFace, KeyRound } from 'lucide-react';
import { startAuthentication, WebAuthnAbortService } from '@simplewebauthn/browser';
import { useAuthStore } from '@/stores/authStore';
import { AUTH_HEADERS } from '@/lib/session';
import { Background } from '@/components/layout/Background';

export default function LoginPage() {
  const router = useRouter();
  const { setAuth } = useAuthStore();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  // Zweiter Schritt: gesetzt, sobald das Passwort stimmt und ein Passkey verlangt wird.
  const [zweiter, setZweiter] = useState<{ ticket: string; options: any } | null>(null);
  const [mitCode, setMitCode] = useState(false);
  const [code, setCode] = useState('');

  const sende = async (pfad: string, body: unknown) => {
    const res = await fetch(pfad, { method: 'POST', headers: AUTH_HEADERS, body: JSON.stringify(body) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      if (data.neu) { setZweiter(null); setPassword(''); }
      setError(data.error || 'Login fehlgeschlagen');
      return null;
    }
    return data;
  };

  const fertig = (data: Parameters<typeof setAuth>[0]) => {
    setAuth(data);
    router.replace('/');
  };

  const mitPasskey = async (schritt: { ticket: string; options: any }) => {
    let response;
    try {
      response = await startAuthentication({ optionsJSON: schritt.options });
    } catch (e) {
      // Beim Wechsel zum Notfallcode brechen wir selbst ab: kein Fehler.
      if ((e as Error).name !== 'AbortError') setError('Bestätigung abgebrochen');
      return;
    }
    const data = await sende('/api/auth/login/zweiter', { ticket: schritt.ticket, response });
    if (data) fertig(data);
  };

  const ausfuehren = async (tun: () => Promise<void>) => {
    setError('');
    setLoading(true);
    try {
      await tun();
    } catch {
      setError('Verbindung zum Server fehlgeschlagen');
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    ausfuehren(async () => {
      const data = await sende('/api/auth/login', { username, password });
      if (!data) return;
      if (!data.zweiterFaktor) return fertig(data);
      setZweiter(data);
      setMitCode(!data.options);
      if (data.options) await mitPasskey(data);
    });
  };

  const handleCode = (e: React.FormEvent) => {
    e.preventDefault();
    ausfuehren(async () => {
      const data = await sende('/api/auth/login/zweiter', { ticket: zweiter!.ticket, code });
      if (data) fertig(data);
    });
  };

  return (
    <>
      <Background />
      <div className="flex items-center justify-center min-h-screen px-4">
        <motion.div
          initial={{ opacity: 0, y: 30, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1] }}
          className="w-full max-w-sm"
        >
          <div className="glass-card p-8">
            <div className="relative z-10">
              {/* Logo */}
              <div className="flex justify-center mb-6">
                <div className="w-14 h-14 rounded-2xl bg-accent/20 flex items-center justify-center animate-pulse-glow">
                  <Activity className="w-7 h-7 text-accent-light" />
                </div>
              </div>
              <h1 className="text-xl font-semibold text-center mb-1 text-gradient">Homelab Dashboard</h1>
              <p className="text-sm text-white/55 text-center mb-8">{zweiter ? 'Zweiter Schritt' : 'Anmelden'}</p>

              {error && (
                <motion.div
                  initial={{ opacity: 0, y: -10 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="flex items-center gap-2 p-3 rounded-xl bg-red-500/10 border border-red-500/20 mb-4"
                >
                  <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />
                  <span className="text-sm text-red-400">{error}</span>
                </motion.div>
              )}

              {!zweiter ? (
              <form onSubmit={handleSubmit} className="space-y-4">
                <div>
                  <label className="text-xs text-white/55 block mb-1.5">Benutzername</label>
                  <div className="relative">
                    <User className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-white/50" />
                    <input
                      className="glass-input w-full pl-10"
                      value={username}
                      onChange={e => setUsername(e.target.value)}
                      placeholder="admin"
                      autoFocus
                      autoComplete="username"
                    />
                  </div>
                </div>
                <div>
                  <label className="text-xs text-white/55 block mb-1.5">Passwort</label>
                  <div className="relative">
                    <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-white/50" />
                    <input
                      type="password"
                      className="glass-input w-full pl-10"
                      value={password}
                      onChange={e => setPassword(e.target.value)}
                      placeholder="********"
                      autoComplete="current-password"
                    />
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={!username || !password || loading}
                  className="btn-primary w-full py-3 disabled:opacity-40 flex items-center justify-center gap-2 bg-gradient-to-r from-accent to-indigo-500 hover:from-accent-light hover:to-indigo-400 transition-all duration-300 hover:shadow-lg hover:shadow-accent/25"
                >
                  {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Lock className="w-4 h-4" />}
                  {loading ? 'Wird angemeldet...' : 'Anmelden'}
                </button>
              </form>
              ) : mitCode ? (
                <form onSubmit={handleCode} className="space-y-4">
                  <div>
                    <label className="text-xs text-white/55 block mb-1.5">Notfallcode</label>
                    <input className="glass-input w-full text-center font-mono tracking-widest" value={code} onChange={e => setCode(e.target.value)} placeholder="xxxxx-xxxxx" autoFocus autoComplete="one-time-code" autoCapitalize="none" spellCheck={false} />
                  </div>
                  <button type="submit" disabled={!code || loading} className="btn-primary w-full py-3 disabled:opacity-40 flex items-center justify-center gap-2">
                    {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <KeyRound className="w-4 h-4" />} Bestätigen
                  </button>
                  {zweiter.options && <button type="button" onClick={() => { setMitCode(false); setError(''); }} className="w-full text-xs text-white/55 hover:text-white">Zurück zum Passkey</button>}
                </form>
              ) : (
                <div className="space-y-4">
                  <button type="button" onClick={() => ausfuehren(() => mitPasskey(zweiter))} disabled={loading} className="btn-primary w-full py-3 disabled:opacity-40 flex items-center justify-center gap-2">
                    {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <ScanFace className="w-4 h-4" />} Mit Passkey bestätigen
                  </button>
                  <button type="button" onClick={() => { WebAuthnAbortService.cancelCeremony(); setMitCode(true); setError(''); }} className="w-full text-xs text-white/55 hover:text-white">Notfallcode verwenden</button>
                </div>
              )}
            </div>
          </div>
        </motion.div>
      </div>
    </>
  );
}
