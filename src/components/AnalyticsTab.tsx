'use client';

import React, { useState } from 'react';
import { Trip, TripAnalytics, UserProfile, Expense, PersonalExpense } from '@/types';
import { getMemberExpenseShare, round2 } from '@/lib/calculations';
import { normalizeCategory } from '@/lib/categories';
import {
  PieChart,
  Wallet,
  CreditCard,
  Banknote,
  Calendar,
  Award,
  TrendingUp,
  TrendingDown,
  CheckCircle2,
  Users,
  Lock,
  Trash2,
  Receipt,
  ChevronRight,
  ArrowLeft,
} from 'lucide-react';

interface AnalyticsTabProps {
  trip: Trip;
  analytics: TripAnalytics;
  currentUser?: UserProfile;
  expenses?: Expense[];
  personalExpenses?: PersonalExpense[];
  showPersonalStatement?: boolean;
  onTogglePersonalStatement?: (open: boolean) => void;
  onDeletePersonalExpense?: (expenseId: string) => Promise<void>;
}

interface StatementEntry {
  id: string;
  kind: 'group' | 'private';
  title: string;
  amount: number; // user's actual share or private cost
  totalBillAmount?: number; // original group expense amount if group
  category: string;
  paymentMode: 'cash' | 'online';
  date: string;
  createdAt: string;
  refLabel: string;
}

