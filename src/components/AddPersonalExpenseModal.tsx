'use client';

import React, { useState, useEffect, useRef } from 'react';
import { Trip } from '@/types';
import { UNIFORM_CATEGORIES } from '@/lib/categories';
import { X, Banknote, Smartphone, Calendar, Lock } from 'lucide-react';

interface AddPersonalExpenseModalProps {
  trip: Trip;
  isOpen: boolean;
  onClose: () => void;
  onAddPersonalExpense: (data: {
    title: string;
    amount: number;
    paymentMode: 'cash' | 'online';
    category: string;
    notes?: string;
    date: string;
  }) => Promise<void>;
}

export default function AddPersonalExpenseModal({
  trip,
  isOpen,
  onClose,
  onAddPersonalExpense,
}: AddPersonalExpenseModalProps) {
  const [amount, setAmount] = useState('');
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<string>(UNIFORM_CATEGORIES[0].name);
  const [paymentMode, setPaymentMode] = useState<'cash' | 'online'>('online');
  const [date, setDate] = useState(new Date().toISOString().split('T')[0]);
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const amountRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setAmount('');
    setTitle('');
    setCategory(UNIFORM_CATEGORIES[0].name);
    setPaymentMode('online');
    setDate(new Date().toISOString().split('T')[0]);
    setNotes('');
    setTimeout(() => amountRef.current?.focus(), 60);
  }, [isOpen]);

  if (!isOpen) return null;

  const numAmount = parseFloat(amount) || 0;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (numAmount <= 0 || !title.trim()) {
      alert('Please enter an amount and description.');
      return;
    }

    setSubmitting(true);
    try {
      await onAddPersonalExpense({
        title: title.trim(),
        amount: numAmount,
        paymentMode,
        category,
        notes: notes.trim(),
        date,
      });
      onClose();
    } catch (err: any) {
      alert(err.message || 'Failed to save personal spend');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/65 backdrop-blur-xs animate-in fade-in">
      <div className="bg-white rounded-3xl max-w-md w-full max-h-[88vh] overflow-hidden shadow-2xl border border-slate-200 flex flex-col">
        {/* Minimal Cross Button */}
        <div className="px-4 pt-3 pb-0 flex items-center justify-between bg-white">
          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-500 bg-slate-100 px-2.5 py-1 rounded-full">
            <Lock className="w-3 h-3 text-slate-400" /> Personal Spend (Only You)
          </span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-full transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto px-5 pb-5 pt-3 space-y-4">
          {/* Amount Input */}
          <div className="bg-slate-900 rounded-3xl p-5 text-white text-center shadow-sm">
            <div className="text-[11px] font-bold uppercase tracking-widest text-slate-400 mb-1">
              Personal Amount
            </div>
            <div className="flex items-center justify-center gap-1">
              <span className="text-3xl font-black text-slate-400">{trip.currency}</span>
              <input
                ref={amountRef}
                type="number"
                step="0.01"
                min="0.1"
                placeholder="0"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                required
                className="w-44 text-center text-5xl font-black text-white bg-transparent focus:outline-none placeholder-slate-600"
              />
            </div>
            <div className="text-[11px] text-slate-400 mt-2">
              Not shown to others • Does not change group settlements
            </div>
          </div>

          {/* Description */}
          <div>
            <input
              type="text"
              placeholder="What did you buy? (e.g. Souvenir, Coffee, Metro)"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              required
              className="w-full bg-slate-50 border border-slate-200 rounded-2xl px-4 py-3 text-sm text-slate-900 font-semibold focus:outline-none focus:ring-2 focus:ring-blue-500 placeholder-slate-400"
            />
          </div>

          {/* Category Chips */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
            {UNIFORM_CATEGORIES.map((c) => {
              const active = category === c.name;
              return (
                <button
                  key={c.name}
                  type="button"
                  onClick={() => setCategory(c.name)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold border whitespace-nowrap transition ${
                    active
                      ? 'bg-slate-900 text-white border-slate-900 shadow-xs'
                      : `${c.badgeClass} hover:opacity-85`
                  }`}
                >
                  {c.name}
                </button>
              );
            })}
          </div>

          {/* Optional Note */}
          <div>
            <input
              type="text"
              placeholder="Note (optional)"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full bg-slate-50/70 border border-slate-200/80 rounded-xl px-3.5 py-2 text-xs text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500 placeholder-slate-400"
            />
          </div>

          {/* Bottom Left: UPI <-> Cash Toggle | Bottom Right: Date */}
          <div className="flex items-center justify-between gap-3 pt-1">
            <button
              type="button"
              onClick={() => setPaymentMode(paymentMode === 'online' ? 'cash' : 'online')}
              className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold border transition active:scale-95 ${
                paymentMode === 'online'
                  ? 'bg-emerald-50 border-emerald-300 text-emerald-700'
                  : 'bg-amber-50 border-amber-300 text-amber-800'
              }`}
            >
              {paymentMode === 'online' ? (
                <>
                  <Smartphone className="w-3.5 h-3.5" />
                  <span>Online / UPI</span>
                </>
              ) : (
                <>
                  <Banknote className="w-3.5 h-3.5" />
                  <span>Cash</span>
                </>
              )}
            </button>

            <div className="inline-flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1.5">
              <Calendar className="w-3.5 h-3.5 text-slate-400" />
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="bg-transparent text-xs font-semibold text-slate-700 focus:outline-none"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting || numAmount <= 0 || !title.trim()}
            className="w-full bg-slate-900 hover:bg-slate-800 disabled:bg-slate-200 disabled:text-slate-400 text-white font-bold py-3.5 rounded-2xl text-sm shadow-md transition active:scale-98"
          >
            {submitting
              ? 'Saving...'
              : `Save Personal Spend • ${trip.currency}${numAmount.toLocaleString()}`}
          </button>
        </form>
      </div>
    </div>
  );
}
