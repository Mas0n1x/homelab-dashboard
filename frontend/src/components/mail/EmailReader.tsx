/*
 * Homelab Dashboard
 * Copyright (c) 2024-2026 DEV Mas0n1x.
 * Licensed under the MIT License.
 */
'use client';

import { useState } from 'react';
import { zahl } from '@/lib/formatters';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Reply, ReplyAll, Forward, Trash2, Paperclip, Download, ImageOff, Loader2, MailX, ChevronDown } from 'lucide-react';
import { clsx } from 'clsx';
import { jmapCall, downloadMailAttachment } from '@/lib/api';
import { useMailStore } from '@/stores/mailStore';
import { useSnackStore } from '@/stores/snackStore';
import type { MailEmail, MailFolder } from '@/lib/types';

interface EmailReaderProps {
  folders: MailFolder[];
}

export function EmailReader({ folders }: EmailReaderProps) {
  const {
    email: activeEmail, accounts, selectedEmailId, selectedEmailAccount, setSelectedEmailId,
    setComposeOpen, setComposeMode, setReplyToEmail,
  } = useMailStore();
  // Immer das Konto der geöffneten Mail verwenden, nie das gerade „aktive".
  const email = selectedEmailAccount || activeEmail;
  const accountId = accounts.find(a => a.email === email)?.accountId ?? null;
  const queryClient = useQueryClient();
  // Nachgeladene Inhalte verraten dem Absender, dass und wo die Mail geöffnet
  // wurde. Deshalb je Mail erst auf Klick.
  const [bilderFuer, setBilderFuer] = useState<string | null>(null);
  // Mobil sind An/CC/Datum eingeklappt — der Absender reicht fast immer.
  const [details, setDetails] = useState(false);
  const zeige = useSnackStore(st => st.zeige);

  const anhang = useMutation({
    mutationFn: (att: { blobId: string; name?: string | null }) =>
      downloadMailAttachment(email!, accountId!, att.blobId, att.name || 'download'),
  });

  const { data: emailData, isLoading } = useQuery({
    queryKey: ['mail-email', accountId, selectedEmailId],
    queryFn: async () => {
      if (!email || !accountId || !selectedEmailId) return null;
      const result = await jmapCall(email, [
        ['Email/get', {
          accountId,
          ids: [selectedEmailId],
          properties: [
            'id', 'blobId', 'threadId', 'mailboxIds', 'from', 'to', 'cc', 'bcc',
            'replyTo', 'subject', 'receivedAt', 'sentAt', 'preview', 'keywords',
            'hasAttachment', 'htmlBody', 'textBody', 'attachments', 'bodyValues',
          ],
          fetchHTMLBodyValues: true,
          fetchTextBodyValues: true,
        }, '0'],
      ]);
      const response = result.methodResponses?.[0]?.[1] as { list?: MailEmail[] } | undefined;
      const list = response?.list || [];
      return list[0] || null;
    },
    enabled: !!email && !!accountId && !!selectedEmailId,
  });

  // Delete (move to trash)
  const deleteMutation = useMutation({
    mutationFn: async () => {
      if (!email || !accountId || !emailData) return;
      const trashFolder = folders.find(f => f.role === 'trash');
      if (!trashFolder) return;
      const newMailboxIds: Record<string, boolean | null> = {};
      for (const mbId of Object.keys(emailData.mailboxIds)) {
        newMailboxIds[mbId] = null;
      }
      newMailboxIds[trashFolder.id] = true;
      await jmapCall(email, [
        ['Email/set', {
          accountId,
          update: { [emailData.id]: { mailboxIds: newMailboxIds } },
        }, '0'],
      ]);
    },
    onSuccess: () => {
      const mail = emailData;
      const papierkorb = folders.find(f => f.role === 'trash');
      setSelectedEmailId(null);
      const neuLaden = () => {
        queryClient.invalidateQueries({ queryKey: ['mail-emails'] });
        queryClient.invalidateQueries({ queryKey: ['mail-unified'] });
        queryClient.invalidateQueries({ queryKey: ['mail-folders'] });
        queryClient.invalidateQueries({ queryKey: ['mail-overview'] });
        queryClient.invalidateQueries({ queryKey: ['mail-unread'] });
      };
      neuLaden();
      if (!mail || !papierkorb || !email || !accountId) return;
      zeige('Mail in den Papierkorb verschoben', {
        aktion: {
          label: 'Rückgängig',
          onClick: async () => {
            const zurueck: Record<string, boolean | null> = Object.fromEntries(Object.keys(mail.mailboxIds).map(k => [k, true]));
            zurueck[papierkorb.id] = null;
            await jmapCall(email, [['Email/set', { accountId, update: { [mail.id]: { mailboxIds: zurueck } } }, '0']]);
            neuLaden();
          },
        },
      });
    },
  });

  const ungelesen = useMutation({
    mutationFn: async () => {
      if (!email || !accountId || !emailData) return;
      await jmapCall(email, [['Email/set', { accountId, update: { [emailData.id]: { 'keywords/$seen': null } } }, '0']]);
    },
    onSuccess: () => {
      setSelectedEmailId(null);
      queryClient.invalidateQueries({ queryKey: ['mail-emails'] });
      queryClient.invalidateQueries({ queryKey: ['mail-unified'] });
      queryClient.invalidateQueries({ queryKey: ['mail-overview'] });
      queryClient.invalidateQueries({ queryKey: ['mail-unread'] });
    },
  });

  const handleReply = (mode: 'reply' | 'replyAll' | 'forward') => {
    if (!emailData) return;
    setComposeMode(mode);
    setReplyToEmail(emailData);
    setComposeOpen(true);
  };

  if (isLoading) {
    return (
      <div className="glass-card p-8 text-center">
        <div className="animate-pulse text-white/50 text-sm">Lade E-Mail...</div>
      </div>
    );
  }

  if (!emailData) {
    return (
      <div className="glass-card p-8 text-center">
        <p className="text-white/50 text-sm">E-Mail nicht gefunden</p>
      </div>
    );
  }

  const formatAddress = (addr: { name: string | null; email: string }) =>
    addr.name ? `${addr.name} <${addr.email}>` : addr.email;

  const formatDate = (dateStr: string) =>
    new Date(dateStr).toLocaleString('de-DE', {
      day: '2-digit', month: '2-digit', year: 'numeric',
      hour: '2-digit', minute: '2-digit',
    });

  // Get HTML or text body
  const htmlPart = emailData.htmlBody?.[0];
  const textPart = emailData.textBody?.[0];
  // JMAP liefert bei reinen Textmails den text/plain-Teil auch in htmlBody –
  // nur echtes HTML im iframe rendern, sonst gehen die Zeilenumbrüche verloren.
  const htmlContent = htmlPart?.type === 'text/html'
    ? emailData.bodyValues?.[htmlPart.partId]?.value
    : undefined;
  const textContent = textPart && emailData.bodyValues?.[textPart.partId]?.value;

  // Sanitize HTML: remove scripts, event handlers
  const sanitizeHtml = (html: string) => {
    return html
      .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
      .replace(/\son\w+\s*=/gi, ' data-removed=')
      // Weiterleitungen und Vorab-Verbindungen umgehen die Richtlinie unten.
      .replace(/<meta\b[^>]*http-equiv\s*=\s*["']?\s*refresh[^>]*>/gi, '')
      .replace(/<link\b[^>]*>/gi, '');
  };

  const bilderErlaubt = bilderFuer === selectedEmailId;
  const hatExternes = !!htmlContent && /(?:\bsrc|\bsrcset|\bbackground|\bposter)\s*=\s*["']?\s*(?:https?:)?\/\/|url\(\s*["']?\s*(?:https?:)?\/\//i.test(htmlContent);
  // Die Richtlinie im Rahmen sperrt alles Fremde — Bilder, Schriften, Stylesheets.
  const richtlinie = `default-src 'none'; style-src 'unsafe-inline'; font-src data:; img-src data: blob: cid:${bilderErlaubt ? ' https: http:' : ''}`;

  return (
    <div className="space-y-3 pb-16 md:pb-0">
      {/* Zurück + Aktionen. Mobil: Zurück oben, Aktionen als feste Leiste über der Navigation. */}
      <div className="flex items-center gap-2 flex-wrap">
        <button
          onClick={() => setSelectedEmailId(null)}
          className="btn-glass py-2.5 md:py-1.5 px-4 md:px-3 text-sm md:text-xs flex items-center gap-1.5"
        >
          <ArrowLeft className="w-4 h-4 md:w-3.5 md:h-3.5" /> Zurück
        </button>
        <div className="flex-1" />
        <div className="hidden md:flex items-center gap-2">
          <button onClick={() => handleReply('reply')} className="btn-glass py-1.5 px-3 text-xs flex items-center gap-1.5">
            <Reply className="w-3.5 h-3.5" /> Antworten
          </button>
          <button onClick={() => handleReply('replyAll')} className="btn-glass py-1.5 px-3 text-xs flex items-center gap-1.5">
            <ReplyAll className="w-3.5 h-3.5" /> Allen
          </button>
          <button onClick={() => handleReply('forward')} className="btn-glass py-1.5 px-3 text-xs flex items-center gap-1.5">
            <Forward className="w-3.5 h-3.5" /> Weiterleiten
          </button>
          <button onClick={() => ungelesen.mutate()} disabled={ungelesen.isPending} className="btn-glass py-1.5 px-3 text-xs flex items-center gap-1.5">
            <MailX className="w-3.5 h-3.5" /> Ungelesen
          </button>
          <button
            onClick={() => deleteMutation.mutate()}
            disabled={deleteMutation.isPending}
            className="btn-glass py-1.5 px-3 text-xs flex items-center gap-1.5 hover:text-red-400"
          >
            <Trash2 className="w-3.5 h-3.5" /> Löschen
          </button>
        </div>
      </div>

      <div className="md:hidden fixed inset-x-0 z-30 bottom-[calc(4rem+env(safe-area-inset-bottom))] border-t border-white/[0.08]">
        <div className="absolute inset-0 sidebar-glass" />
        <div className="relative grid grid-cols-5">
          {([
            { label: 'Antworten', icon: Reply, onClick: () => handleReply('reply') },
            { label: 'Allen', icon: ReplyAll, onClick: () => handleReply('replyAll') },
            { label: 'Weiter', icon: Forward, onClick: () => handleReply('forward') },
            { label: 'Ungelesen', icon: MailX, onClick: () => ungelesen.mutate() },
            { label: 'Löschen', icon: Trash2, onClick: () => deleteMutation.mutate(), rot: true },
          ] as const).map(({ label, icon: Icon, onClick, ...rest }) => (
            <button
              key={label}
              onClick={onClick}
              className={clsx('flex flex-col items-center justify-center gap-0.5 min-h-[52px] py-1.5 active:bg-white/[0.06]', 'rot' in rest ? 'text-red-300' : 'text-white/75')}
            >
              <Icon className="w-5 h-5" />
              <span className="text-[10px] font-medium">{label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Header */}
      <div className="glass-card p-4">
        <h2 className="text-base md:text-lg font-semibold mb-3 break-words">{emailData.subject || '(Kein Betreff)'}</h2>
        <div className="space-y-1 text-sm">
          <div className="flex gap-2">
            <span className="text-white/55 w-12 shrink-0">Von:</span>
            <span className="text-white/80 min-w-0 break-words">{emailData.from?.map(formatAddress).join(', ') || 'Unbekannt'}</span>
          </div>
          <div className={clsx('space-y-1', !details && 'hidden md:block')}>
            <div className="flex gap-2">
              <span className="text-white/55 w-12 shrink-0">An:</span>
              <span className="text-white/70 min-w-0 break-words">{emailData.to?.map(formatAddress).join(', ')}</span>
            </div>
            {emailData.cc?.length > 0 && (
              <div className="flex gap-2">
                <span className="text-white/55 w-12 shrink-0">CC:</span>
                <span className="text-white/70 min-w-0 break-words">{emailData.cc.map(formatAddress).join(', ')}</span>
              </div>
            )}
          </div>
          <div className="flex gap-2 items-center">
            <span className="text-white/55 w-12 shrink-0">Datum:</span>
            <span className="text-white/70">{formatDate(emailData.receivedAt)}</span>
            <button
              onClick={() => setDetails(d => !d)}
              className="md:hidden ml-auto flex items-center gap-1 text-xs text-white/55 min-h-[36px] px-2 -my-1.5 rounded-lg active:bg-white/[0.06]"
              aria-expanded={details}
            >
              Details <ChevronDown className={clsx('w-3.5 h-3.5 transition-transform', details && 'rotate-180')} />
            </button>
          </div>
        </div>
      </div>

      {/* Body */}
      <div className="glass-card p-4 overflow-hidden">
        {htmlContent && hatExternes && !bilderErlaubt && (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-3 rounded-xl border border-white/[0.07] bg-white/[0.02] px-3 py-2">
            <span className="flex items-center gap-2 text-xs text-white/60">
              <ImageOff className="w-3.5 h-3.5 flex-shrink-0" /> Externe Bilder sind blockiert.
            </span>
            <button onClick={() => setBilderFuer(selectedEmailId)} className="btn-glass py-1.5 px-3 text-xs">Bilder laden</button>
          </div>
        )}
        {htmlContent ? (
          <iframe
            key={`${selectedEmailId}-${bilderErlaubt}`}
            srcDoc={`<!DOCTYPE html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${richtlinie}"><meta name="referrer" content="no-referrer"><style>*{color:#e0e0e0!important;background-color:transparent!important;border-color:#333!important;}body{font-family:system-ui,-apple-system,sans-serif;font-size:14px;line-height:1.6;margin:0;padding:0;background:#0d0d1a!important;}a,a *{color:#818cf8!important;}img{max-width:100%!important;height:auto!important;}body{overflow-wrap:anywhere;word-break:break-word;}pre,code{white-space:pre-wrap;}table{max-width:100%!important;}blockquote{border-left:3px solid #444!important;margin:8px 0;padding:0 12px;}blockquote,blockquote *{color:#999!important;}table{border-collapse:collapse;}td,th{padding:4px 8px;}</style></head><body>${sanitizeHtml(htmlContent)}</body></html>`}
            sandbox="allow-same-origin"
            className="w-full border-0 min-h-[200px] rounded-lg"
            style={{ colorScheme: 'dark', background: '#0d0d1a' }}
            onLoad={(e) => {
              // Höhe nachführen, auch wenn Bilder später laden oder sich die Breite ändert (Drehen).
              const iframe = e.target as HTMLIFrameElement;
              const body = iframe.contentDocument?.body;
              if (!body) return;
              const setzeHoehe = () => { iframe.style.height = body.scrollHeight + 20 + 'px'; };
              setzeHoehe();
              if (typeof ResizeObserver !== 'undefined') new ResizeObserver(setzeHoehe).observe(body);
            }}
          />
        ) : textContent ? (
          <pre className="whitespace-pre-wrap text-sm text-white/70 font-sans">{textContent}</pre>
        ) : (
          <p className="text-white/50 text-sm">Kein Inhalt</p>
        )}
      </div>

      {/* Attachments */}
      {emailData.attachments?.length > 0 && (
        <div className="glass-card p-4">
          <div className="flex items-center gap-2 mb-3">
            <Paperclip className="w-4 h-4 text-white/55" />
            <span className="text-sm text-white/70">{emailData.attachments.length} {emailData.attachments.length === 1 ? 'Anhang' : 'Anhänge'}</span>
          </div>
          <div className="space-y-1.5">
            {emailData.attachments.map((att) => (
              <button
                type="button"
                key={att.partId}
                onClick={() => anhang.mutate(att)}
                disabled={!email || !accountId || anhang.isPending}
                className="w-full text-left flex items-center gap-2 p-3 md:p-2 min-h-[44px] rounded-lg bg-white/[0.03] border border-white/[0.06] hover:bg-white/[0.06] transition-all text-sm disabled:opacity-60"
              >
                {anhang.isPending && anhang.variables?.blobId === att.blobId
                  ? <Loader2 className="w-4 h-4 text-white/55 shrink-0 animate-spin" />
                  : <Download className="w-4 h-4 text-white/55 shrink-0" />}
                <span className="flex-1 truncate text-white/70">{att.name || 'Unbenannt'}</span>
                <span className="text-[11px] text-white/50 shrink-0">
                  {att.size > 1048576
                    ? `${zahl(att.size / 1048576, 1)} MB`
                    : `${Math.round(att.size / 1024)} KB`}
                </span>
              </button>
            ))}
          </div>
          {anhang.isError && emailData.attachments.some((a) => a.blobId === anhang.variables?.blobId) && (
            <p className="mt-2 text-xs text-red-400">{(anhang.error as Error).message}</p>
          )}
        </div>
      )}
    </div>
  );
}
