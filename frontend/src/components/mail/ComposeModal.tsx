/*
 * Homelab Dashboard
 * Copyright (c) 2024-2026 DEV Mas0n1x.
 * Licensed under the MIT License.
 */
'use client';

import { useState, useRef } from 'react';
import { X, Send, Paperclip, Trash2 } from 'lucide-react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import { jmapCall, uploadMailAttachment } from '@/lib/api';
import { useMailStore } from '@/stores/mailStore';

interface UploadedFile {
  blobId: string;
  name: string;
  type: string;
  size: number;
}

// Nur bei offenem Dialog mounten — sonst bleiben Vorbelegung (Antwort/Weiterleiten)
// und Absender vom ersten Öffnen hängen.
export function ComposeModal() {
  const composeOpen = useMailStore(s => s.composeOpen);
  return composeOpen ? <ComposeDialog /> : null;
}

function ComposeDialog() {
  const {
    email: activeEmail, accounts,
    setComposeOpen, composeMode, replyToEmail,
  } = useMailStore();
  // Absender: standardmäßig das aktive Konto (bei Antworten das Konto der Mail).
  const [fromEmail, setFromEmail] = useState(activeEmail || accounts[0]?.email || '');
  const fromAccount = accounts.find(a => a.email === fromEmail);
  const mailEmail = fromEmail || null;
  const accountId = fromAccount?.accountId ?? null;
  const queryClient = useQueryClient();
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Pre-fill based on mode
  const getInitialTo = () => {
    if (!replyToEmail) return '';
    if (composeMode === 'reply' || composeMode === 'replyAll') {
      return replyToEmail.from?.map(a => a.email).join(', ') || '';
    }
    return '';
  };

  const getInitialCc = () => {
    if (!replyToEmail || composeMode !== 'replyAll') return '';
    const allCc = [...(replyToEmail.to || []), ...(replyToEmail.cc || [])]
      .filter(a => a.email !== mailEmail)
      .map(a => a.email);
    return allCc.join(', ');
  };

  const getInitialSubject = () => {
    if (!replyToEmail) return '';
    const subj = replyToEmail.subject || '';
    if (composeMode === 'forward') return subj.startsWith('Fwd:') ? subj : `Fwd: ${subj}`;
    if (composeMode === 'reply' || composeMode === 'replyAll') return subj.startsWith('Re:') ? subj : `Re: ${subj}`;
    return '';
  };

  const getInitialBody = () => {
    if (!replyToEmail) return '';
    const from = replyToEmail.from?.[0];
    const date = new Date(replyToEmail.receivedAt).toLocaleString('de-DE');
    const header = `\n\n--- ${from?.name || from?.email || ''} am ${date} ---\n`;
    return header + (replyToEmail.preview || '');
  };

  const [to, setTo] = useState(getInitialTo());
  const [cc, setCc] = useState(getInitialCc());
  const [subject, setSubject] = useState(getInitialSubject());
  const [body, setBody] = useState(getInitialBody());
  const [attachments, setAttachments] = useState<UploadedFile[]>([]);
  const [uploading, setUploading] = useState(false);

  const sendMutation = useMutation({
    mutationFn: async () => {
      if (!mailEmail || !accountId) throw new Error('Nicht verbunden');

      const toAddresses = to.split(',').map(e => e.trim()).filter(Boolean).map(e => ({ email: e }));
      const ccAddresses = cc ? cc.split(',').map(e => e.trim()).filter(Boolean).map(e => ({ email: e })) : [];

      if (toAddresses.length === 0) throw new Error('Empfänger erforderlich');

      // Get identities and mailboxes first
      const setupResult = await jmapCall(mailEmail, [
        ['Identity/get', { accountId }, 'i'],
        ['Mailbox/get', { accountId, ids: null }, 'mb'],
      ]);
      const identityResponse = setupResult.methodResponses?.[0]?.[1] as { list?: { id: string; email?: string }[] } | undefined;
      const identities = identityResponse?.list || [];
      const identityId = (identities.find(i => i.email?.toLowerCase() === mailEmail.toLowerCase()) ?? identities[0])?.id;
      if (!identityId) throw new Error('Keine Identität gefunden');

      const mailboxResponse = setupResult.methodResponses?.[1]?.[1] as { list?: { id: string; role: string | null }[] } | undefined;
      const mailboxes = mailboxResponse?.list || [];
      const draftsId = mailboxes.find(m => m.role === 'drafts')?.id;
      const sentId = mailboxes.find(m => m.role === 'sent')?.id;
      if (!draftsId) throw new Error('Drafts-Ordner nicht gefunden');

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const draft: Record<string, any> = {
        from: [fromAccount?.displayName ? { name: fromAccount.displayName, email: mailEmail } : { email: mailEmail }],
        to: toAddresses,
        subject: subject || '(Kein Betreff)',
        bodyValues: {
          body: { value: body, isEncodingProblem: false, isTruncated: false },
        },
        textBody: [{ partId: 'body', type: 'text/plain' }],
        mailboxIds: { [draftsId]: true },
      };

      if (ccAddresses.length > 0) draft.cc = ccAddresses;

      if (replyToEmail && (composeMode === 'reply' || composeMode === 'replyAll')) {
        draft.inReplyTo = replyToEmail.id;
        draft.references = replyToEmail.id;
      }

      if (attachments.length > 0) {
        draft.attachments = attachments.map(a => ({
          blobId: a.blobId,
          name: a.name,
          type: a.type,
        }));
      }

      // Create email in Drafts and submit; on success move to Sent
      await jmapCall(mailEmail, [
        ['Email/set', {
          accountId,
          create: { draft },
        }, 'c'],
        ['EmailSubmission/set', {
          accountId,
          create: {
            sub: {
              identityId,
              emailId: '#draft',
            },
          },
          onSuccessUpdateEmail: {
            '#sub': {
              [`mailboxIds/${draftsId}`]: null,
              ...(sentId ? { [`mailboxIds/${sentId}`]: true } : {}),
              'keywords/$draft': null,
            },
          },
        }, 's'],
      ]);
    },
    onSuccess: () => {
      setComposeOpen(false);
      queryClient.invalidateQueries({ queryKey: ['mail-emails'] });
      queryClient.invalidateQueries({ queryKey: ['mail-folders'] });
    },
  });

  const handleFileUpload = async (files: FileList) => {
    if (!mailEmail || !accountId) return;
    setUploading(true);
    try {
      for (const file of Array.from(files)) {
        const result = await uploadMailAttachment(mailEmail, accountId, file);
        if (result.blobId) {
          setAttachments(prev => [...prev, {
            blobId: result.blobId,
            name: file.name,
            type: file.type || 'application/octet-stream',
            size: file.size,
          }]);
        }
      }
    } catch (err) {
      console.error('Upload failed:', err);
    }
    setUploading(false);
  };

  return (
    <>
      {/* Backdrop */}
      <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-sm" onClick={() => setComposeOpen(false)} />

      {/* Modal */}
      <motion.div
        initial={{ opacity: 0, y: 30, scale: 0.97 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        className="fixed inset-0 md:inset-auto md:top-[10%] md:bottom-[10%] md:left-1/2 md:-translate-x-1/2 md:w-[640px] z-50 glass-card modal-panel !rounded-none md:!rounded-2xl flex flex-col overflow-hidden pt-[env(safe-area-inset-top)] md:pt-0"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-white/[0.06]">
          <h3 className="text-sm font-semibold">
            {composeMode === 'new' && 'Neue E-Mail'}
            {composeMode === 'reply' && 'Antworten'}
            {composeMode === 'replyAll' && 'Allen antworten'}
            {composeMode === 'forward' && 'Weiterleiten'}
          </h3>
          <button onClick={() => setComposeOpen(false)} aria-label="Schließen" className="w-11 h-11 md:w-8 md:h-8 -mr-2 flex items-center justify-center rounded-lg hover:bg-white/10 active:bg-white/10">
            <X className="w-4 h-4 text-white/70" />
          </button>
        </div>

        {/* Form */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          <div>
            <label className="text-[11px] text-white/55 mb-1 block">Von</label>
            <select
              value={fromEmail}
              onChange={(e) => {
                setFromEmail(e.target.value);
                // Anhänge liegen als Blob im alten Konto — dort nicht verwendbar.
                setAttachments([]);
              }}
              className="glass-input w-full text-sm"
            >
              {accounts.map(a => (
                <option key={a.email} value={a.email} className="bg-neutral-900">
                  {a.displayName ? `${a.displayName} <${a.email}>` : a.email}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="text-[11px] text-white/55 mb-1 block">An</label>
            <input
              type="text"
              value={to}
              onChange={(e) => setTo(e.target.value)}
              placeholder="name@example.com"
              className="glass-input w-full text-sm"
              autoFocus
            />
          </div>
          <div>
            <label className="text-[11px] text-white/55 mb-1 block">CC</label>
            <input
              type="text"
              value={cc}
              onChange={(e) => setCc(e.target.value)}
              placeholder="Optional"
              className="glass-input w-full text-sm"
            />
          </div>
          <div>
            <label className="text-[11px] text-white/55 mb-1 block">Betreff</label>
            <input
              type="text"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="Betreff"
              className="glass-input w-full text-sm"
            />
          </div>
          <div className="flex-1">
            <label className="text-[11px] text-white/55 mb-1 block">Nachricht</label>
            <textarea
              value={body}
              onChange={(e) => setBody(e.target.value)}
              className="glass-input w-full text-sm min-h-[40dvh] md:min-h-[200px] resize-y"
              placeholder="Nachricht schreiben..."
            />
          </div>

          {/* Attachments */}
          {attachments.length > 0 && (
            <div className="space-y-1.5">
              {attachments.map((att, i) => (
                <div key={i} className="flex items-center gap-2 p-2 rounded-lg bg-white/[0.03] border border-white/[0.06] text-sm">
                  <Paperclip className="w-3.5 h-3.5 text-white/55 shrink-0" />
                  <span className="flex-1 truncate text-white/70">{att.name}</span>
                  <span className="text-[11px] text-white/50">{Math.round(att.size / 1024)} KB</span>
                  <button
                    onClick={() => setAttachments(prev => prev.filter((_, j) => j !== i))}
                    className="w-9 h-9 md:w-6 md:h-6 -mr-1 flex items-center justify-center rounded hover:bg-white/10"
                  >
                    <Trash2 className="w-3 h-3 text-white/50" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center gap-2 px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] border-t border-white/[0.06]">
          <button
            onClick={() => sendMutation.mutate()}
            disabled={sendMutation.isPending || !to.trim()}
            className="btn-primary py-3 md:py-2 px-5 md:px-4 text-sm flex items-center gap-2 disabled:opacity-40"
          >
            <Send className="w-4 h-4" />
            {sendMutation.isPending ? 'Sende...' : 'Senden'}
          </button>

          <input
            ref={fileInputRef}
            type="file"
            multiple
            className="hidden"
            onChange={(e) => e.target.files && handleFileUpload(e.target.files)}
          />
          <button
            onClick={() => fileInputRef.current?.click()}
            disabled={uploading}
            className="btn-glass py-3 md:py-2 px-3.5 md:px-3 text-sm flex items-center gap-1.5"
          >
            <Paperclip className="w-4 h-4" />
            {uploading ? 'Lade...' : 'Anhang'}
          </button>

          {sendMutation.isError && (
            <span className="text-xs text-red-400 ml-2">{(sendMutation.error as Error).message}</span>
          )}
        </div>
      </motion.div>
    </>
  );
}
