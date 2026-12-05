'use client';

import React, { useState, useEffect, useRef } from 'react';
import { Trip, UserProfile, PoolSummary, Expense } from '@/types';
import { UNIFORM_CATEGORIES, normalizeCategory, UniformCategory } from '@/lib/categories';
import {
  X,
  Banknote,
  Smartphone,
  Check,
  ArrowRight,
  ArrowLeft,
  Calendar,
  Wallet,
  Users,
  Crown,
  Utensils,
  Car,
  Ticket,
  BedDouble,
  ShoppingBag,
  Sparkles,
} from 'lucide-react';

interface ExpensePayload {
  title: string;
  amount: number;
  paidBy: string;
  poolId?: string | null;
  splitBetween: string[];
  splitAmounts?: Record<string, number> | null;
  paymentMode: 'cash' | 'online';
  remarks?: string;
  category: string;
  date: string;
}

interface AddExpenseModalProps {
  trip: Trip;
  currentUser: UserProfile;
  pools?: PoolSummary[];
  editingExpense?: Expense | null;
  isOpen: boolean;
  onClose: () => void;
  onAddExpense: (data: ExpensePayload) => Promise<void>;
  onUpdateExpense?: (expenseId: string, data: ExpensePayload) => Promise<void>;
}

const CATEGORY_ICON: Record<UniformCategory, React.ReactNode> = {
  Food: <Utensils className="w-5 h-5" />,
  Travel: <Car className="w-5 h-5" />,
  Tickets: <Ticket className="w-5 h-5" />,
  Stay: <BedDouble className="w-5 h-5" />,
  Shop: <ShoppingBag className="w-5 h-5" />,
  Other: <Sparkles className="w-5 h-5" />,
};

