'use client';

import React, { useState, useEffect } from 'react';
import { Trip, UserProfile, PoolSummary } from '@/types';
import { X, Wallet, Plus, Trash2, Banknote, Smartphone } from 'lucide-react';

interface PoolModalProps {
  trip: Trip;
  currentUser: UserProfile;
  isOpen: boolean;
  targetPool?: PoolSummary | null; // if provided, adds a deposit to that pool; otherwise creates a new pool
  onClose: () => void;
  onCreatePool: (data: {
    name: string;
    holderId: string;
    contributions: {
      contributorId: string;
      amount: number;
      paymentMode: 'cash' | 'online';
    }[];
  }) => Promise<void>;
  onAddDeposit: (
    poolId: string,
    data: {
      contributorId: string;
      amount: number;
      paymentMode: 'cash' | 'online';
      notes?: string;
    }
  ) => Promise<void>;
}

export default function PoolModal({
  trip,
  currentUser,
  isOpen,
  targetPool,
  onClose,
  onCreatePool,
  onAddDeposit,
}: PoolModalProps) {
  const [poolName, setPoolName] = useState('Cash Pool');
  const [holderId, setHolderId] = useState(currentUser.id);
  const [rows, setRows] = useState<
    { contributorId: string; amount: string; paymentMode: 'cash' | 'online' }[]
  >([{ contributorId: currentUser.id, amount: '', paymentMode: 'cash' }]);

  // For single deposit mode
  const [depositContributor, setDepositContributor] = useState(currentUser.id);
  const [depositAmount, setDepositAmount] = useState('');
  const [depositMode, setDepositMode] = useState<'cash' | 'online'>('cash');
  const [depositNotes, setDepositNotes] = useState('');

  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    if (targetPool) {
      setDepositContributor(currentUser.id);
      setDepositAmount('');
      setDepositMode('cash');
      setDepositNotes('');
    } else {
      setPoolName('Cash Pool');
      setHolderId(currentUser.id);
      setRows([{ contributorId: currentUser.id, amount: '', paymentMode: 'cash' }]);
    }
  }, [isOpen, targetPool, currentUser.id]);

  if (!isOpen) return null;

  const addRow = () => {
    const used = new Set(rows.map((r) => r.contributorId));
    const nextMember = trip.members.find((m) => !used.has(m.id)) || trip.members[0];
    setRows([
      ...rows,
      { contributorId: nextMember?.id || currentUser.id, amount: '', paymentMode: 'cash' },
    ]);
  };

  const removeRow = (index: number) => {
    if (rows.length <= 1) return;
    setRows(rows.filter((_, idx) => idx !== index));
  };

  const updateRow = (
    index: number,
    patch: Partial<{ contributorId: string; amount: string; paymentMode: 'cash' | 'online' }>
  ) => {
    setRows(rows.map((r, idx) => (idx === index ? { ...r, ...patch } : r)));
  };

  const totalInitialPool = rows.reduce((acc, r) => acc + (parseFloat(r.amount) || 0), 0);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      if (targetPool) {
        const num = parseFloat(depositAmount);
        if (!depositContributor || isNaN(num) || num <= 0) {
          alert('Please select a person and enter a valid amount.');
          return;
        }
        await onAddDeposit(targetPool.poolId, {
          contributorId: depositContributor,
          amount: num,
          paymentMode: depositMode,
          notes: depositNotes,
        });
      } else {
        if (!poolName.trim() || !holderId) {
          alert('Please enter a pool name and select the pool holder.');
          return;
        }
        const validContributions = rows
          .map((r) => ({
            contributorId: r.contributorId,
            amount: parseFloat(r.amount) || 0,
            paymentMode: r.paymentMode,
          }))
          .filter((c) => c.contributorId && c.amount > 0);

        await onCreatePool({
          name: poolName.trim(),
          holderId,
          contributions: validContributions,
        });
      }
      onClose();
    } catch (err: any) {
      alert(err.message || 'Failed to save pool');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in">
      <div className="bg-white rounded-3xl max-w-lg w-full max-h-[90vh] overflow-y-auto shadow-2xl border border-slate-200">
        <div className="sticky top-0 bg-white/95 backdrop-blur-xs px-6 py-4 border-b border-slate-100 flex items-center justify-between z-10">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
              <Wallet className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">
                {targetPool ? `Add Deposit to ${targetPool.poolName}` : 'Create Trip Pool'}
              </h2>
              <p className="text-xs text-slate-500">
                {targetPool
                  ? `Pool holder: @${targetPool.holderUsername}`
                  : 'Track pooled money held by one person to spend for the group'}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-full transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {targetPool ? (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                    Person (Who Contributed) *
                  </label>
                  <select
                    value={depositContributor}
                    onChange={(e) => setDepositContributor(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-sm text-slate-800 font-medium focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    {trip.members.map((m) => (
                      <option key={m.id} value={m.id}>
                        @{m.username || m.name}{m.id === currentUser.id ? ' (You)' : ''}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                    Amount ({trip.currency}) *
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="1"
                    required
                    placeholder="e.g. 800"
                    value={depositAmount}
                    onChange={(e) => setDepositAmount(e.target.value)}
                    autoFocus
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-sm text-slate-900 font-bold focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                  Mode
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setDepositMode('cash')}
                    className={`flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl text-xs font-bold border transition ${
                      depositMode === 'cash'
                        ? 'bg-amber-50 border-amber-500 text-amber-700'
                        : 'border-slate-200 text-slate-600'
                    }`}
                  >
                    <Banknote className="w-3.5 h-3.5" /> Cash
                  </button>
                  <button
                    type="button"
                    onClick={() => setDepositMode('online')}
                    className={`flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl text-xs font-bold border transition ${
                      depositMode === 'online'
                        ? 'bg-emerald-50 border-emerald-500 text-emerald-700'
                        : 'border-slate-200 text-slate-600'
                    }`}
                  >
                    <Smartphone className="w-3.5 h-3.5" /> Online / UPI
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                  Notes (Optional)
                </label>
                <input
                  type="text"
                  placeholder="e.g. Handed cash before dinner"
                  value={depositNotes}
                  onChange={(e) => setDepositNotes(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </>
          ) : (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                    Pool Name *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Cash Pool, Food Kitty"
                    value={poolName}
                    onChange={(e) => setPoolName(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-sm text-slate-900 font-semibold focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                    Pool Holder (Keeps Money) *
                  </label>
                  <select
                    value={holderId}
                    onChange={(e) => setHolderId(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-sm text-slate-900 font-bold focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    {trip.members.map((m) => (
                      <option key={m.id} value={m.id}>
                        @{m.username || m.name}{m.id === currentUser.id ? ' (You)' : ''}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-2">
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider">
                    Pool Contributions (Amount &amp; Person)
                  </label>
                  <button
                    type="button"
                    onClick={addRow}
                    className="inline-flex items-center gap-1 text-xs font-bold text-blue-600 hover:text-blue-700"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add Person
                  </button>
                </div>

                <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                  {rows.map((row, idx) => (
                    <div key={idx} className="flex items-center gap-2">
                      <select
                        value={row.contributorId}
                        onChange={(e) => updateRow(idx, { contributorId: e.target.value })}
                        className="flex-1 min-w-0 bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-2 text-xs text-slate-800 font-medium focus:outline-none focus:ring-2 focus:ring-blue-500"
                      >
                        {trip.members.map((m) => (
                          <option key={m.id} value={m.id}>
                            @{m.username || m.name}{m.id === currentUser.id ? ' (You)' : ''}
                          </option>
                        ))}
                      </select>

                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        placeholder="Amount"
                        value={row.amount}
                        onChange={(e) => updateRow(idx, { amount: e.target.value })}
                        className="w-24 bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-2 text-xs text-slate-900 font-bold focus:outline-none focus:ring-2 focus:ring-blue-500"
                      />

                      <button
                        type="button"
                        onClick={() =>
                          updateRow(idx, {
                            paymentMode: row.paymentMode === 'cash' ? 'online' : 'cash',
                          })
                        }
                        title="Toggle Cash / Online"
                        className={`px-2 py-2 rounded-xl text-[11px] font-bold border shrink-0 ${
                          row.paymentMode === 'cash'
                            ? 'bg-amber-50 border-amber-300 text-amber-800'
                            : 'bg-emerald-50 border-emerald-300 text-emerald-800'
                        }`}
                      >
                        {row.paymentMode === 'cash' ? 'Cash' : 'UPI'}
                      </button>

                      {rows.length > 1 && (
                        <button
                          type="button"
                          onClick={() => removeRow(idx)}
                          className="p-1.5 text-slate-400 hover:text-rose-600 rounded-lg"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>

                {totalInitialPool > 0 && (
                  <div className="mt-3 p-2.5 bg-indigo-50 border border-indigo-200 rounded-xl text-xs font-bold text-indigo-900 flex items-center justify-between">
                    <span>Total Starting Pool</span>
                    <span>
                      {trip.currency}{totalInitialPool.toLocaleString()}
                    </span>
                  </div>
                )}
              </div>
            </>
          )}

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-xl transition"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="bg-blue-600 hover:bg-blue-700 text-white font-bold px-5 py-2.5 rounded-xl text-xs shadow-md shadow-blue-500/20 active:scale-95 transition"
            >
              {submitting ? 'Saving...' : targetPool ? 'Add to Pool' : 'Create Pool'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
