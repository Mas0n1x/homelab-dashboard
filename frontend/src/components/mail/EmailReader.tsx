/*
 * Homelab Dashboard
 * Copyright (c) 2024-2026 DEV Mas0n1x.
 * Licensed under the MIT License.
 */
'use client';

import { useState } from 'react';
import { zahl } from '@/lib/formatters';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Reply, ReplyAll, Forward, Trash2, Paperclip, Download, ImageOff, Loader2 } from 'lucide-react';
import { jmapCall, downloadMailAttachment } from '@/lib/api';
import { useMailStore } from '@/stores/mailStore';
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
      setSelectedEmailId(null);
      queryClient.invalidateQueries({ queryKey: ['mail-emails'] });
      queryClient.invalidateQueries({ queryKey: ['mail-folders'] });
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
    <div className="space-y-3">
      {/* Back button + Actions */}
      <div className="flex items-center gap-2 flex-wrap">
        <button
          onClick={() => setSelectedEmailId(null)}
          className="btn-glass py-1.5 px-3 text-xs flex items-center gap-1.5"
        >
          <ArrowLeft className="w-3.5 h-3.5" /> Zurück
        </button>
        <div className="flex-1" />
        <button onClick={() => handleReply('reply')} className="btn-glass py-1.5 px-3 text-xs flex items-center gap-1.5">
          <Reply className="w-3.5 h-3.5" /> Antworten
        </button>
        <button onClick={() => handleReply('replyAll')} className="btn-glass py-1.5 px-3 text-xs flex items-center gap-1.5">
          <ReplyAll className="w-3.5 h-3.5" /> Allen
        </button>
        <button onClick={() => handleReply('forward')} className="btn-glass py-1.5 px-3 text-xs flex items-center gap-1.5">
          <Forward className="w-3.5 h-3.5" /> Weiterleiten
        </button>
        <button
          onClick={() => deleteMutation.mutate()}
          disabled={deleteMutation.isPending}
          className="btn-glass py-1.5 px-3 text-xs flex items-center gap-1.5 hover:text-red-400"
        >
          <Trash2 className="w-3.5 h-3.5" /> Löschen
        </button>
      </div>

      {/* Header */}
      <div className="glass-card p-4">
        <h2 className="text-lg font-semibold mb-3">{emailData.subject || '(Kein Betreff)'}</h2>
        <div className="space-y-1 text-sm">
          <div className="flex gap-2">
            <span className="text-white/55 w-12 shrink-0">Von:</span>
            <span className="text-white/80">{emailData.from?.map(formatAddress).join(', ') || 'Unbekannt'}</span>
          </div>
          <div className="flex gap-2">
            <span className="text-white/55 w-12 shrink-0">An:</span>
            <span className="text-white/70">{emailData.to?.map(formatAddress).join(', ')}</span>
          </div>
          {emailData.cc?.length > 0 && (
            <div className="flex gap-2">
              <span className="text-white/55 w-12 shrink-0">CC:</span>
              <span className="text-white/70">{emailData.cc.map(formatAddress).join(', ')}</span>
            </div>
          )}
          <div className="flex gap-2">
            <span className="text-white/55 w-12 shrink-0">Datum:</span>
            <span className="text-white/70">{formatDate(emailData.receivedAt)}</span>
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
            srcDoc={`<!DOCTYPE html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${richtlinie}"><meta name="referrer" content="no-referrer"><style>*{color:#e0e0e0!important;background-color:transparent!important;border-color:#333!important;}body{font-family:system-ui,-apple-system,sans-serif;font-size:14px;line-height:1.6;margin:0;padding:0;background:#0d0d1a!important;}a,a *{color:#818cf8!important;}img{max-width:100%;height:auto;}blockquote{border-left:3px solid #444!important;margin:8px 0;padding:0 12px;}blockquote,blockquote *{color:#999!important;}table{border-collapse:collapse;}td,th{padding:4px 8px;}</style></head><body>${sanitizeHtml(htmlContent)}</body></html>`}
            sandbox="allow-same-origin"
            className="w-full border-0 min-h-[200px] rounded-lg"
            style={{ colorScheme: 'dark', background: '#0d0d1a' }}
            onLoad={(e) => {
              const iframe = e.target as HTMLIFrameElement;
              if (iframe.contentDocument?.body) {
                iframe.style.height = iframe.contentDocument.body.scrollHeight + 20 + 'px';
              }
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
                className="w-full text-left flex items-center gap-2 p-2 rounded-lg bg-white/[0.03] border border-white/[0.06] hover:bg-white/[0.06] transition-all text-sm disabled:opacity-60"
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
