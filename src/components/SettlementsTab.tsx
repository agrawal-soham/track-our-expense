'use client';

import React, { useState } from 'react';
import { Trip, Member, Settlement, UserProfile } from '@/types';
import {
  Check,
  X,
  Clock,
  ArrowRight,
  ShieldCheck,
  Plus,
  CheckCircle2,
  Smartphone,
} from 'lucide-react';

interface SettlementsTabProps {
  trip: Trip;
  settlements: Settlement[];
  currentUser: UserProfile;
  onOpenSettlementModal: () => void;
  onPayRequestViaUpi?: (settlement: Settlement, recipient?: Member) => void;
  onUpdateStatus: (
    settlementId: string,
    status: 'pending' | 'approved' | 'rejected'
  ) => Promise<void | boolean>;
}

export default function SettlementsTab({
  trip,
  settlements,
  currentUser,
  onOpenSettlementModal,
  onPayRequestViaUpi,
  onUpdateStatus,
}: SettlementsTabProps) {
  const [processingId, setProcessingId] = useState<string | null>(null);

  const memberMap = new Map<string, Member>();
  trip.members.forEach((m) => memberMap.set(m.id, m));

  const activeSettlements = settlements.filter(
    (s) => s.status === 'requested' || s.status === 'pending'
  );
  const historySettlements = settlements.filter(
    (s) => s.status === 'approved' || s.status === 'rejected'
  );

  // Step 2 of Receive Flow: Requests waiting for ME (fromUser) to mark payment done
  const myPaymentRequests = activeSettlements.filter(
    (s) => s.status === 'requested' && s.fromUser === currentUser.id
  );

  // Step 2 of Pay Flow / Step 3 of Receive Flow: Payments waiting for ME (toUser) to approve
  const myPendingApprovals = activeSettlements.filter(
    (s) => s.status === 'pending' && s.toUser === currentUser.id
  );

  const handleStatusChange = async (
    settlementId: string,
    status: 'pending' | 'approved' | 'rejected'
  ) => {
    setProcessingId(settlementId);
    try {
      await onUpdateStatus(settlementId, status);
    } finally {
      setProcessingId(null);
    }
  };

  const totalMyActions = myPaymentRequests.length + myPendingApprovals.length;

  return (
    <div className="space-y-5 pb-20">
      {/* Top Banner & Trigger */}
      <div className="bg-gradient-to-r from-blue-600 to-indigo-600 text-white rounded-3xl p-5 sm:p-6 shadow-md shadow-blue-500/20">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/20 text-xs font-semibold backdrop-blur-xs mb-2">
              <ShieldCheck className="w-3.5 h-3.5" /> Verified Settlements
            </div>
            <h2 className="text-xl sm:text-2xl font-black">Direct Settlements</h2>
            <p className="text-xs sm:text-sm text-blue-100 mt-1 max-w-md">
              Pay someone or request money — balances update once verified by both parties.
            </p>
          </div>

          <button
            onClick={onOpenSettlementModal}
            className="self-start sm:self-center inline-flex items-center gap-2 bg-white text-blue-600 hover:bg-blue-50 font-bold px-4 py-2.5 rounded-xl text-sm shadow-md transition active:scale-95 shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>Log Settlement Pay</span>
          </button>
        </div>
      </div>

      {/* Action Required For Current User (Requests to Pay + Approvals to Confirm) */}
      {totalMyActions > 0 && (
        <div className="bg-amber-500/10 border-2 border-amber-400 rounded-2xl p-5 shadow-sm space-y-3">
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-full bg-amber-500 text-white flex items-center justify-center font-bold text-xs shrink-0">
              {totalMyActions}
            </div>
            <div>
              <h3 className="font-bold text-amber-950 text-base">
                Action Required
              </h3>
              <p className="text-xs text-amber-800">
                Complete payment requests or confirm payments you received
              </p>
            </div>
          </div>

          <div className="space-y-2.5 pt-1">
            {/* Step 2: Payment Requests sent TO me (I need to pay & Mark Payment Done) */}
            {myPaymentRequests.map((s) => {
              const requester = memberMap.get(s.toUser);
              const isProcessing = processingId === s.id;

              return (
                <div
                  key={s.id}
                  className="bg-white rounded-xl p-4 border border-amber-200 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div>
                    <div className="font-bold text-slate-900 text-sm flex items-center gap-1.5 flex-wrap">
                      <span className="font-mono text-blue-600">
                        @{requester?.username || requester?.name || 'friend'}
                      </span>
                      <span>requested</span>
                      <span className="text-lg font-black text-rose-600">
                        {trip.currency}{s.amount.toLocaleString()}
                      </span>
                      <span>from you</span>
                      <span className="text-xs px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 font-medium uppercase">
                        {s.paymentMode}
                      </span>
                    </div>
                    {s.notes && (
                      <p className="text-xs text-slate-500 mt-1 italic">&quot;{s.notes}&quot;</p>
                    )}
                  </div>

                  <div className="flex items-center gap-2 self-end sm:self-center flex-wrap justify-end">
                    <button
                      onClick={() => handleStatusChange(s.id, 'rejected')}
                      disabled={isProcessing}
                      className="px-3 py-1.5 text-xs font-bold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-xl transition flex items-center gap-1"
                    >
                      <X className="w-3.5 h-3.5" /> Decline
                    </button>
                    {onPayRequestViaUpi && (
                      <button
                        type="button"
                        onClick={() => onPayRequestViaUpi(s, requester)}
                        disabled={isProcessing}
                        className="px-3.5 py-1.5 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl shadow-xs transition flex items-center gap-1 cursor-pointer"
                      >
                        <Smartphone className="w-3.5 h-3.5" /> Pay Now
                      </button>
                    )}
                    <button
                      onClick={() => handleStatusChange(s.id, 'pending')}
                      disabled={isProcessing}
                      className="px-4 py-1.5 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 rounded-xl shadow-xs transition flex items-center gap-1 cursor-pointer"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" /> Mark Payment Done
                    </button>
                  </div>
                </div>
              );
            })}

            {/* Step 3 / Approval: Payments waiting for me to Confirm & Approve */}
            {myPendingApprovals.map((s) => {
              const sender = memberMap.get(s.fromUser);
              const isProcessing = processingId === s.id;

              return (
                <div
                  key={s.id}
                  className="bg-white rounded-xl p-4 border border-amber-200 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div>
                    <div className="font-bold text-slate-900 text-sm flex items-center gap-1.5 flex-wrap">
                      <span className="font-mono text-blue-600">
                        @{sender?.username || sender?.name || 'friend'}
                      </span>
                      <span>paid you</span>
                      <span className="text-lg font-black text-emerald-600">
                        {trip.currency}{s.amount.toLocaleString()}
                      </span>
                      <span className="text-xs px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 font-medium uppercase">
                        {s.paymentMode}
                      </span>
                    </div>
                    {s.notes && (
                      <p className="text-xs text-slate-500 mt-1 italic">&quot;{s.notes}&quot;</p>
                    )}
                  </div>

                  <div className="flex items-center gap-2 self-end sm:self-center">
                    <button
                      onClick={() => handleStatusChange(s.id, 'rejected')}
                      disabled={isProcessing}
                      className="px-3 py-1.5 text-xs font-bold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-xl transition flex items-center gap-1"
                    >
                      <X className="w-3.5 h-3.5" /> Reject
                    </button>
                    <button
                      onClick={() => handleStatusChange(s.id, 'approved')}
                      disabled={isProcessing}
                      className="px-4 py-1.5 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl shadow-xs transition flex items-center gap-1"
                    >
                      <Check className="w-3.5 h-3.5" /> Confirm &amp; Approve
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* All Active Requests & Pending Approvals in Trip */}
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-2xs p-5">
        <h3 className="font-bold text-slate-900 text-base mb-1 flex items-center gap-2">
          <Clock className="w-4 h-4 text-amber-500" /> In-Progress Settlements ({activeSettlements.length})
        </h3>
        <p className="text-xs text-slate-500 mb-4">
          Payment requests and transfers awaiting confirmation
        </p>

        {activeSettlements.length === 0 ? (
          <p className="text-xs text-slate-400 py-3 italic">No pending settlement requests right now.</p>
        ) : (
          <div className="divide-y divide-slate-100">
            {activeSettlements.map((s) => {
              const sender = memberMap.get(s.fromUser);
              const recipient = memberMap.get(s.toUser);
              const isSenderMe = currentUser.id === s.fromUser;
              const isRecipientMe = currentUser.id === s.toUser;
              const isRequested = s.status === 'requested';

              return (
                <div key={s.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                  <div>
                    <div className="font-semibold text-slate-800 flex items-center gap-1.5 flex-wrap">
                      <span>
                        {isSenderMe ? (
                          <strong className="text-blue-600">You</strong>
                        ) : (
                          <span className="font-mono">@{sender?.username || sender?.name}</span>
                        )}
                      </span>
                      <ArrowRight className="w-3 h-3 text-slate-400" />
                      <span>
                        {isRecipientMe ? (
                          <strong className="text-blue-600">You</strong>
                        ) : (
                          <span className="font-mono">@{recipient?.username || recipient?.name}</span>
                        )}
                      </span>
                      <span className="font-bold text-slate-900 ml-1">
                        {trip.currency}{s.amount.toLocaleString()}
                      </span>
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-500 uppercase">
                        {s.paymentMode}
                      </span>
                    </div>
                    {s.notes && <p className="text-slate-500 text-[11px] mt-0.5">&quot;{s.notes}&quot;</p>}
                  </div>

                  <div className="flex items-center gap-2">
                    {isRequested ? (
                      <span className="text-[11px] font-semibold text-blue-700 bg-blue-50 border border-blue-200 px-2.5 py-0.5 rounded-full flex items-center gap-1">
                        <Clock className="w-3 h-3" /> Requested from @{sender?.username}
                      </span>
                    ) : (
                      <span className="text-[11px] font-semibold text-amber-600 bg-amber-50 border border-amber-200 px-2.5 py-0.5 rounded-full flex items-center gap-1">
                        <Clock className="w-3 h-3" /> Waiting for @{recipient?.username}
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Settlement History */}
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-2xs p-5">
        <h3 className="font-bold text-slate-900 text-base mb-1">Settlement History</h3>
        <p className="text-xs text-slate-500 mb-4">
          All approved and completed direct payments in this trip
        </p>

        {historySettlements.length === 0 ? (
          <p className="text-xs text-slate-400 py-3 italic">No past settled transactions yet.</p>
        ) : (
          <div className="space-y-2.5">
            {historySettlements.map((s) => {
              const sender = memberMap.get(s.fromUser);
              const recipient = memberMap.get(s.toUser);
              const isApproved = s.status === 'approved';

              return (
                <div
                  key={s.id}
                  className={`p-3 rounded-xl border text-xs flex items-center justify-between gap-3 ${
                    isApproved ? 'bg-slate-50/70 border-slate-100' : 'bg-rose-50/50 border-rose-100'
                  }`}
                >
                  <div>
                    <div className="font-semibold text-slate-800 flex items-center gap-1.5 flex-wrap">
                      <span className="font-mono">@{sender?.username || sender?.name}</span>
                      <ArrowRight className="w-3 h-3 text-slate-400" />
                      <span className="font-mono">@{recipient?.username || recipient?.name}</span>
                      <span className="font-black text-slate-900 ml-1">
                        {trip.currency}{s.amount.toLocaleString()}
                      </span>
                    </div>
                    {s.notes && <div className="text-[11px] text-slate-500 mt-0.5">&quot;{s.notes}&quot;</div>}
                  </div>

                  <div>
                    {isApproved ? (
                      <span className="text-[11px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-1 rounded-md flex items-center gap-1">
                        <Check className="w-3 h-3" /> Approved
                      </span>
                    ) : (
                      <span className="text-[11px] font-bold text-rose-700 bg-rose-50 border border-rose-200 px-2 py-1 rounded-md flex items-center gap-1">
                        <X className="w-3 h-3" /> Rejected
                      </span>
                    )}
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
