'use client';

import React, { useState, useEffect, useRef } from 'react';
import { Trip, UserProfile, MemberBalance, SimplifiedDebt } from '@/types';
import {
  X,
  ArrowLeft,
  Send,
  Download,
  Banknote,
  Smartphone,
  ArrowUpRight,
  ArrowDownLeft,
  ShieldCheck,
  Copy,
  Check,
  ExternalLink,
} from 'lucide-react';

export interface QuickSettleDraft {
  fromUser: string;
  toUser: string;
  amount: number;
}

interface SettlementModalProps {
  trip: Trip;
  currentUser: UserProfile;
  debts: SimplifiedDebt[];
  memberBalances: MemberBalance[];
  isOpen: boolean;
  quickSettleDraft?: QuickSettleDraft | null;
  onClose: () => void;
  onSubmitSettlement: (data: {
    fromUser: string;
    toUser: string;
    amount: number;
    paymentMode: 'cash' | 'online';
    notes?: string;
    status: 'requested' | 'pending' | 'approved';
    autoApprove?: boolean;
  }) => Promise<void>;
}

export default function SettlementModal({
  trip,
  currentUser,
  debts,
  memberBalances,
  isOpen,
  quickSettleDraft,
  onClose,
  onSubmitSettlement,
}: SettlementModalProps) {
  const [step, setStep] = useState<'direction' | 'person' | 'details'>('direction');
  const [slideDir, setSlideDir] = useState<'forward' | 'back'>('forward');

  const [direction, setDirection] = useState<'pay' | 'receive'>('pay');
  const [otherUserId, setOtherUserId] = useState<string>('');
  const [amount, setAmount] = useState<string>('');
  const [paymentMode, setPaymentMode] = useState<'cash' | 'online'>('online');
  const [notes, setNotes] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);
  const [confirmDirectSettle, setConfirmDirectSettle] = useState(false);
  const [copiedUpi, setCopiedUpi] = useState(false);

  const amountRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setSlideDir('forward');
    setPaymentMode('online');
    setNotes('');
    setConfirmDirectSettle(false);
    setCopiedUpi(false);

    if (quickSettleDraft) {
      if (quickSettleDraft.fromUser === currentUser.id) {
        setDirection('pay');
        setOtherUserId(quickSettleDraft.toUser);
        setAmount(String(quickSettleDraft.amount));
        setStep('details');
      } else if (quickSettleDraft.toUser === currentUser.id) {
        setDirection('receive');
        setOtherUserId(quickSettleDraft.fromUser);
        setAmount(String(quickSettleDraft.amount));
        setStep('details');
      } else {
        setDirection('pay');
        setOtherUserId('');
        setAmount('');
        setStep('direction');
      }
    } else {
      setDirection('pay');
      setOtherUserId('');
      setAmount('');
      setStep('direction');
    }
  }, [isOpen, quickSettleDraft, currentUser.id]);

  useEffect(() => {
    if (isOpen && step === 'details') {
      setTimeout(() => amountRef.current?.focus(), 60);
    }
  }, [isOpen, step]);

  if (!isOpen) return null;

  const otherMembers = trip.members.filter((m) => m.id !== currentUser.id);
  const selectedMember = trip.members.find((m) => m.id === otherUserId);

  // Standing of another member relative to currentUser
  const getStandingForMember = (memberId: string): {
    label: string;
    tone: 'owe' | 'owed' | 'neutral';
    suggestedAmount?: number;
  } => {
    const iOweThem = debts.find(
      (d) => d.fromMemberId === currentUser.id && d.toMemberId === memberId
    );
    if (iOweThem) {
      return {
        label: `You owe ${trip.currency}${iOweThem.amount.toLocaleString()}`,
        tone: 'owe',
        suggestedAmount: iOweThem.amount,
      };
    }

    const theyOweMe = debts.find(
      (d) => d.fromMemberId === memberId && d.toMemberId === currentUser.id
    );
    if (theyOweMe) {
      return {
        label: `Owes you ${trip.currency}${theyOweMe.amount.toLocaleString()}`,
        tone: 'owed',
        suggestedAmount: theyOweMe.amount,
      };
    }

    const bal = memberBalances.find((b) => b.memberId === memberId);
    if (bal && bal.netBalance < -0.01) {
      return {
        label: `Owes ${trip.currency}${Math.abs(bal.netBalance).toLocaleString()}`,
        tone: 'neutral',
      };
    }
    if (bal && bal.netBalance > 0.01) {
      return {
        label: `Owed ${trip.currency}${bal.netBalance.toLocaleString()}`,
        tone: 'neutral',
      };
    }
    return { label: 'Settled', tone: 'neutral' };
  };

  const handleSelectDirection = (dir: 'pay' | 'receive') => {
    setDirection(dir);
    setSlideDir('forward');
    setStep('person');
  };

  const handleSelectPerson = (memberId: string) => {
    setOtherUserId(memberId);
    const standing = getStandingForMember(memberId);
    if (
      (direction === 'pay' && standing.tone === 'owe' && standing.suggestedAmount) ||
      (direction === 'receive' && standing.tone === 'owed' && standing.suggestedAmount)
    ) {
      setAmount(String(standing.suggestedAmount));
    } else {
      setAmount('');
    }
    setSlideDir('forward');
    setStep('details');
  };

  const goBack = () => {
    setSlideDir('back');
    setConfirmDirectSettle(false);
    if (step === 'details') {
      setStep('person');
    } else if (step === 'person') {
      setStep('direction');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const num = parseFloat(amount);
    if (!otherUserId || isNaN(num) || num <= 0) {
      alert('Please enter a valid amount.');
      return;
    }

    const fromUser = direction === 'pay' ? currentUser.id : otherUserId;
    const toUser = direction === 'pay' ? otherUserId : currentUser.id;
    const status = direction === 'pay' ? 'pending' : 'requested';

    setSubmitting(true);
    try {
      await onSubmitSettlement({
        fromUser,
        toUser,
        amount: num,
        paymentMode,
        notes: notes.trim(),
        status,
      });
      onClose();
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : 'Failed to submit settlement');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDirectConfirm = async () => {
    const num = parseFloat(amount);
    if (!otherUserId || isNaN(num) || num <= 0) {
      alert('Please enter a valid amount.');
      return;
    }

    setSubmitting(true);
    try {
      await onSubmitSettlement({
        fromUser: otherUserId,
        toUser: currentUser.id,
        amount: num,
        paymentMode,
        notes: notes.trim(),
        status: 'approved',
        autoApprove: true,
      });
      onClose();
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : 'Failed to confirm settlement');
    } finally {
      setSubmitting(false);
      setConfirmDirectSettle(false);
    }
  };

  const slideAnimClass = slideDir === 'forward' ? 'animate-slide-right' : 'animate-slide-left';
  const selectedStanding = otherUserId ? getStandingForMember(otherUserId) : null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/65 backdrop-blur-xs animate-in fade-in">
      <div className="bg-white rounded-3xl max-w-md w-full max-h-[88vh] overflow-hidden shadow-2xl border border-slate-200 flex flex-col">
        {/* Minimal Cross Button Only */}
        <div className="px-4 pt-3 pb-0 flex justify-end bg-white">
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-full transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 pb-5 pt-2">
          {/* ============================================================== */}
          {/* CARD 1: TWO BOXES — I WANT TO PAY / I WANT TO RECEIVE          */}
          {/* ============================================================== */}
          {step === 'direction' && (
            <div key="step-dir" className={`space-y-3 ${slideAnimClass}`}>
              <div className="text-center pb-1">
                <h2 className="text-lg font-black text-slate-900">Record Settlement</h2>
                <p className="text-xs text-slate-500">Tap an option to continue</p>
              </div>

              <div className="grid grid-cols-1 gap-3">
                <button
                  type="button"
                  onClick={() => handleSelectDirection('pay')}
                  className="p-5 rounded-2xl border-2 border-blue-200 bg-gradient-to-br from-blue-50 to-indigo-50 hover:border-blue-400 text-left flex items-center gap-4 transition active:scale-[0.98]"
                >
                  <div className="w-12 h-12 rounded-2xl bg-blue-600 text-white flex items-center justify-center shrink-0 shadow-md shadow-blue-500/20">
                    <ArrowUpRight className="w-6 h-6" />
                  </div>
                  <div>
                    <div className="font-black text-slate-900 text-base">I Want to Pay</div>
                    <div className="text-xs text-slate-600 mt-0.5">
                      Log a payment you sent — goes to recipient for approval
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => handleSelectDirection('receive')}
                  className="p-5 rounded-2xl border-2 border-emerald-200 bg-gradient-to-br from-emerald-50 to-teal-50 hover:border-emerald-400 text-left flex items-center gap-4 transition active:scale-[0.98]"
                >
                  <div className="w-12 h-12 rounded-2xl bg-emerald-600 text-white flex items-center justify-center shrink-0 shadow-md shadow-emerald-500/20">
                    <ArrowDownLeft className="w-6 h-6" />
                  </div>
                  <div>
                    <div className="font-black text-slate-900 text-base">I Want to Receive</div>
                    <div className="text-xs text-slate-600 mt-0.5">
                      Send a payment request — payer marks done, then you confirm
                    </div>
                  </div>
                </button>
              </div>
            </div>
          )}

          {/* ============================================================== */}
          {/* CARD 2: SELECT PERSON (CARDS WITH STANDINGS, NO NEXT BUTTON)   */}
          {/* ============================================================== */}
          {step === 'person' && (
            <div key="step-person" className={`space-y-4 ${slideAnimClass}`}>
              <div>
                <h2 className="text-base font-black text-slate-900">
                  {direction === 'pay'
                    ? 'Who do you want to pay?'
                    : 'From whom do you want to receive?'}
                </h2>
                <p className="text-xs text-slate-500">Tap a member card to continue</p>
              </div>

              {otherMembers.length === 0 ? (
                <div className="text-center py-8 text-xs text-slate-400">
                  No other members in this trip yet.
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-2.5 max-h-72 overflow-y-auto p-0.5">
                  {otherMembers.map((m) => {
                    const standing = getStandingForMember(m.id);
                    const color = m.color || '#3b82f6';

                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => handleSelectPerson(m.id)}
                        className="p-3.5 rounded-2xl border-2 border-slate-200 hover:border-blue-400 bg-white hover:bg-slate-50/70 text-left flex flex-col gap-2 transition active:scale-[0.97]"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <div
                            className="w-6 h-6 rounded-full flex items-center justify-center text-white text-[10px] font-bold shrink-0"
                            style={{ backgroundColor: color }}
                          >
                            {(m.username || m.name).charAt(0).toUpperCase()}
                          </div>
                          <span className="font-mono font-bold text-xs text-slate-900 truncate">
                            @{m.username || m.name}
                          </span>
                        </div>

                        <span
                          className={`text-[11px] font-bold px-2 py-0.5 rounded-lg self-start ${
                            standing.tone === 'owe'
                              ? 'bg-rose-50 text-rose-700'
                              : standing.tone === 'owed'
                              ? 'bg-emerald-50 text-emerald-700'
                              : 'bg-slate-100 text-slate-500'
                          }`}
                        >
                          {standing.label}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}

              <div className="pt-1">
                <button
                  type="button"
                  onClick={goBack}
                  className="px-4 py-2.5 rounded-2xl border border-slate-200 text-xs font-bold text-slate-600 hover:bg-slate-50 inline-flex items-center gap-1"
                >
                  <ArrowLeft className="w-4 h-4" /> Back
                </button>
              </div>
            </div>
          )}

          {/* ============================================================== */}
          {/* CARD 3: AMOUNT, REMARK, UPI/CASH & SUBMIT                      */}
          {/* ============================================================== */}
          {step === 'details' && (
            <form key="step-details" onSubmit={handleSubmit} className={`space-y-4 ${slideAnimClass}`}>
              {/* Selected Person + Standing Banner */}
              <div className="flex items-center justify-between gap-2 bg-slate-50 border border-slate-200/80 px-3.5 py-2.5 rounded-2xl">
                <div className="text-xs font-bold text-slate-800 truncate">
                  {direction === 'pay' ? 'Paying ' : 'Requesting from '}
                  <span className="font-mono text-blue-600">
                    @{selectedMember?.username || selectedMember?.name}
                  </span>
                </div>
                {selectedStanding && (
                  <span
                    className={`text-[11px] font-bold px-2 py-0.5 rounded-lg shrink-0 ${
                      selectedStanding.tone === 'owe'
                        ? 'bg-rose-50 text-rose-700'
                        : selectedStanding.tone === 'owed'
                        ? 'bg-emerald-50 text-emerald-700'
                        : 'bg-slate-200/70 text-slate-600'
                    }`}
                  >
                    {selectedStanding.label}
                  </span>
                )}
              </div>

              {/* Big Amount Card */}
              <div
                className={`rounded-3xl p-5 text-white text-center shadow-md ${
                  direction === 'pay'
                    ? 'bg-gradient-to-br from-blue-600 to-indigo-600'
                    : 'bg-gradient-to-br from-emerald-600 to-teal-600'
                }`}
              >
                <div className="text-[11px] font-bold uppercase tracking-widest text-white/80 mb-1">
                  {direction === 'pay' ? 'Amount Paid' : 'Amount to Request'}
                </div>
                <div className="flex items-center justify-center gap-1">
                  <span className="text-3xl font-black text-white/70">{trip.currency}</span>
                  <input
                    ref={amountRef}
                    type="number"
                    step="0.01"
                    min="0.1"
                    placeholder="0"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    required
                    className="w-44 text-center text-5xl font-black text-white bg-transparent focus:outline-none placeholder-white/40"
                  />
                </div>
              </div>

              {/* Payment Mode: Online/UPI vs Cash */}
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setPaymentMode('online')}
                  className={`flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-2xl text-xs font-bold border-2 transition ${
                    paymentMode === 'online'
                      ? 'bg-emerald-50 border-emerald-500 text-emerald-700'
                      : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  <Smartphone className="w-4 h-4" /> Online / UPI
                </button>
                <button
                  type="button"
                  onClick={() => setPaymentMode('cash')}
                  className={`flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-2xl text-xs font-bold border-2 transition ${
                    paymentMode === 'cash'
                      ? 'bg-amber-50 border-amber-500 text-amber-800'
                      : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  <Banknote className="w-4 h-4" /> Cash
                </button>
              </div>

              {/* Quick UPI Deep Link Bar when paying someone who has a UPI ID */}
              {direction === 'pay' && paymentMode === 'online' && selectedMember?.upiId && (() => {
                const parsedAmt = parseFloat(amount);
                const cleanAmt = !isNaN(parsedAmt) && parsedAmt > 0 ? parsedAmt.toFixed(2) : '';
                const upiHref = `upi://pay?pa=${encodeURIComponent(
                  selectedMember.upiId
                )}&pn=${encodeURIComponent(selectedMember.name || selectedMember.username || '')}${
                  cleanAmt ? `&am=${encodeURIComponent(cleanAmt)}` : ''
                }&cu=INR&tn=${encodeURIComponent(`Trip settlement to @${selectedMember.username || selectedMember.name}`)}`;

                return (
                  <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 bg-blue-50/70 border border-blue-200 rounded-2xl">
                    <div className="min-w-0">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-blue-500">
                        Receiver UPI ID
                      </div>
                      <div className="text-xs font-mono font-bold text-slate-800 truncate">
                        {selectedMember.upiId}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard?.writeText(selectedMember.upiId!);
                          setCopiedUpi(true);
                          setTimeout(() => setCopiedUpi(false), 2000);
                        }}
                        className="px-2.5 py-1.5 rounded-xl bg-white border border-blue-200 text-[11px] font-bold text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1"
                      >
                        {copiedUpi ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                        {copiedUpi ? 'Copied' : 'Copy'}
                      </button>
                      <a
                        href={upiHref}
                        className="px-2.5 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-bold inline-flex items-center gap-1"
                      >
                        Pay App <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>
                  </div>
                );
              })()}

              {/* Optional Remark */}
              <div>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Remark / UPI note (optional)"
                  className="w-full bg-slate-50 border border-slate-200 rounded-2xl px-4 py-2.5 text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500 placeholder-slate-400"
                />
              </div>

              {/* Footer Actions */}
              {direction === 'receive' && confirmDirectSettle ? (
                <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 space-y-2.5">
                  <p className="text-xs font-bold text-emerald-900 leading-snug">
                    Confirm you already received {trip.currency}{parseFloat(amount || '0').toLocaleString()} from @
                    {selectedMember?.username || selectedMember?.name}? This logs &amp; settles balances immediately.
                  </p>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={handleDirectConfirm}
                      className="flex-1 py-2.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 disabled:opacity-60 cursor-pointer"
                    >
                      <ShieldCheck className="w-4 h-4" />
                      {submitting ? 'Settling...' : 'Yes, Confirm Settled'}
                    </button>
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => setConfirmDirectSettle(false)}
                      className="px-3.5 py-2.5 rounded-xl bg-white border border-slate-200 text-slate-600 text-xs font-semibold hover:bg-slate-50 cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              ) : direction === 'pay' ? (
                <div className="flex items-center gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={goBack}
                    className="px-4 py-3 rounded-2xl border border-slate-200 text-xs font-bold text-slate-600 hover:bg-slate-50 inline-flex items-center gap-1"
                  >
                    <ArrowLeft className="w-4 h-4" /> Back
                  </button>
                  <button
                    type="submit"
                    disabled={submitting || !(parseFloat(amount) > 0)}
                    className="flex-1 font-bold py-3 px-4 rounded-2xl text-sm text-white shadow-md active:scale-98 transition inline-flex items-center justify-center gap-2 disabled:bg-slate-300 bg-blue-600 hover:bg-blue-700 cursor-pointer"
                  >
                    <Send className="w-4 h-4" />
                    <span>{submitting ? 'Sending...' : 'Send for Approval'}</span>
                  </button>
                </div>
              ) : (
                <div className="space-y-2 pt-1">
                  <div className="flex items-center gap-2">
                    <button
                      type="submit"
                      disabled={submitting || !(parseFloat(amount) > 0)}
                      className="flex-1 font-bold py-3 px-3 rounded-2xl text-xs sm:text-sm text-white shadow-md active:scale-98 transition inline-flex items-center justify-center gap-1.5 disabled:bg-slate-300 bg-blue-600 hover:bg-blue-700 cursor-pointer"
                    >
                      <Download className="w-4 h-4" />
                      <span>{submitting ? 'Sending...' : 'Request Pay'}</span>
                    </button>
                    <button
                      type="button"
                      disabled={submitting || !(parseFloat(amount) > 0)}
                      onClick={() => setConfirmDirectSettle(true)}
                      className="flex-1 font-bold py-3 px-3 rounded-2xl text-xs sm:text-sm text-white shadow-md active:scale-98 transition inline-flex items-center justify-center gap-1.5 disabled:bg-slate-300 bg-emerald-600 hover:bg-emerald-700 cursor-pointer"
                    >
                      <ShieldCheck className="w-4 h-4" />
                      <span>Confirm Settled</span>
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={goBack}
                    className="w-full py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-600 hover:bg-slate-50 inline-flex items-center justify-center gap-1"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" /> Back to member list
                  </button>
                </div>
              )}
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