export default function AnalyticsTab({
  trip,
  analytics,
  currentUser,
  expenses = [],
  personalExpenses = [],
  showPersonalStatement: controlledShowStatement,
  onTogglePersonalStatement,
  onDeletePersonalExpense,
}: AnalyticsTabProps) {
  const [internalShowStatement, setInternalShowStatement] = useState(false);
  const showPersonalStatement =
    controlledShowStatement !== undefined ? controlledShowStatement : internalShowStatement;
  const setShowPersonalStatement = (open: boolean) => {
    if (onTogglePersonalStatement) {
      onTogglePersonalStatement(open);
    } else {
      setInternalShowStatement(open);
    }
  };
  const [statementFilter, setStatementFilter] = useState<'all' | 'group' | 'private'>('all');
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const memberCount = trip.members.length || 1;
  const avgPerPerson = Math.round(analytics.totalSpend / memberCount);

  const myBalance = analytics.memberBalances.find(
    (b) => b.memberId === currentUser?.id
  );

  // Build Personal Statement (Bank-Statement style: Group Shares + Private Personal Spends)
  const statementEntries: StatementEntry[] = [];

  if (currentUser) {
    expenses.forEach((exp) => {
      const share = round2(getMemberExpenseShare(exp, currentUser.id));
      if (share > 0) {
        const isCustom = Boolean(exp.splitAmounts && Object.keys(exp.splitAmounts).length > 0);
        statementEntries.push({
          id: `grp-${exp.id}`,
          kind: 'group',
          title: exp.title,
          amount: share,
          totalBillAmount: exp.amount,
          category: normalizeCategory(exp.category),
          paymentMode: exp.paymentMode,
          date: exp.date,
          createdAt: exp.createdAt,
          refLabel: isCustom
            ? `Ref: ${exp.title} • Custom split`
            : `Ref: ${exp.title} • ${exp.splitBetween.length}-way split`,
        });
      }
    });

    personalExpenses.forEach((pe) => {
      statementEntries.push({
        id: pe.id,
        kind: 'private',
        title: pe.title,
        amount: round2(pe.amount),
        category: normalizeCategory(pe.category),
        paymentMode: pe.paymentMode,
        date: pe.date,
        createdAt: pe.createdAt,
        refLabel: pe.notes ? `Personal • ${pe.notes}` : 'Personal spend',
      });
    });
  }

  statementEntries.sort((a, b) => {
    const dateDiff = (b.date || '').localeCompare(a.date || '');
    if (dateDiff !== 0) return dateDiff;
    return (b.createdAt || '').localeCompare(a.createdAt || '');
  });

  const filteredStatement =
    statementFilter === 'all'
      ? statementEntries
      : statementEntries.filter((e) => e.kind === statementFilter);

  const filteredStatementTotal = round2(
    filteredStatement.reduce((acc, item) => acc + item.amount, 0)
  );

  const myGroupShare = myBalance ? myBalance.totalShare : 0;
  const myPrivateTotal = round2(
    personalExpenses.reduce((acc, p) => acc + (p.amount || 0), 0)
  );
  const myTotalTripCost = round2(myGroupShare + myPrivateTotal);

  // Personal category breakdown (Group share + Private personal spends)
  const myCategoryMap = new Map<string, number>();
  statementEntries.forEach((entry) => {
    myCategoryMap.set(entry.category, (myCategoryMap.get(entry.category) || 0) + entry.amount);
  });
  const myCategoryBreakdown = Array.from(myCategoryMap.entries())
    .map(([category, amount]) => ({
      category,
      amount: round2(amount),
      percentage: myTotalTripCost > 0 ? round2((amount / myTotalTripCost) * 100) : 0,
    }))
    .sort((a, b) => b.amount - a.amount);

  const sortedByPaid = [...analytics.memberBalances].sort((a, b) => b.totalPaid - a.totalPaid);
  const topSpender = sortedByPaid[0];

  const handleDeletePrivate = async (id: string) => {
    if (!onDeletePersonalExpense) return;
    if (!confirm('Delete this personal spend?')) return;
    setDeletingId(id);
    try {
      await onDeletePersonalExpense(id);
    } finally {
      setDeletingId(null);
    }
  };

  if (showPersonalStatement) {
    return (
      <div className="space-y-5 pb-24">
        {/* Back to Analytics */}
        <div>
          <button
            type="button"
            onClick={() => setShowPersonalStatement(false)}
            className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-600 hover:text-slate-900 bg-white border border-slate-200 px-3 py-1.5 rounded-xl shadow-2xs transition"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Analytics</span>
          </button>
        </div>

        {/* Summary Card: Total Trip Cost & Settlement Required */}
        {myBalance && (
          <div className="bg-white rounded-2xl border border-slate-200/90 shadow-2xs p-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider mb-1">
                  Your Total Trip Cost
                </div>
                <div className="text-3xl font-black text-slate-900 tracking-tight">
                  {trip.currency}{myTotalTripCost.toLocaleString()}
                </div>
                <div className="text-xs text-slate-500 mt-1 flex items-center gap-2 flex-wrap">
                  <span>Group share: <strong className="text-slate-700">{trip.currency}{myGroupShare.toLocaleString()}</strong></span>
                  {myPrivateTotal > 0 && (
                    <>
                      <span className="text-slate-300">•</span>
                      <span>Private: <strong className="text-slate-700">{trip.currency}{myPrivateTotal.toLocaleString()}</strong></span>
                    </>
                  )}
                </div>
              </div>

              <div className="sm:text-right pt-3 sm:pt-0 border-t sm:border-t-0 border-slate-100">
                <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider mb-1">
                  Settlement Required
                </div>
                {myBalance.netBalance > 0.01 ? (
                  <div className="inline-flex items-center gap-1.5 text-lg font-black text-emerald-700 bg-emerald-50 border border-emerald-200 px-3 py-1 rounded-xl">
                    <TrendingUp className="w-4 h-4" />
                    <span>Collect {trip.currency}{myBalance.netBalance.toLocaleString()}</span>
                  </div>
                ) : myBalance.netBalance < -0.01 ? (
                  <div className="inline-flex items-center gap-1.5 text-lg font-black text-rose-700 bg-rose-50 border border-rose-200 px-3 py-1 rounded-xl">
                    <TrendingDown className="w-4 h-4" />
                    <span>Give {trip.currency}{Math.abs(myBalance.netBalance).toLocaleString()}</span>
                  </div>
                ) : (
                  <div className="inline-flex items-center gap-1.5 text-sm font-bold text-slate-600 bg-slate-100 border border-slate-200 px-3 py-1.5 rounded-xl">
                    <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                    <span>All Settled</span>
                  </div>
                )}
                <div className="text-[11px] text-slate-400 mt-1">
                  Paid upfront: {trip.currency}{myBalance.totalPaid.toLocaleString()}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Personal Statement Ledger */}
        {currentUser && (
          <div className="bg-white rounded-2xl border border-slate-200/90 shadow-2xs p-5">
            <div className="flex flex-col gap-3 mb-4">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-slate-100 text-slate-700 flex items-center justify-center">
                  <Receipt className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-bold text-slate-900 text-base">Personal Statement</h3>
                  <p className="text-xs text-slate-500">
                    Your share of group bills + private spends ({filteredStatement.length})
                  </p>
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 w-full">
                <div className="inline-flex bg-slate-100 p-1 rounded-xl text-xs font-bold">
                  {(['all', 'group', 'private'] as const).map((f) => (
                    <button
                      key={f}
                      type="button"
                      onClick={() => setStatementFilter(f)}
                      className={`px-3 py-1 rounded-lg transition ${
                        statementFilter === f
                          ? 'bg-white text-slate-900 shadow-2xs'
                          : 'text-slate-500 hover:text-slate-800'
                      }`}
                    >
                      {f === 'all' ? 'All' : f === 'group' ? 'Group' : 'Personal'}
                    </button>
                  ))}
                </div>

                <div className="text-right shrink-0">
                  <span className="text-[11px] font-semibold text-slate-400 mr-1">Total</span>
                  <span className="text-sm font-black text-slate-900">
                    {trip.currency}{filteredStatementTotal.toLocaleString()}
                  </span>
                </div>
              </div>
            </div>

            {filteredStatement.length === 0 ? (
              <div className="text-center py-8 px-4 bg-slate-50 rounded-2xl border border-dashed border-slate-200 text-xs text-slate-500">
                No entries in your personal statement yet. Group expenses involving you appear here automatically, or tap <strong>+ Personal Spend</strong> below.
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {filteredStatement.map((item) => (
                  <div
                    key={item.id}
                    className="py-3 first:pt-1 last:pb-1 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-bold text-slate-900 text-sm truncate">
                          {item.title}
                        </span>
                        {item.kind === 'private' ? (
                          <span className="inline-flex items-center gap-1 text-[10px] font-bold bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded-md">
                            <Lock className="w-2.5 h-2.5" /> Personal
                          </span>
                        ) : (
                          <span className="text-[10px] font-bold bg-blue-50 text-blue-700 px-1.5 py-0.5 rounded-md">
                            Group Share
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-400 mt-0.5 truncate">
                        {item.refLabel} • {item.date}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <div className="text-right">
                        <div className="font-extrabold text-sm text-slate-900">
                          {trip.currency}{item.amount.toLocaleString()}
                        </div>
                        {item.kind === 'group' &&
                          item.totalBillAmount !== undefined &&
                          item.totalBillAmount !== item.amount && (
                            <div className="text-[10px] text-slate-400">
                              of {trip.currency}{item.totalBillAmount.toLocaleString()}
                            </div>
                          )}
                      </div>

                      {item.kind === 'private' && onDeletePersonalExpense && (
                        <button
                          type="button"
                          onClick={() => handleDeletePrivate(item.id)}
                          disabled={deletingId === item.id}
                          title="Delete personal spend"
                          className="p-1 text-slate-300 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Your Spend by Category */}
        {myCategoryBreakdown.length > 0 && (
          <div className="bg-white rounded-2xl border border-slate-200/90 shadow-2xs p-5">
            <h3 className="font-bold text-slate-900 text-base mb-1">Your Spend by Category</h3>
            <p className="text-xs text-slate-500 mb-4">
              Based on your actual trip share &amp; personal spends
            </p>

            <div className="space-y-3">
              {myCategoryBreakdown.map((cat) => (
                <div key={cat.category} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-slate-800">{cat.category}</span>
                    <span className="text-slate-600">
                      <strong className="text-slate-900">{trip.currency}{cat.amount.toLocaleString()}</strong> ({cat.percentage}%)
                    </span>
                  </div>
                  <div className="w-full bg-slate-100 rounded-full h-2 overflow-hidden">
                    <div
                      className="bg-slate-900 h-2 rounded-full transition-all duration-500"
                      style={{ width: `${Math.min(100, cat.percentage)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-5 pb-24">
      {/* ============================================================== */}
      {/* 1. TOP SUMMARY CARD: YOUR TOTAL TRIP COST & NET SETTLEMENT      */}
      {/* ============================================================== */}
      {myBalance && (
        <div className="bg-white rounded-2xl border border-slate-200/90 shadow-2xs p-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            {/* Left: True Future Trip Cost */}
            <div>
              <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider mb-1">
                Your Total Trip Cost
              </div>
              <div className="text-3xl font-black text-slate-900 tracking-tight">
                {trip.currency}{myTotalTripCost.toLocaleString()}
              </div>
              <div className="text-xs text-slate-500 mt-1 flex items-center gap-2 flex-wrap">
                <span>Group share: <strong className="text-slate-700">{trip.currency}{myGroupShare.toLocaleString()}</strong></span>
                {myPrivateTotal > 0 && (
                  <>
                    <span className="text-slate-300">•</span>
                    <span>Private: <strong className="text-slate-700">{trip.currency}{myPrivateTotal.toLocaleString()}</strong></span>
                  </>
                )}
              </div>
            </div>

            {/* Right: Settlement Required (Collect / Give) */}
            <div className="sm:text-right pt-3 sm:pt-0 border-t sm:border-t-0 border-slate-100">
              <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider mb-1">
                Settlement Required
              </div>
              {myBalance.netBalance > 0.01 ? (
                <div className="inline-flex items-center gap-1.5 text-lg font-black text-emerald-700 bg-emerald-50 border border-emerald-200 px-3 py-1 rounded-xl">
                  <TrendingUp className="w-4 h-4" />
                  <span>Collect {trip.currency}{myBalance.netBalance.toLocaleString()}</span>
                </div>
              ) : myBalance.netBalance < -0.01 ? (
                <div className="inline-flex items-center gap-1.5 text-lg font-black text-rose-700 bg-rose-50 border border-rose-200 px-3 py-1 rounded-xl">
                  <TrendingDown className="w-4 h-4" />
                  <span>Give {trip.currency}{Math.abs(myBalance.netBalance).toLocaleString()}</span>
                </div>
              ) : (
                <div className="inline-flex items-center gap-1.5 text-sm font-bold text-slate-600 bg-slate-100 border border-slate-200 px-3 py-1.5 rounded-xl">
                  <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                  <span>All Settled</span>
                </div>
              )}
              <div className="text-[11px] text-slate-400 mt-1">
                Paid upfront: {trip.currency}{myBalance.totalPaid.toLocaleString()}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ============================================================== */}
      {/* 2. CLICKABLE HORIZONTAL CARD: OPEN PERSONAL STATEMENT          */}
      {/* ============================================================== */}
      {currentUser && (
        <button
          type="button"
          onClick={() => setShowPersonalStatement(true)}
          className="w-full text-left bg-white hover:bg-slate-50/90 rounded-2xl border border-slate-200 hover:border-slate-300 shadow-xs p-5 sm:p-6 flex items-center justify-between gap-4 transition active:scale-[0.99] group"
        >
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-12 h-12 rounded-2xl bg-slate-900 text-white flex items-center justify-center shrink-0 shadow-xs">
              <Receipt className="w-6 h-6" />
            </div>
            <div className="min-w-0">
              <div className="font-extrabold text-slate-900 text-base sm:text-lg flex items-center gap-2">
                <span>Personal Statement</span>
                <span className="text-xs font-bold bg-slate-100 text-slate-700 px-2.5 py-0.5 rounded-full">
                  {statementEntries.length}
                </span>
              </div>
              <p className="text-xs sm:text-sm text-slate-500 mt-0.5 truncate">
                Your group shares &amp; personal spends ledger
              </p>
            </div>
          </div>

          <div className="inline-flex items-center gap-1.5 text-xs font-bold bg-slate-100 group-hover:bg-slate-900 text-slate-700 group-hover:text-white px-3 py-2 rounded-xl transition shrink-0">
            <span>Open</span>
            <ChevronRight className="w-4 h-4 transition-transform group-hover:translate-x-0.5" />
          </div>
        </button>
      )}

      {/* ============================================================== */}
      {/* 3. GROUP MEMBERS COMPARISON                                    */}
      {/* ============================================================== */}
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-2xs p-5">
        <div className="flex items-center justify-between gap-3 mb-4">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center">
              <Users className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-bold text-slate-900 text-base">Group Member Spend</h3>
              <p className="text-xs text-slate-500">
                Individual trip share &amp; net settlement across {trip.members.length} members
              </p>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {analytics.memberBalances.map((m) => {
            const isMe = currentUser?.id === m.memberId;
            const sharePercent =
              analytics.totalSpend > 0
                ? Math.round((m.totalShare / analytics.totalSpend) * 100)
                : 0;

            return (
              <div
                key={m.memberId}
                className={`p-4 rounded-2xl border transition ${
                  isMe
                    ? 'border-blue-300 bg-blue-50/30'
                    : 'border-slate-200 bg-white'
                }`}
              >
                <div className="flex items-center justify-between gap-2 mb-3">
                  <div className="flex items-center gap-2 min-w-0">
                    <div
                      className="w-7 h-7 rounded-full flex items-center justify-center text-white text-xs font-bold shrink-0"
                      style={{ backgroundColor: m.memberColor || '#3b82f6' }}
                    >
                      {(m.username || m.memberName).charAt(0).toUpperCase()}
                    </div>
                    <div className="truncate flex items-center gap-1.5">
                      <span className="font-bold font-mono text-slate-900 text-sm truncate">
                        @{m.username || m.memberName}
                      </span>
                      {isMe && <span className="text-[11px] text-blue-600 font-bold shrink-0">(You)</span>}
                    </div>
                  </div>

                  <div className="text-right shrink-0">
                    {m.netBalance > 0.01 ? (
                      <span className="inline-flex items-center gap-1 text-xs font-extrabold px-2 py-0.5 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200">
                        +{trip.currency}{m.netBalance.toLocaleString()}
                      </span>
                    ) : m.netBalance < -0.01 ? (
                      <span className="inline-flex items-center gap-1 text-xs font-extrabold px-2 py-0.5 rounded-lg bg-rose-50 text-rose-700 border border-rose-200">
                        -{trip.currency}{Math.abs(m.netBalance).toLocaleString()}
                      </span>
                    ) : (
                      <span className="text-xs font-semibold px-2 py-0.5 rounded-lg bg-slate-100 text-slate-600">
                        Settled
                      </span>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 text-xs pt-2.5 border-t border-slate-100">
                  <div className="bg-slate-50 p-2.5 rounded-xl">
                    <div className="text-[10px] uppercase font-bold text-slate-400">Trip Share</div>
                    <div className="font-black text-slate-900 text-sm mt-0.5">
                      {trip.currency}{m.totalShare.toLocaleString()}
                    </div>
                    <div className="text-[10px] text-slate-500">{sharePercent}% of group</div>
                  </div>

                  <div className="bg-slate-50 p-2.5 rounded-xl">
                    <div className="text-[10px] uppercase font-bold text-slate-400">Paid Upfront</div>
                    <div className="font-black text-slate-900 text-sm mt-0.5">
                      {trip.currency}{m.totalPaid.toLocaleString()}
                    </div>
                    <div className="text-[10px] text-slate-500">
                      {m.netBalance > 0.01
                        ? `Gets ${trip.currency}${m.netBalance.toLocaleString()}`
                        : m.netBalance < -0.01
                        ? `Owes ${trip.currency}${Math.abs(m.netBalance).toLocaleString()}`
                        : 'Settled'}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* ============================================================== */}
      {/* 5. TRIP OVERVIEW METRICS                                       */}
      {/* ============================================================== */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="bg-white rounded-2xl p-4 border border-slate-200/90 shadow-2xs">
          <div className="flex items-center gap-2 text-slate-500 text-xs font-semibold mb-1">
            <Wallet className="w-4 h-4 text-blue-600" /> Total Group Spend
          </div>
          <div className="text-2xl font-black text-slate-900 tracking-tight">
            {trip.currency}{analytics.totalSpend.toLocaleString()}
          </div>
        </div>

        <div className="bg-white rounded-2xl p-4 border border-slate-200/90 shadow-2xs">
          <div className="flex items-center gap-2 text-slate-500 text-xs font-semibold mb-1">
            <PieChart className="w-4 h-4 text-emerald-600" /> Avg / Person
          </div>
          <div className="text-2xl font-black text-slate-900 tracking-tight">
            {trip.currency}{avgPerPerson.toLocaleString()}
          </div>
        </div>

        <div className="bg-white rounded-2xl p-4 border border-slate-200/90 shadow-2xs">
          <div className="flex items-center gap-2 text-slate-500 text-xs font-semibold mb-1">
            <Award className="w-4 h-4 text-amber-500" /> Top Upfront Spender
          </div>
          <div className="text-lg font-black text-slate-900 font-mono truncate">
            {topSpender ? `@${topSpender.username}` : 'None'}
          </div>
          <div className="text-[11px] text-slate-400">
            Paid {trip.currency}{topSpender ? topSpender.totalPaid.toLocaleString() : 0}
          </div>
        </div>
      </div>

      {/* Group Category Breakdown */}
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-2xs p-5">
        <h3 className="font-bold text-slate-900 text-base mb-1">Group Spending by Category</h3>
        <p className="text-xs text-slate-500 mb-4">Where the overall trip budget went</p>

        {analytics.categoryBreakdown.length === 0 ? (
          <p className="text-xs text-slate-400 italic">No categorized spend yet.</p>
        ) : (
          <div className="space-y-3">
            {analytics.categoryBreakdown.map((cat) => (
              <div key={cat.category} className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-slate-800">{cat.category}</span>
                  <span className="text-slate-600">
                    <strong className="text-slate-900">{trip.currency}{cat.amount.toLocaleString()}</strong> ({cat.percentage}%)
                  </span>
                </div>
                <div className="w-full bg-slate-100 rounded-full h-2 overflow-hidden">
                  <div
                    className="bg-blue-600 h-2 rounded-full transition-all duration-500"
                    style={{ width: `${Math.min(100, cat.percentage)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Cash vs Online Split */}
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-2xs p-5">
        <h3 className="font-bold text-slate-900 text-base mb-1">Group Payment Method Split</h3>
        <p className="text-xs text-slate-500 mb-4">Online / UPI vs Cash across group expenses</p>

        <div className="grid grid-cols-2 gap-3">
          <div className="bg-emerald-50/70 border border-emerald-200/60 rounded-xl p-4">
            <div className="flex items-center gap-2 text-emerald-800 text-xs font-semibold mb-1">
              <CreditCard className="w-4 h-4 text-emerald-600" /> Online / UPI
            </div>
            <div className="text-xl font-black text-emerald-950">
              {trip.currency}{analytics.paymentModeBreakdown.online.toLocaleString()}
            </div>
            <div className="text-[11px] text-emerald-700 mt-1">
              {analytics.totalSpend > 0
                ? Math.round((analytics.paymentModeBreakdown.online / analytics.totalSpend) * 100)
                : 0}% of group spend
            </div>
          </div>

          <div className="bg-amber-50/70 border border-amber-200/60 rounded-xl p-4">
            <div className="flex items-center gap-2 text-amber-800 text-xs font-semibold mb-1">
              <Banknote className="w-4 h-4 text-amber-600" /> Cash
            </div>
            <div className="text-xl font-black text-amber-950">
              {trip.currency}{analytics.paymentModeBreakdown.cash.toLocaleString()}
            </div>
            <div className="text-[11px] text-amber-700 mt-1">
              {analytics.totalSpend > 0
                ? Math.round((analytics.paymentModeBreakdown.cash / analytics.totalSpend) * 100)
                : 0}% of group spend
            </div>
          </div>
        </div>
      </div>

      {/* Daily Spend Trend */}
      {analytics.dailySpending.length > 0 && (
        <div className="bg-white rounded-2xl border border-slate-200/90 shadow-2xs p-5">
          <h3 className="font-bold text-slate-900 text-base mb-1 flex items-center gap-2">
            <Calendar className="w-4 h-4 text-blue-600" /> Day-by-Day Group Spending
          </h3>
          <p className="text-xs text-slate-500 mb-4">Daily group total across trip dates</p>

          <div className="space-y-2">
            {analytics.dailySpending.map((day) => (
              <div key={day.date} className="flex items-center justify-between p-2.5 bg-slate-50 rounded-xl text-xs">
                <span className="font-semibold text-slate-700">{day.date}</span>
                <span className="font-bold text-slate-900">{trip.currency}{day.amount.toLocaleString()}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
