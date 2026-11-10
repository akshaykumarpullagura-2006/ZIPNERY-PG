/**
 * Reusable modal for reviewing, customizing, copying, and sending WhatsApp messages
 * directly to a resident or lead.
 */
import { useEffect, useState } from 'react';
import { Check, Copy, MessageCircle, Send, X } from 'lucide-react';
import { Button } from './ui';
import { cleanWhatsAppPhone, getWhatsAppUrl } from '../lib/whatsapp';

export interface WhatsAppShareModalProps {
  open: boolean;
  title: string;
  subtitle?: string;
  recipientName: string;
  recipientPhone?: string | null;
  residentCode?: string | null;
  roomInfo?: string | null;
  defaultMessage: string;
  onClose: () => void;
  onSent?: (msg: string) => void;
}

export function WhatsAppShareModal({
  open,
  title,
  subtitle,
  recipientName,
  recipientPhone,
  residentCode,
  roomInfo,
  defaultMessage,
  onClose,
  onSent,
}: WhatsAppShareModalProps) {
  const [message, setMessage] = useState(defaultMessage);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setMessage(defaultMessage);
  }, [defaultMessage, open]);

  if (!open) return null;

  const cleanPhone = cleanWhatsAppPhone(recipientPhone);
  const waUrl = getWhatsAppUrl(cleanPhone, message);

  const handleCopy = () => {
    navigator.clipboard.writeText(message);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
    onSent?.('Message copied to clipboard');
  };

  const handleSend = () => {
    window.open(waUrl, '_blank', 'noopener,noreferrer');
    onSent?.(`WhatsApp opened for ${recipientName}`);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 grid place-items-center p-4">
      <div className="absolute inset-0 bg-[#30271F]/40 backdrop-blur-xs" onClick={onClose} aria-hidden />
      <div
        role="dialog"
        aria-modal="true"
        className="relative bg-[#FFFEFC] rounded-2xl shadow-2xl border border-[#DED6CB] w-full max-w-lg p-5 space-y-4 text-[#30271F] animate-in fade-in zoom-in-95 duration-150"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="size-10 rounded-xl bg-[#25D366]/15 text-[#128C7E] border border-[#25D366]/30 flex items-center justify-center shrink-0">
              <MessageCircle className="size-5" />
            </div>
            <div>
              <h2 className="font-bold text-base text-[#30271F]">{title}</h2>
              <p className="text-xs text-[#77736B]">
                {subtitle || 'Preview and dispatch personalized message via WhatsApp'}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            aria-label="Close"
            className="p-1.5 rounded-lg text-[#77736B] hover:text-[#30271F] hover:bg-[#ECE5DA] cursor-pointer transition-colors"
          >
            <X className="size-4" />
          </button>
        </div>

        {/* Recipient Details Pill */}
        <div className="bg-[#F5F0E8] rounded-xl p-3 text-xs grid grid-cols-2 gap-2 border border-[#DED6CB]">
          <div>
            <span className="text-[#77736B] text-[11px] block">Recipient</span>
            <span className="font-bold text-[#30271F] flex items-center gap-1.5">
              {recipientName}
              {residentCode && (
                <span className="font-mono text-[10px] px-1.5 py-0.2 rounded bg-[#EBF0E6] text-[#343B2B] border border-[#CAD7BF]">
                  {residentCode}
                </span>
              )}
            </span>
          </div>
          <div>
            <span className="text-[#77736B] text-[11px] block">WhatsApp Mobile</span>
            <span className="font-mono font-semibold text-[#30271F]">
              {cleanPhone ? `+${cleanPhone}` : recipientPhone || '—'}
            </span>
          </div>
          {roomInfo && (
            <div className="col-span-2 pt-1 border-t border-[#DED6CB]/60">
              <span className="text-[#77736B] text-[11px] block">Room Allotment</span>
              <span className="font-medium text-[#30271F]">{roomInfo}</span>
            </div>
          )}
        </div>

        {/* Message Editor */}
        <div>
          <div className="flex items-center justify-between mb-1.5">
            <label className="text-[12px] font-semibold text-[#30271F]">
              Message Content (Editable)
            </label>
            <span className="text-[11px] text-[#77736B]">
              Formatted for WhatsApp
            </span>
          </div>
          <textarea
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            rows={8}
            className="w-full text-xs font-mono rounded-xl border border-[#DED6CB] bg-[#FFFEFC] p-3 focus:border-[#343B2B] focus:ring-1 focus:ring-[#343B2B] focus:outline-none leading-relaxed text-[#30271F]"
          />
        </div>

        {/* Footer Actions */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[#DED6CB]">
          <Button variant="ghost" size="sm" onClick={handleCopy}>
            {copied ? <Check className="size-3.5 text-ok" /> : <Copy className="size-3.5" />}
            {copied ? 'Copied to Clipboard' : 'Copy Text'}
          </Button>

          <div className="flex items-center gap-2">
            <Button variant="secondary" size="sm" onClick={onClose}>
              Cancel
            </Button>
            <button
              onClick={handleSend}
              className="inline-flex items-center gap-2 rounded-xl font-bold transition-all cursor-pointer h-9 px-4 text-xs bg-[#25D366] hover:bg-[#1EBE5D] text-white shadow-xs active:scale-[0.98]"
            >
              <Send className="size-3.5" />
              <span>Send via WhatsApp</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

