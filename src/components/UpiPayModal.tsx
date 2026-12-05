'use client';

import React, { useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { X, Smartphone, Copy, Check, CheckCircle2, AlertCircle, ExternalLink } from 'lucide-react';

interface UpiPayModalProps {
  recipientUsername: string;
  recipientName: string;
  recipientUpiId?: string | null;
  amount: number;
  currency: string;
  note?: string;
  confirmLabel?: string;
  onConfirmPaid: () => Promise<void>;
  onClose: () => void;
}

export default function UpiPayModal({
  recipientUsername,
  recipientName,
  recipientUpiId,
  amount,
  currency,
  note,
  confirmLabel = "I've Paid — Send for Approval",
  onConfirmPaid,
  onClose,
}: UpiPayModalProps) {
  const [copiedUpi, setCopiedUpi] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const formattedAmount = amount.toFixed(2);
  const cleanNote = note || `Trip settlement to @${recipientUsername}`;
  const hasUpi = Boolean(recipientUpiId && recipientUpiId.trim().length > 0);

  const upiUrl = hasUpi
    ? `upi://pay?pa=${encodeURIComponent(recipientUpiId!.trim())}&pn=${encodeURIComponent(
        recipientName || recipientUsername
      )}&am=${encodeURIComponent(formattedAmount)}&cu=INR&tn=${encodeURIComponent(cleanNote)}`
    : '';

  const copyUpi = () => {
    if (!recipientUpiId) return;
    navigator.clipboard?.writeText(recipientUpiId.trim());
    setCopiedUpi(true);
    setTimeout(() => setCopiedUpi(false), 2000);
  };

  const handleConfirm = async () => {
    setErrorMsg('');
    setSubmitting(true);
    try {
      await onConfirmPaid();
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to log settlement.');
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm animate-in fade-in duration-150"
      onClick={onClose}
    >
      <div
        className="w-full max-w-sm bg-white rounded-3xl shadow-2xl border border-slate-200 overflow-hidden animate-in zoom-in-95 duration-150"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Minimal close bar */}
        <div className="flex items-center justify-between px-5 pt-4 pb-2">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-400">
            <Smartphone className="w-3.5 h-3.5 text-emerald-600" />
            Pay via UPI
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="p-1.5 rounded-full text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-5 pb-5 space-y-4">
          {/* Amount & Recipient Hero */}
          <div className="rounded-2xl bg-gradient-to-br from-slate-900 to-slate-800 text-white p-4 text-center">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-300">
              Paying @{recipientUsername}
            </p>
            <p className="text-3xl font-extrabold tracking-tight tabular-nums mt-1">
              {currency}{amount.toLocaleString()}
            </p>
            <p className="text-[11px] text-slate-300 mt-1 truncate">{cleanNote}</p>
          </div>

          {hasUpi ? (
            <>
              {/* QR Code for scanning */}
              <div className="flex flex-col items-center justify-center p-4 bg-slate-50 rounded-2xl border border-slate-200">
                <div className="p-2.5 bg-white rounded-xl border border-slate-200 shadow-xs">
                  <QRCodeSVG value={upiUrl} size={152} level="M" includeMargin={false} />
                </div>
                <p className="text-[11px] text-slate-500 mt-2.5 text-center">
                  Scan with GPay, PhonePe, Paytm or tap below on mobile
                </p>

                {/* Copyable UPI ID row */}
                <div className="mt-2.5 w-full flex items-center justify-between gap-2 px-3 py-2 bg-white rounded-xl border border-slate-200">
                  <span className="text-xs font-mono font-semibold text-slate-700 truncate">
                    {recipientUpiId}
                  </span>
                  <button
                    type="button"
                    onClick={copyUpi}
                    className="inline-flex items-center gap-1 text-[11px] font-bold text-blue-600 hover:text-blue-700 shrink-0"
                  >
                    {copiedUpi ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                        <span className="text-emerald-600">Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>Copy</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              {/* Deep Link to UPI App */}
              <a
                href={upiUrl}
                className="w-full py-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-sm flex items-center justify-center gap-2 shadow-sm transition active:scale-[0.99]"
              >
                <Smartphone className="w-4 h-4" />
                Open UPI App to Pay {currency}{amount.toLocaleString()}
                <ExternalLink className="w-3.5 h-3.5 opacity-80" />
              </a>
            </>
          ) : (
            <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 space-y-1.5">
              <div className="flex items-center gap-2 font-bold text-xs">
                <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
                <span>@{recipientUsername} hasn&apos;t added a UPI ID yet</span>
              </div>
              <p className="text-xs text-amber-800/90 leading-relaxed">
                Ask @{recipientUsername} to add their UPI ID in their profile menu for 1-tap UPI redirect &amp; QR, or pay them externally and confirm below.
              </p>
            </div>
          )}

          {errorMsg && (
            <div className="text-xs text-red-600 font-semibold text-center bg-red-50 border border-red-200 rounded-xl p-2.5">
              {errorMsg}
            </div>
          )}

          {/* Post-payment approval trigger */}
          <div className="pt-1 border-t border-slate-100 space-y-2">
            <button
              type="button"
              onClick={handleConfirm}
              disabled={submitting}
              className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm flex items-center justify-center gap-2 shadow-sm transition disabled:opacity-60 cursor-pointer"
            >
              <CheckCircle2 className="w-4 h-4" />
              {submitting ? 'Submitting...' : confirmLabel}
            </button>
            <p className="text-[11px] text-slate-400 text-center">
              @{recipientUsername} will verify and approve receipt in Settlements.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