export default function AddExpenseModal({
  trip,
  currentUser,
  pools = [],
  editingExpense = null,
  isOpen,
  onClose,
  onAddExpense,
  onUpdateExpense,
}: AddExpenseModalProps) {
  const isHost = currentUser.id === trip.createdBy;

  // Pool visibility: ONLY visible to pool holder or trip host
  const eligiblePools = isHost
    ? pools
    : pools.filter((p) => p.holderId === currentUser.id);

  // Payer selection step is only shown to Trip Host or a Pool Holder
  const hasPayerStep = isHost || eligiblePools.length > 0;

  // Steps: 'details' -> 'category' -> 'mode' -> ('payer' if hasPayerStep) -> 'split'
  const steps: ('details' | 'category' | 'mode' | 'payer' | 'split')[] = hasPayerStep
    ? ['details', 'category', 'mode', 'payer', 'split']
    : ['details', 'category', 'mode', 'split'];

  const [stepIdx, setStepIdx] = useState(0);
  const [slideDir, setSlideDir] = useState<'forward' | 'back'>('forward');

  const [amount, setAmount] = useState('');
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<UniformCategory>('Food');
  const [paymentMode, setPaymentMode] = useState<'cash' | 'online'>('online');
  const [date, setDate] = useState(new Date().toISOString().split('T')[0]);
  const [remarks, setRemarks] = useState('');

  // Payer state (locked to currentUser.id unless host or pool holder selects otherwise)
  const [paidSelection, setPaidSelection] = useState<string>(currentUser.id);

  // Split state
  const [splitMode, setSplitMode] = useState<'equal' | 'custom'>('equal');
  const [splitBetween, setSplitBetween] = useState<string[]>(trip.members.map((m) => m.id));
  const [customAmounts, setCustomAmounts] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);

  const inputRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const amountInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setStepIdx(0);
    setSlideDir('forward');
    if (editingExpense) {
      setAmount(String(editingExpense.amount));
      setTitle(editingExpense.title);
      setCategory(normalizeCategory(editingExpense.category));
      setPaymentMode(editingExpense.paymentMode || 'online');
      setDate(editingExpense.date || new Date().toISOString().split('T')[0]);
      setRemarks(editingExpense.remarks || '');
      setPaidSelection(
        editingExpense.poolId ? `pool:${editingExpense.poolId}` : editingExpense.paidBy
      );
      const hasCustom = Boolean(
        editingExpense.splitAmounts && Object.keys(editingExpense.splitAmounts).length > 0
      );
      if (hasCustom && editingExpense.splitAmounts) {
        setSplitMode('custom');
        const map: Record<string, string> = {};
        Object.entries(editingExpense.splitAmounts).forEach(([k, v]) => {
          map[k] = String(v);
        });
        setCustomAmounts(map);
        setSplitBetween(editingExpense.splitBetween);
      } else {
        setSplitMode('equal');
        setSplitBetween(editingExpense.splitBetween);
        setCustomAmounts({});
      }
    } else {
      setAmount('');
      setTitle('');
      setCategory('Food');
      setPaymentMode('online');
      setDate(new Date().toISOString().split('T')[0]);
      setRemarks('');
      setPaidSelection(currentUser.id);
      setSplitMode('equal');
      setSplitBetween(trip.members.map((m) => m.id));
      setCustomAmounts({});
    }
    setTimeout(() => amountInputRef.current?.focus(), 60);
  }, [isOpen, editingExpense, currentUser.id, trip.members]);

  if (!isOpen) return null;

  const currentStep = steps[stepIdx] || 'details';

  const isPoolSelected = paidSelection.startsWith('pool:');
  const selectedPoolId = isPoolSelected ? paidSelection.replace('pool:', '') : null;
  const selectedPool = selectedPoolId
    ? eligiblePools.find((p) => p.poolId === selectedPoolId)
    : null;
  const paidBy = selectedPool ? selectedPool.holderId : hasPayerStep ? paidSelection : currentUser.id;

  const numAmount = parseFloat(amount) || 0;
  const splitCount = splitBetween.length;
  const perPersonEqual = splitCount > 0 ? Math.round((numAmount / splitCount) * 100) / 100 : 0;

  // Custom split totals
  const customAssignedSum = trip.members.reduce((acc, m) => {
    const val = parseFloat(customAmounts[m.id] || '0');
    return acc + (isNaN(val) ? 0 : val);
  }, 0);
  const customRemaining = Math.round((numAmount - customAssignedSum) * 100) / 100;
  const isCustomValid =
    splitMode !== 'custom' ||
    (numAmount > 0 && Math.abs(customRemaining) <= 0.05 && customAssignedSum > 0);

  const goNext = () => {
    if (currentStep === 'details') {
      if (numAmount <= 0) {
        amountInputRef.current?.focus();
        return;
      }
      if (!title.trim()) {
        alert('Please enter what this expense was for.');
        return;
      }
    }
    if (stepIdx < steps.length - 1) {
      setSlideDir('forward');
      setStepIdx(stepIdx + 1);
    }
  };

  const goBack = () => {
    if (stepIdx > 0) {
      setSlideDir('back');
      setStepIdx(stepIdx - 1);
    }
  };

  const handleSelectCategory = (cat: UniformCategory) => {
    setCategory(cat);
    setSlideDir('forward');
    setStepIdx((prev) => Math.min(steps.length - 1, prev + 1));
  };

  const handleSelectMode = (mode: 'cash' | 'online') => {
    setPaymentMode(mode);
    setSlideDir('forward');
    setStepIdx((prev) => Math.min(steps.length - 1, prev + 1));
  };

  const handleSelectPayer = (selection: string) => {
    setPaidSelection(selection);
    setSlideDir('forward');
    setStepIdx((prev) => Math.min(steps.length - 1, prev + 1));
  };

  const toggleMemberInEqualSplit = (id: string) => {
    if (splitBetween.includes(id)) {
      if (splitBetween.length > 1) {
        setSplitBetween(splitBetween.filter((mId) => mId !== id));
      }
    } else {
      setSplitBetween([...splitBetween, id]);
    }
  };

  const selectAllEqual = () => setSplitBetween(trip.members.map((m) => m.id));
  const selectOnlyPayerEqual = () => {
    if (paidBy) setSplitBetween([paidBy]);
  };

  const prefillCustomEqually = () => {
    if (numAmount <= 0 || trip.members.length === 0) return;
    const base = Math.floor((numAmount / trip.members.length) * 100) / 100;
    const next: Record<string, string> = {};
    let sum = 0;
    trip.members.forEach((m, i) => {
      if (i === trip.members.length - 1) {
        const rem = Math.round((numAmount - sum) * 100) / 100;
        next[m.id] = rem.toString();
      } else {
        next[m.id] = base.toString();
        sum += base;
      }
    });
    setCustomAmounts(next);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || numAmount <= 0 || !paidBy) {
      alert('Please fill out the amount and description.');
      return;
    }

    let finalSplitBetween = splitBetween;
    let finalSplitAmounts: Record<string, number> | null = null;

    if (splitMode === 'custom') {
      const map: Record<string, number> = {};
      const participants: string[] = [];
      trip.members.forEach((m) => {
        const val = Math.round((parseFloat(customAmounts[m.id] || '0') || 0) * 100) / 100;
        if (val > 0) {
          map[m.id] = val;
          participants.push(m.id);
        }
      });
      if (participants.length === 0 || Math.abs(customRemaining) > 0.05) {
        alert('Custom split amounts must add up to the total expense amount.');
        return;
      }
      finalSplitBetween = participants;
      finalSplitAmounts = map;
    } else if (finalSplitBetween.length === 0) {
      alert('Select at least one person to split with.');
      return;
    }

    setSubmitting(true);
    try {
      const payload: ExpensePayload = {
        title: title.trim(),
        amount: numAmount,
        paidBy,
        poolId: selectedPoolId,
        splitBetween: finalSplitBetween,
        splitAmounts: finalSplitAmounts,
        paymentMode,
        remarks: remarks.trim(),
        category,
        date,
      };
      if (editingExpense && onUpdateExpense) {
        await onUpdateExpense(editingExpense.id, payload);
      } else {
        await onAddExpense(payload);
      }
      onClose();
    } catch (err: any) {
      alert(err.message || 'Failed to save expense');
    } finally {
      setSubmitting(false);
    }
  };

  const slideAnimClass = slideDir === 'forward' ? 'animate-slide-right' : 'animate-slide-left';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/65 backdrop-blur-xs animate-in fade-in">
      <div className="bg-white rounded-3xl max-w-md w-full max-h-[88vh] overflow-hidden shadow-2xl border border-slate-200 flex flex-col">
        {/* Top Bar: Small header on Card 1, Back arrow on Cards 2+, Cross button on top-right */}
        <div className="px-5 pt-3.5 pb-1 flex items-center justify-between bg-white">
          <div className="min-w-0">
            {stepIdx > 0 ? (
              <button
                type="button"
                onClick={goBack}
                aria-label="Back"
                className="p-1.5 -ml-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-full transition"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
            ) : (
              <div className="flex items-center gap-2 min-w-0">
                <span className="text-sm font-black text-slate-900">
                  {editingExpense ? 'Edit Expense' : 'Add Expense'}
                </span>
                <span className="text-[11px] font-semibold text-slate-400 truncate">
                  • {trip.name}
                </span>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-full transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Sliding Card Content */}
        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto px-5 pb-5 pt-2">
          {/* ============================================================== */}
          {/* CARD 1: ONLY AMOUNT + WHAT WAS THIS FOR + NEXT BUTTON          */}
          {/* ============================================================== */}
          {currentStep === 'details' && (
            <div key="step-details" className={`space-y-4 ${slideAnimClass}`}>
              <div className="bg-gradient-to-br from-blue-600 via-indigo-600 to-violet-600 rounded-3xl p-6 text-white shadow-lg shadow-blue-500/20 text-center">
                <div className="text-[11px] font-bold uppercase tracking-widest text-blue-100 mb-1">
                  Enter Amount
                </div>
                <div className="flex items-center justify-center gap-1">
                  <span className="text-3xl font-black text-blue-200">{trip.currency}</span>
                  <input
                    ref={amountInputRef}
                    type="number"
                    step="0.01"
                    min="0.1"
                    placeholder="0"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && numAmount > 0 && title.trim()) {
                        e.preventDefault();
                        goNext();
                      }
                    }}
                    className="w-44 text-center text-5xl font-black text-white bg-transparent focus:outline-none placeholder-blue-300/60"
                  />
                </div>
              </div>

              <div>
                <input
                  type="text"
                  placeholder="Description ( eg. Snacks at Glamz, Gwl )"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      goNext();
                    }
                  }}
                  className="w-full bg-slate-50 border border-slate-200 rounded-2xl px-4 py-3.5 text-sm text-slate-900 font-semibold focus:outline-none focus:ring-2 focus:ring-blue-500 placeholder-slate-400"
                />
              </div>

              <button
                type="button"
                onClick={goNext}
                disabled={numAmount <= 0 || !title.trim()}
                className="w-full bg-slate-900 hover:bg-slate-800 disabled:bg-slate-200 disabled:text-slate-400 text-white font-bold py-3.5 rounded-2xl text-sm shadow-md transition active:scale-98 flex items-center justify-center gap-2"
              >
                <span>Next</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* ============================================================== */}
          {/* CARD 2: 6 CATEGORY SMALL CARDS (INSTANT SLIDE ON CLICK)        */}
          {/* ============================================================== */}
          {currentStep === 'category' && (
            <div key="step-category" className={`space-y-4 ${slideAnimClass}`}>
              <div className="text-center">
                <h2 className="text-base font-black text-slate-900">Select Category</h2>
                <p className="text-xs text-slate-500">Tap one to continue</p>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                {UNIFORM_CATEGORIES.map((c) => {
                  const selected = category === c.name;
                  return (
                    <button
                      key={c.name}
                      type="button"
                      onClick={() => handleSelectCategory(c.name)}
                      className={`p-4 rounded-2xl border-2 flex items-center gap-3 text-left transition active:scale-[0.97] ${
                        selected
                          ? 'border-slate-900 bg-slate-900 text-white shadow-sm'
                          : c.cardClass
                      }`}
                    >
                      <div className="shrink-0">{CATEGORY_ICON[c.name]}</div>
                      <span className="font-bold text-sm">{c.name}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* ============================================================== */}
          {/* CARD 3: CASH vs ONLINE (TWO BIG OPTIONS, INSTANT SLIDE)        */}
          {/* ============================================================== */}
          {currentStep === 'mode' && (
            <div key="step-mode" className={`space-y-4 ${slideAnimClass}`}>
              <div className="text-center">
                <h2 className="text-base font-black text-slate-900">Payment Mode</h2>
                <p className="text-xs text-slate-500">How was {trip.currency}{numAmount.toLocaleString()} paid?</p>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => handleSelectMode('online')}
                  className={`p-6 rounded-3xl border-2 flex flex-col items-center justify-center gap-2.5 transition active:scale-[0.97] ${
                    paymentMode === 'online'
                      ? 'border-emerald-500 bg-emerald-50 text-emerald-800 shadow-sm'
                      : 'border-emerald-200 bg-emerald-50/40 text-emerald-800 hover:border-emerald-400'
                  }`}
                >
                  <div className="w-12 h-12 rounded-2xl bg-emerald-600 text-white flex items-center justify-center shadow-md shadow-emerald-500/20">
                    <Smartphone className="w-6 h-6" />
                  </div>
                  <span className="font-black text-base">Online</span>
                  <span className="text-[11px] text-emerald-700 font-medium">UPI / Card</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleSelectMode('cash')}
                  className={`p-6 rounded-3xl border-2 flex flex-col items-center justify-center gap-2.5 transition active:scale-[0.97] ${
                    paymentMode === 'cash'
                      ? 'border-amber-500 bg-amber-50 text-amber-900 shadow-sm'
                      : 'border-amber-200 bg-amber-50/40 text-amber-900 hover:border-amber-400'
                  }`}
                >
                  <div className="w-12 h-12 rounded-2xl bg-amber-500 text-white flex items-center justify-center shadow-md shadow-amber-500/20">
                    <Banknote className="w-6 h-6" />
                  </div>
                  <span className="font-black text-base">Cash</span>
                  <span className="text-[11px] text-amber-800 font-medium">Physical cash</span>
                </button>
              </div>

              {/* Subtle optional Date picker */}
              <div className="flex items-center justify-center pt-1">
                <div className="inline-flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5">
                  <Calendar className="w-3.5 h-3.5 text-slate-400" />
                  <input
                    type="date"
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="bg-transparent text-xs font-semibold text-slate-700 focus:outline-none"
                  />
                </div>
              </div>
            </div>
          )}

          {/* ============================================================== */}
          {/* CARD 4 (HOST / POOL HOLDER ONLY): SELECT PAYER OR POOL         */}
          {/* ============================================================== */}
          {currentStep === 'payer' && (
            <div key="step-payer" className={`space-y-4 ${slideAnimClass}`}>
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-base font-black text-slate-900">Who Paid?</h3>
                  <p className="text-xs text-slate-500">
                    {isHost ? 'Tap any member or pool' : 'Pay personally or from your pool'}
                  </p>
                </div>
                {isHost && (
                  <span className="inline-flex items-center gap-1 text-[10px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200 px-2 py-0.5 rounded-full">
                    <Crown className="w-3 h-3" /> Host
                  </span>
                )}
              </div>

              {eligiblePools.length > 0 && (
                <div className="space-y-2">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-indigo-600">
                    Trip Pools
                  </div>
                  <div className="grid grid-cols-1 gap-2">
                    {eligiblePools.map((p) => {
                      const val = `pool:${p.poolId}`;
                      const selected = paidSelection === val;
                      return (
                        <button
                          key={p.poolId}
                          type="button"
                          onClick={() => handleSelectPayer(val)}
                          className={`flex items-center justify-between p-3 rounded-2xl border-2 text-left transition active:scale-[0.98] ${
                            selected
                              ? 'bg-indigo-50 border-indigo-500 shadow-xs'
                              : 'bg-white border-slate-200 hover:border-indigo-300'
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div className="w-8 h-8 rounded-xl bg-indigo-600 text-white flex items-center justify-center shrink-0">
                              <Wallet className="w-4 h-4" />
                            </div>
                            <div className="truncate">
                              <div className="font-bold text-sm text-slate-900 truncate">{p.poolName}</div>
                              <div className="text-[11px] text-slate-500 font-mono">
                                Holder: @{p.holderUsername}
                              </div>
                            </div>
                          </div>
                          <div className="text-right shrink-0">
                            <div className="text-xs font-black text-emerald-600">
                              {trip.currency}{p.remainingBalance.toLocaleString()} left
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="space-y-2">
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  {isHost ? 'Trip Members' : 'Your Account'}
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  {(isHost ? trip.members : trip.members.filter((m) => m.id === currentUser.id)).map((m) => {
                    const selected = paidSelection === m.id;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => handleSelectPayer(m.id)}
                        className={`flex items-center gap-2.5 p-3 rounded-2xl border-2 text-left transition active:scale-[0.98] ${
                          selected
                            ? 'bg-blue-50 border-blue-500 shadow-xs'
                            : 'bg-white border-slate-200 hover:border-slate-300'
                        }`}
                      >
                        <div
                          className="w-7 h-7 rounded-full flex items-center justify-center text-white text-xs font-bold shrink-0"
                          style={{ backgroundColor: m.color || '#3b82f6' }}
                        >
                          {(m.username || m.name).charAt(0).toUpperCase()}
                        </div>
                        <div className="min-w-0">
                          <div className="font-mono font-bold text-xs text-slate-900 truncate">
                            {m.id === currentUser.id ? 'You' : `@${m.username || m.name}`}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* ============================================================== */}
          {/* FINAL CARD: EQUAL / CUSTOM SPLIT + 2-COLUMN COLORED CARDS      */}
          {/* ============================================================== */}
          {currentStep === 'split' && (
            <div key="step-split" className={`space-y-4 ${slideAnimClass}`}>
              {/* Summary Strip */}
              <div className="flex items-center justify-between bg-slate-900 text-white px-4 py-2.5 rounded-2xl text-xs">
                <div className="truncate pr-2">
                  <span className="font-semibold">{title}</span>
                  <span className="text-slate-400 ml-1.5">• {category}</span>
                </div>
                <span className="font-black text-base shrink-0">
                  {trip.currency}{numAmount.toLocaleString()}
                </span>
              </div>

              {selectedPool && numAmount > selectedPool.remainingBalance && (
                <p className="text-[11px] text-amber-700 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
                  Pool has {trip.currency}{Math.max(0, selectedPool.remainingBalance).toLocaleString()} left; extra will be credited to @{selectedPool.holderUsername}.
                </p>
              )}

              {/* Equal vs Custom Split Switcher */}
              <div className="grid grid-cols-2 gap-1.5 bg-slate-100 p-1 rounded-2xl">
                <button
                  type="button"
                  onClick={() => setSplitMode('equal')}
                  className={`py-2 rounded-xl text-xs font-bold transition ${
                    splitMode === 'equal'
                      ? 'bg-white text-blue-700 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Equal Split
                </button>
                <button
                  type="button"
                  onClick={() => setSplitMode('custom')}
                  className={`py-2 rounded-xl text-xs font-bold transition ${
                    splitMode === 'custom'
                      ? 'bg-white text-indigo-700 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Custom Split
                </button>
              </div>

              {/* Mode Header Helper */}
              {splitMode === 'equal' ? (
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-500 flex items-center gap-1 font-medium">
                    <Users className="w-3.5 h-3.5" />
                    {splitCount} selected • {trip.currency}{perPersonEqual}/each
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={selectAllEqual}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition ${
                        splitCount === trip.members.length
                          ? 'bg-blue-600 text-white'
                          : 'bg-blue-50 text-blue-700 hover:bg-blue-100'
                      }`}
                    >
                      All
                    </button>
                    <button
                      type="button"
                      onClick={selectOnlyPayerEqual}
                      className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-slate-100 text-slate-600 hover:bg-slate-200 transition"
                    >
                      Only Payer
                    </button>
                  </div>
                </div>
              ) : (
                <div
                  className={`p-3 rounded-2xl border text-xs flex items-center justify-between gap-2 ${
                    Math.abs(customRemaining) <= 0.05
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                      : customRemaining > 0
                      ? 'bg-blue-50 border-blue-200 text-blue-800'
                      : 'bg-rose-50 border-rose-200 text-rose-800'
                  }`}
                >
                  <div className="font-bold">
                    {Math.abs(customRemaining) <= 0.05
                      ? `✓ All ${trip.currency}${numAmount.toLocaleString()} assigned`
                      : customRemaining > 0
                      ? `${trip.currency}${customRemaining.toLocaleString()} left of ${trip.currency}${numAmount.toLocaleString()}`
                      : `${trip.currency}${Math.abs(customRemaining).toLocaleString()} over total!`}
                  </div>
                  <button
                    type="button"
                    onClick={prefillCustomEqually}
                    className="text-[11px] font-bold underline shrink-0"
                  >
                    Fill Equal
                  </button>
                </div>
              )}

              {/* 2-Column Colored Person Cards */}
              <div className="grid grid-cols-2 gap-2.5 max-h-56 overflow-y-auto p-0.5">
                {trip.members.map((m) => {
                  const color = m.color || '#3b82f6';

                  if (splitMode === 'equal') {
                    const isSelected = splitBetween.includes(m.id);
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => toggleMemberInEqualSplit(m.id)}
                        style={
                          isSelected
                            ? { borderColor: color, backgroundColor: `${color}12` }
                            : undefined
                        }
                        className={`flex flex-col justify-between gap-2 p-3 rounded-2xl border-2 text-left transition active:scale-97 ${
                          isSelected
                            ? 'shadow-2xs'
                            : 'bg-white border-slate-200 opacity-60 hover:opacity-90'
                        }`}
                      >
                        <div className="flex items-center justify-between w-full">
                          <div
                            className="w-6 h-6 rounded-full flex items-center justify-center text-white text-[10px] font-bold shrink-0"
                            style={{ backgroundColor: color }}
                          >
                            {isSelected ? <Check className="w-3.5 h-3.5" /> : (m.username || m.name).charAt(0).toUpperCase()}
                          </div>
                          {isSelected && (
                            <span className="text-xs font-black text-slate-900">
                              {trip.currency}{perPersonEqual}
                            </span>
                          )}
                        </div>
                        <div className="font-mono font-bold text-xs text-slate-900 truncate">
                          {m.id === currentUser.id ? 'You' : `@${m.username || m.name}`}
                        </div>
                      </button>
                    );
                  }

                  const rawVal = customAmounts[m.id] || '';
                  const numVal = parseFloat(rawVal) || 0;
                  const active = numVal > 0;

                  return (
                    <div
                      key={m.id}
                      onClick={() => inputRefs.current[m.id]?.focus()}
                      style={
                        active
                          ? { borderColor: color, backgroundColor: `${color}12` }
                          : undefined
                      }
                      className={`flex flex-col gap-2 p-3 rounded-2xl border-2 cursor-text transition ${
                        active ? 'shadow-2xs' : 'bg-white border-slate-200 hover:border-slate-300'
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <div
                          className="w-5 h-5 rounded-full flex items-center justify-center text-white text-[9px] font-bold shrink-0"
                          style={{ backgroundColor: color }}
                        >
                          {(m.username || m.name).charAt(0).toUpperCase()}
                        </div>
                        <span className="font-mono font-bold text-xs text-slate-900 truncate">
                          {m.id === currentUser.id ? 'You' : `@${m.username || m.name}`}
                        </span>
                      </div>

                      <div className="flex items-center gap-1 bg-white/90 border border-slate-200 rounded-xl px-2.5 py-1.5">
                        <span className="text-xs font-bold text-slate-400">{trip.currency}</span>
                        <input
                          ref={(el) => {
                            inputRefs.current[m.id] = el;
                          }}
                          type="number"
                          step="0.01"
                          min="0"
                          placeholder="0"
                          value={rawVal}
                          onChange={(e) =>
                            setCustomAmounts({
                              ...customAmounts,
                              [m.id]: e.target.value,
                            })
                          }
                          className="w-full bg-transparent text-sm font-black text-slate-900 focus:outline-none placeholder-slate-300"
                        />
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Optional short remark */}
              <div>
                <input
                  type="text"
                  placeholder="Optional remark..."
                  value={remarks}
                  onChange={(e) => setRemarks(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2 text-xs text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500 placeholder-slate-400"
                />
              </div>

              {/* Save Button */}
              <button
                type="submit"
                disabled={submitting || !isCustomValid}
                className="w-full bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 disabled:from-slate-300 disabled:to-slate-300 text-white font-bold py-3.5 rounded-2xl text-sm shadow-md shadow-blue-500/20 active:scale-98 transition"
              >
                {submitting
                  ? 'Saving...'
                  : editingExpense
                  ? `Update Expense • ${trip.currency}${numAmount.toLocaleString()}`
                  : `Save Expense • ${trip.currency}${numAmount.toLocaleString()}`}
              </button>
            </div>
          )}
        </form>
      </div>
    </div>
  );
}
