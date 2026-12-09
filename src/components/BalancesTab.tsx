'use client';

import React, { useState } from 'react';
import { Trip, MemberBalance, SimplifiedDebt, UserProfile, PoolSummary } from '@/types';
import {
  ArrowRight,
  CheckCircle2,
  TrendingUp,
  TrendingDown,
  Scale,
  HandCoins,
  Wallet,
  Plus,
  Trash2,
  Smartphone,
  Send,
  ShieldCheck,
  ChevronDown,
} from 'lucide-react';

interface BalancesTabProps {
  trip: Trip;
  memberBalances: MemberBalance[];
  debts: SimplifiedDebt[];
  poolSummaries?: PoolSummary[];
  currentUser: UserProfile;
  onQuickSettle: (fromId: string, toId: string, amount: number) => void;
  onPayViaUpi?: (debt: SimplifiedDebt) => void;
  onRequestPay?: (debt: SimplifiedDebt) => Promise<void>;
  onDirectConfirmSettled?: (debt: SimplifiedDebt) => Promise<void>;
  onOpenCreatePool?: () => void;
  onOpenAddDeposit?: (pool: PoolSummary) => void;
  onDeletePool?: (poolId: string) => Promise<void>;
}

export default function BalancesTab({
  trip,
  memberBalances,
  debts,
  poolSummaries = [],
  currentUser,
  onQuickSettle,
  onPayViaUpi,
  onRequestPay,
  onDirectConfirmSettled,
  onOpenCreatePool,
  onOpenAddDeposit,
  onDeletePool,
}: BalancesTabProps) {
  const [confirmDebtKey, setConfirmDebtKey] = useState<string | null>(null);
  const [busyDebtKey, setBusyDebtKey] = useState<string | null>(null);
  const [expandedDebtKey, setExpandedDebtKey] = useState<string | null>(null);
  // Find current logged-in user's balance
  const myBalance = memberBalances.find((b) => b.memberId === currentUser.id);

  return (
    <div className="space-y-6 pb-20">
      {/* Current User's Personal Status Banner */}
      {myBalance && (
        <div
          className={`p-5 rounded-2xl border shadow-xs transition ${
            myBalance.netBalance > 0.01
              ? 'bg-gradient-to-r from-emerald-500/10 via-emerald-500/5 to-transparent border-emerald-200'
              : myBalance.netBalance < -0.01
              ? 'bg-gradient-to-r from-rose-500/10 via-rose-500/5 to-transparent border-rose-200'
              : 'bg-gradient-to-r from-slate-500/10 via-slate-500/5 to-transparent border-slate-200'
          }`}
        >
          <div className="flex items-center justify-between gap-4">
            <div>
              <div className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-1">
                Your Personal Net Position
              </div>
              <h2 className="text-xl sm:text-2xl font-black text-slate-900">
                {myBalance.netBalance > 0.01 ? (
                  <span className="text-emerald-600 flex items-center gap-1.5">
                    <TrendingUp className="w-6 h-6 shrink-0" />
                    You are owed {trip.currency}{Math.abs(myBalance.netBalance).toLocaleString()}
                  </span>
                ) : myBalance.netBalance < -0.01 ? (
                  <span className="text-rose-600 flex items-center gap-1.5">
                    <TrendingDown className="w-6 h-6 shrink-0" />
                    You owe {trip.currency}{Math.abs(myBalance.netBalance).toLocaleString()}
                  </span>
                ) : (
                  <span className="text-slate-700 flex items-center gap-1.5">
                    <CheckCircle2 className="w-6 h-6 text-emerald-500" />
                    You are all settled up!
                  </span>
                )}
              </h2>
            </div>

            <div className="text-right text-xs text-slate-500">
              <div>
                Total paid: <span className="font-semibold text-slate-800">{trip.currency}{myBalance.totalPaid.toLocaleString()}</span>
              </div>
              <div>
                Your fair share: <span className="font-semibold text-slate-800">{trip.currency}{myBalance.totalShare.toLocaleString()}</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Direct Payments (pairwise debts between members) */}
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-2xs p-5">
        <div className="flex items-center justify-between gap-2 mb-4">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center">
              <Scale className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-bold text-slate-900 text-base">Direct Payments Needed</h3>
              <p className="text-xs text-slate-500">
                Who owes whom, based on the expenses you actually shared. Tap a transfer to see
                the expenses behind it.
              </p>
            </div>
          </div>

          <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-slate-100 text-slate-600 whitespace-nowrap shrink-0">
            {debts.length} {debts.length === 1 ? 'transfer' : 'transfers'}
          </span>
        </div>

        {debts.length === 0 ? (
          <div className="text-center py-8 text-slate-500">
            <CheckCircle2 className="w-10 h-10 text-emerald-500 mx-auto mb-2" />
            <p className="font-semibold text-slate-800">Everyone is square!</p>
            <p className="text-xs">No pending debts between any members in this trip.</p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {debts.map((debt, idx) => {
              const isSenderMe = currentUser.id === debt.fromMemberId;
              const isRecipientMe = currentUser.id === debt.toMemberId;
              const isInvolved = isSenderMe || isRecipientMe;

              const debtKey = `${debt.fromMemberId}->${debt.toMemberId}`;
              const isExpanded = expandedDebtKey === debtKey;

              return (
                <div key={idx} className="py-3.5 first:pt-1 last:pb-1">
                  <button
                    type="button"
                    onClick={() => setExpandedDebtKey(isExpanded ? null : debtKey)}
                    aria-expanded={isExpanded}
                    className="w-full flex items-center justify-between gap-3 text-left cursor-pointer rounded-lg"
                  >
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-bold text-slate-900 text-sm">
                        {isSenderMe ? (
                          <span className="text-blue-600">You</span>
                        ) : (
                          <span className="font-mono">@{debt.fromUsername || debt.fromMemberName}</span>
                        )}
                      </span>

                      <div className="flex items-center gap-1 text-slate-400">
                        <span className="text-[11px] font-medium text-slate-500">pays</span>
                        <ArrowRight className="w-3.5 h-3.5 text-slate-400" />
                      </div>

                      <span className="font-bold text-slate-900 text-sm">
                        {isRecipientMe ? (
                          <span className="text-blue-600">You</span>
                        ) : (
                          <span className="font-mono">@{debt.toUsername || debt.toMemberName}</span>
                        )}
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="font-extrabold text-base text-slate-900">
                        {trip.currency}{debt.amount.toLocaleString()}
                      </span>
                      <ChevronDown
                        className={`w-4 h-4 text-slate-400 transition-transform ${
                          isExpanded ? 'rotate-180' : ''
                        }`}
                      />
                    </div>
                  </button>

                  {isExpanded && (
                    <div className="mt-2 rounded-xl bg-slate-50 border border-slate-100 p-3 space-y-1.5">
                      <div className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                        Expenses behind this
                      </div>
                      {debt.expenseDetails && debt.expenseDetails.length > 0 ? (
                        debt.expenseDetails.map((detail, detailIdx) => (
                          <div
                            key={detailIdx}
                            className="flex items-center justify-between gap-3 text-xs"
                          >
                            <span className="text-slate-600 font-medium">{detail.title}</span>
                            <span className="font-semibold text-slate-900 whitespace-nowrap">
                              {trip.currency}{detail.amount.toLocaleString()}
                            </span>
                          </div>
                        ))
                      ) : (
                        <p className="text-xs text-slate-400">No expense details available.</p>
                      )}
                      {!!debt.offsetAmount && debt.offsetAmount > 0.01 && (
                        <p className="text-[11px] text-slate-400 pt-1 border-t border-slate-200/70">
                          After {trip.currency}{debt.offsetAmount.toLocaleString()} already offset
                          from expenses or payments going the other way.
                        </p>
                      )}
                    </div>
                  )}

                  {isInvolved && (
                  <div className="mt-2.5 flex flex-col sm:flex-row sm:items-center justify-end gap-2.5">
                    {(() => {
                      const isConfirming = confirmDebtKey === debtKey;
                      const isBusy = busyDebtKey === debtKey;

                      if (isSenderMe) {
                        return (
                          <div className="flex items-center gap-2 flex-wrap justify-end">
                            {onPayViaUpi && (
                              <button
                                type="button"
                                onClick={() => onPayViaUpi(debt)}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-xl bg-blue-600 hover:bg-blue-700 text-white shadow-xs transition cursor-pointer"
                              >
                                <Smartphone className="w-3.5 h-3.5" />
                                <span>Pay Now</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => onQuickSettle(debt.fromMemberId, debt.toMemberId, debt.amount)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 transition cursor-pointer"
                            >
                              <HandCoins className="w-3.5 h-3.5" />
                              <span>Send Approval</span>
                            </button>
                          </div>
                        );
                      }

                      // isRecipientMe: someone owes me
                      if (isConfirming) {
                        return (
                          <div className="flex items-center gap-1.5 flex-wrap justify-end bg-emerald-50 border border-emerald-200 rounded-xl px-2.5 py-1">
                            <span className="text-[11px] font-bold text-emerald-900 mr-1">
                              Received {trip.currency}{debt.amount.toLocaleString()}?
                            </span>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={async () => {
                                if (!onDirectConfirmSettled) return;
                                setBusyDebtKey(debtKey);
                                try {
                                  await onDirectConfirmSettled(debt);
                                  setConfirmDebtKey(null);
                                } finally {
                                  setBusyDebtKey(null);
                                }
                              }}
                              className="px-2.5 py-1 text-[11px] font-bold rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white transition disabled:opacity-60 cursor-pointer"
                            >
                              {isBusy ? 'Settling...' : 'Yes, Settled'}
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => setConfirmDebtKey(null)}
                              className="px-2 py-1 text-[11px] font-semibold rounded-lg bg-white hover:bg-slate-100 text-slate-600 border border-slate-200 transition cursor-pointer"
                            >
                              Cancel
                            </button>
                          </div>
                        );
                      }

                      return (
                        <div className="flex items-center gap-2 flex-wrap justify-end">
                          {onRequestPay && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={async () => {
                                setBusyDebtKey(debtKey);
                                try {
                                  await onRequestPay(debt);
                                } finally {
                                  setBusyDebtKey(null);
                                }
                              }}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 transition disabled:opacity-60 cursor-pointer"
                            >
                              <Send className="w-3.5 h-3.5" />
                              <span>{isBusy ? 'Sending...' : 'Request Pay'}</span>
                            </button>
                          )}
                          {onDirectConfirmSettled ? (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => setConfirmDebtKey(debtKey)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs transition disabled:opacity-60 cursor-pointer"
                            >
                              <ShieldCheck className="w-3.5 h-3.5" />
                              <span>Confirm Settled</span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => onQuickSettle(debt.fromMemberId, debt.toMemberId, debt.amount)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 transition"
                            >
                              <HandCoins className="w-3.5 h-3.5" />
                              <span>Record Pay</span>
                            </button>
                          )}
                        </div>
                      );
                    })()}
                  </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Individual Net Balances Breakdown */}
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-2xs p-5">
        <h3 className="font-bold text-slate-900 text-base mb-1">All Member Standings</h3>
        <p className="text-xs text-slate-500 mb-4">
          Detailed breakdown of total spent, consumption share, and net balance
        </p>

        <div className="space-y-3">
          {memberBalances.map((m) => {
            const isMe = currentUser.id === m.memberId;

            return (
              <div
                key={m.memberId}
                className={`p-3.5 rounded-xl border transition ${
                  isMe ? 'border-blue-300 bg-blue-50/30' : 'border-slate-100 bg-slate-50/50'
                }`}
              >
                <div className="flex items-center justify-between gap-3 mb-2">
                  <div className="flex items-center gap-2.5">
                    <div
                      className="w-7 h-7 rounded-full flex items-center justify-center text-white text-xs font-bold shrink-0"
                      style={{ backgroundColor: m.memberColor || '#3b82f6' }}
                    >
                      {(m.username || m.memberName).charAt(0).toUpperCase()}
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="font-bold font-mono text-slate-900 text-sm">
                        @{m.username || m.memberName}
                      </span>
                      {isMe && <span className="text-blue-600 text-xs font-semibold">(You)</span>}
                    </div>
                  </div>

                  <div className="text-right">
                    {m.netBalance > 0.01 ? (
                      <span className="font-extrabold text-sm text-emerald-600 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-lg">
                        +{trip.currency}{m.netBalance.toLocaleString()}
                      </span>
                    ) : m.netBalance < -0.01 ? (
                      <span className="font-extrabold text-sm text-rose-600 bg-rose-50 border border-rose-200 px-2.5 py-1 rounded-lg">
                        -{trip.currency}{Math.abs(m.netBalance).toLocaleString()}
                      </span>
                    ) : (
                      <span className="font-semibold text-xs text-slate-500 bg-slate-100 px-2.5 py-1 rounded-lg">
                        Settled
                      </span>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] text-slate-500 pt-2 border-t border-slate-200/60">
                  <div>
                    Paid for trip: <strong className="text-slate-700">{trip.currency}{m.totalPaid.toLocaleString()}</strong>
                  </div>
                  <div>
                    Fair share: <strong className="text-slate-700">{trip.currency}{m.totalShare.toLocaleString()}</strong>
                  </div>
                  <div>
                    Settlements paid: <strong className="text-slate-700">{trip.currency}{m.settlementsPaid.toLocaleString()}</strong>
                  </div>
                  <div>
                    Settlements received: <strong className="text-slate-700">{trip.currency}{m.settlementsReceived.toLocaleString()}</strong>
                  </div>
                </div>
                {Math.abs(m.poolCashHeld) > 0.01 && (
                  <div className="mt-2 text-[11px] text-indigo-700 bg-indigo-50 border border-indigo-200/70 rounded-lg px-2.5 py-1 inline-block font-medium">
                    {m.poolCashHeld > 0
                      ? `Holding ${trip.currency}${m.poolCashHeld.toLocaleString()} unspent pool balance`
                      : `Covered ${trip.currency}${Math.abs(m.poolCashHeld).toLocaleString()} pool overspend`}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Trip Pools (Shared Cash / Wallet held by a Pool Holder) */}
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-2xs p-5">
        <div className="flex items-center justify-between gap-2 mb-3">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center">
              <Wallet className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-bold text-slate-900 text-base">Trip Pools</h3>
              <p className="text-xs text-slate-500">
                Pooled money held by one person to spend for the group
              </p>
            </div>
          </div>

          {onOpenCreatePool && (
            <button
              onClick={onOpenCreatePool}
              className="inline-flex items-center gap-1 text-xs font-bold bg-slate-900 hover:bg-slate-800 text-white px-3 py-1.5 rounded-xl transition whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" /> New Pool
            </button>
          )}
        </div>

        {poolSummaries.length === 0 ? (
          <p className="text-xs text-slate-400 py-2">
            No active pools. Tap <strong>+ New Pool</strong> if friends gave cash/UPI to one person to hold and spend.
          </p>
        ) : (
          <div className="space-y-3 mt-3">
            {poolSummaries.map((pool) => {
              const isHolderMe = pool.holderId === currentUser.id;
              const spentPct =
                pool.totalDeposited > 0
                  ? Math.min(100, Math.round((pool.totalSpent / pool.totalDeposited) * 100))
                  : 0;

              return (
                <div
                  key={pool.poolId}
                  className="p-4 rounded-2xl border border-slate-200/90 bg-slate-50/70 space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="font-bold text-slate-900 text-sm flex items-center gap-2 flex-wrap">
                        <span>{pool.poolName}</span>
                        <span className="text-[11px] font-medium text-slate-600 bg-white border border-slate-200 px-2 py-0.5 rounded-full">
                          Holder:{' '}
                          <strong className={isHolderMe ? 'text-blue-600' : 'font-mono text-slate-900'}>
                            {isHolderMe ? 'You' : `@${pool.holderUsername}`}
                          </strong>
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        Spent {trip.currency}{pool.totalSpent.toLocaleString()} of {trip.currency}{pool.totalDeposited.toLocaleString()}
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <div
                        className={`text-base font-black ${
                          pool.remainingBalance > 0
                            ? 'text-emerald-600'
                            : pool.remainingBalance < 0
                            ? 'text-rose-600'
                            : 'text-slate-700'
                        }`}
                      >
                        {trip.currency}{pool.remainingBalance.toLocaleString()}
                      </div>
                      <div className="text-[10px] font-semibold text-slate-400 uppercase">
                        {pool.remainingBalance >= 0 ? 'Pool Left' : 'Holder Overspent'}
                      </div>
                    </div>
                  </div>

                  {/* Pool usage progress bar */}
                  <div className="w-full bg-slate-200/80 rounded-full h-1.5 overflow-hidden">
                    <div
                      className={`h-1.5 rounded-full transition-all ${
                        pool.remainingBalance < 0 ? 'bg-rose-500' : 'bg-blue-600'
                      }`}
                      style={{ width: `${spentPct}%` }}
                    />
                  </div>

                  {/* Contributors + Actions */}
                  <div className="flex items-center justify-between gap-2 pt-1 flex-wrap">
                    <div className="flex flex-wrap gap-1.5">
                      {pool.contributorTotals.map((c) => (
                        <span
                          key={c.memberId}
                          className="text-[11px] bg-white border border-slate-200 text-slate-700 px-2 py-0.5 rounded-lg font-mono"
                        >
                          {c.memberId === currentUser.id ? 'You' : `@${c.username}`}:{' '}
                          <strong className="font-sans text-slate-900">
                            {trip.currency}{c.amount.toLocaleString()}
                          </strong>
                        </span>
                      ))}
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {onOpenAddDeposit && (
                        <button
                          onClick={() => onOpenAddDeposit(pool)}
                          className="inline-flex items-center gap-1 text-[11px] font-bold text-blue-600 hover:bg-blue-50 bg-white border border-blue-200 px-2.5 py-1 rounded-lg transition"
                        >
                          <Plus className="w-3 h-3" /> Deposit
                        </button>
                      )}
                      {onDeletePool && pool.totalSpent === 0 && (
                        <button
                          onClick={() => onDeletePool(pool.poolId)}
                          title="Delete empty pool"
                          className="p-1 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
