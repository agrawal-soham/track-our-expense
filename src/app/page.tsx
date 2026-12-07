'use client';

import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Trip, Expense, Member, Concern, Settlement, TripAnalytics, PoolSummary, PersonalExpense, SimplifiedDebt } from '@/types';
import { migrateLocalPersonalExpenses } from '@/lib/personalExpensesMigration';
import { supabase } from '@/lib/supabaseClient';

// fetch that adds the signed-in user's access token; personal-expense APIs require it.
async function authedFetch(input: string, init: RequestInit = {}): Promise<Response> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  const headers = new Headers(init.headers);
  if (token) headers.set('Authorization', `Bearer ${token}`);
  return fetch(input, { ...init, headers });
}
import { AuthProvider, useAuth } from '@/context/AuthContext';
import AuthScreen from '@/components/AuthScreen';
import Navbar from '@/components/Navbar';
import TimelineTab from '@/components/TimelineTab';
import BalancesTab from '@/components/BalancesTab';
import SettlementsTab from '@/components/SettlementsTab';
import AnalyticsTab from '@/components/AnalyticsTab';
import AddExpenseModal from '@/components/AddExpenseModal';
import AddPersonalExpenseModal from '@/components/AddPersonalExpenseModal';
import RaiseConcernModal from '@/components/RaiseConcernModal';
import CreateTripModal from '@/components/CreateTripModal';
import AddMemberModal from '@/components/AddMemberModal';
import AdminModal from '@/components/AdminModal';
import PoolModal from '@/components/PoolModal';
import SettlementModal from '@/components/SettlementModal';
import UpiPayModal from '@/components/UpiPayModal';
import {
  Receipt,
  Scale,
  HandCoins,
  BarChart3,
  Plus,
  Loader2,
  Compass,
  AlertTriangle,
  Lock,
  Smartphone,
  X,
} from 'lucide-react';

function MainApp() {
  const { user, profile, loading: authLoading, signOut, updateUpiId } = useAuth();

  const [tripsList, setTripsList] = useState<Trip[]>([]);
  const [activeTrip, setActiveTrip] = useState<Trip | null>(null);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [settlements, setSettlements] = useState<Settlement[]>([]);
  const [concerns, setConcerns] = useState<Concern[]>([]);
  const [analytics, setAnalytics] = useState<TripAnalytics | null>(null);
  const [personalExpenses, setPersonalExpenses] = useState<PersonalExpense[]>([]);

  const [activeTab, setActiveTab] = useState<'timeline' | 'balances' | 'settlements' | 'analytics'>('timeline');
  const [showPersonalStatement, setShowPersonalStatement] = useState(false);
  const [loadingTrip, setLoadingTrip] = useState(false);
  const [initializingTrips, setInitializingTrips] = useState(true);
  const activeTripIdRef = useRef<string | null>(null);
  activeTripIdRef.current = activeTrip?.id ?? null;
  const [quickSettleDraft, setQuickSettleDraft] = useState<{
    fromUser: string;
    toUser: string;
    amount: number;
  } | null>(null);

  // Modals state
  const [showAddExpense, setShowAddExpense] = useState(false);
  const [editingExpense, setEditingExpense] = useState<Expense | null>(null);
  const [showAddPersonalExpense, setShowAddPersonalExpense] = useState(false);
  const [showRaiseConcern, setShowRaiseConcern] = useState(false);
  const [selectedExpenseForConcern, setSelectedExpenseForConcern] = useState<Expense | null>(null);
  const [showCreateTrip, setShowCreateTrip] = useState(false);
  const [showAddMember, setShowAddMember] = useState(false);
  const [showAdminModal, setShowAdminModal] = useState(false);
  const [showPoolModal, setShowPoolModal] = useState(false);
  const [targetPoolForDeposit, setTargetPoolForDeposit] = useState<PoolSummary | null>(null);
  const [showSettlementModal, setShowSettlementModal] = useState(false);
  const [upiPayTarget, setUpiPayTarget] = useState<{
    recipientId: string;
    recipientUsername: string;
    recipientName: string;
    recipientUpiId?: string | null;
    amount: number;
    settlementIdToAdvance?: string;
    confirmLabel: string;
  } | null>(null);
  const [showFirstLoginUpiPrompt, setShowFirstLoginUpiPrompt] = useState(false);
  const [firstLoginUpiInput, setFirstLoginUpiInput] = useState('');
  const [firstLoginUpiSaving, setFirstLoginUpiSaving] = useState(false);
  const [firstLoginUpiError, setFirstLoginUpiError] = useState('');
  const [actionToast, setActionToast] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setActionToast(msg);
    setTimeout(() => {
      setActionToast((curr) => (curr === msg ? null : curr));
    }, 3200);
  }, []);

  // Fetch all trips for currently authenticated user
  const fetchMyTrips = useCallback(async (userId: string) => {
    try {
      const res = await fetch(`/api/trips?userId=${userId}`);
      const data = await res.json();
      if (data.trips) {
        setTripsList(data.trips);
        return data.trips;
      }
    } catch (err) {
      console.error('Error fetching trips:', err);
    }
    return [];
  }, []);

  // Fetch full details for a trip (silent updates never wipe out the active screen)
  const fetchTripDetails = useCallback(async (tripId: string, options?: { silent?: boolean }) => {
    const isSameTrip = activeTripIdRef.current === tripId;
    const shouldShowLoader = !options?.silent && !isSameTrip;
    try {
      if (shouldShowLoader) {
        setLoadingTrip(true);
      }
      const res = await fetch(`/api/trips/${tripId}`);
      if (!res.ok) throw new Error('Failed to fetch trip');
      const data = await res.json();

      activeTripIdRef.current = data.trip?.id ?? tripId;
      setActiveTrip(data.trip);
      setExpenses(data.expenses || []);
      setSettlements(data.settlements || []);
      setConcerns(data.concerns || []);
      setAnalytics(data.analytics || null);
    } catch (err) {
      console.error('Error loading trip details:', err);
    } finally {
      if (shouldShowLoader) {
        setLoadingTrip(false);
      }
    }
  }, []);

  const clearQuickSettleDraft = useCallback(() => {
    setQuickSettleDraft(null);
  }, []);

  const migratedPersonalKeysRef = useRef<Set<string>>(new Set());

  const fetchPersonalExpenses = useCallback(async (tripId: string, userId: string) => {
    const localKey = `personal_spends_${tripId}_${userId}`;
    const readLocal = (): PersonalExpense[] => {
      const raw = localStorage.getItem(localKey);
      return raw ? JSON.parse(raw) : [];
    };
    try {
      const res = await authedFetch(`/api/trips/${tripId}/personal-expenses?userId=${userId}`);
      if (!res.ok) {
        // Not signed in / session expired / server error: keep showing local entries.
        setPersonalExpenses(readLocal());
        return;
      }
      const data = await res.json();
      if (data.tableMissing) {
        setPersonalExpenses(readLocal());
        return;
      }

      // One-time migration: move browser-saved personal spends into Supabase
      // so they sync across devices. Runs once per trip+user per session.
      // Idempotent and clears the local copy only after cloud confirmation
      // (see src/lib/personalExpensesMigration.ts).
      if (readLocal().length > 0 && !migratedPersonalKeysRef.current.has(localKey)) {
        migratedPersonalKeysRef.current.add(localKey);
        const { failed } = await migrateLocalPersonalExpenses(tripId, userId, {
          fetchFn: authedFetch as unknown as typeof fetch,
          getLocal: readLocal,
          setLocal: (items) => localStorage.setItem(localKey, JSON.stringify(items)),
          clearLocal: () => localStorage.removeItem(localKey),
          backupLocal: (items) => {
            // Keep a permanent copy (merged by id) in case anything goes wrong later.
            const bKey = `personal_spends_backup_${tripId}_${userId}`;
            const prev: PersonalExpense[] = JSON.parse(localStorage.getItem(bKey) || '[]');
            const have = new Set(prev.map((p) => p.id));
            localStorage.setItem(bKey, JSON.stringify([...prev, ...items.filter((i) => !have.has(i.id))]));
          },
        });
        if (failed.length === 0) {
          const refresh = await authedFetch(`/api/trips/${tripId}/personal-expenses?userId=${userId}`);
          const refreshData = await refresh.json();
          setPersonalExpenses(refreshData.personalExpenses || []);
          return;
        }
        // Keep whatever failed in localStorage and show it alongside the
        // cloud copy; the next load will retry the upload.
        migratedPersonalKeysRef.current.delete(localKey);
        setPersonalExpenses([...(data.personalExpenses || []), ...failed]);
        return;
      }

      setPersonalExpenses(data.personalExpenses || []);
    } catch {
      setPersonalExpenses(readLocal());
    }
  }, []);

  useEffect(() => {
    if (activeTrip?.id && profile?.id) {
      fetchPersonalExpenses(activeTrip.id, profile.id);
    } else {
      setPersonalExpenses([]);
    }
  }, [activeTrip?.id, profile?.id, fetchPersonalExpenses]);

  // Ask first-time logged-in users (without a UPI ID saved yet) to optionally add one
  useEffect(() => {
    if (!profile?.id) return;
    if (profile.upi_id) {
      setShowFirstLoginUpiPrompt(false);
      return;
    }
    const dismissed = localStorage.getItem(`upi_prompt_dismissed_${profile.id}`);
    if (!dismissed) {
      setFirstLoginUpiInput('');
      setFirstLoginUpiError('');
      setShowFirstLoginUpiPrompt(true);
    }
  }, [profile?.id, profile?.upi_id]);

  // Initial load when user logs in (keyed by profile?.id so UPI edits don't reset active trip)
  const profileId = profile?.id;
  useEffect(() => {
    if (!profileId) return;

    async function init() {
      setInitializingTrips(true);
      try {
        const trips = await fetchMyTrips(profileId!);

        // Check URL query parameters for ?join=CODE
        const params = new URLSearchParams(window.location.search);
        const joinCode = params.get('join');

        if (joinCode) {
          try {
            const res = await fetch(`/api/trips?code=${joinCode}`);
            const data = await res.json();
            if (data.trip) {
              // Join this trip in Supabase
              await fetch(`/api/trips/${data.trip.id}/join`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ userId: profileId! }),
              });
              await fetchMyTrips(profileId!);
              await fetchTripDetails(data.trip.id);
              localStorage.setItem(`last_trip_${profileId}`, data.trip.id);
              return;
            }
          } catch (e) {
            console.error('Failed to auto-join trip:', e);
          }
        }

        if (trips.length > 0) {
          const savedTripId = localStorage.getItem(`last_trip_${profileId}`);
          const targetTrip = trips.find((t: Trip) => t.id === savedTripId) || trips[0];
          await fetchTripDetails(targetTrip.id);
          localStorage.setItem(`last_trip_${profileId}`, targetTrip.id);
        }
      } finally {
        setInitializingTrips(false);
      }
    }

    init();
  }, [profileId, fetchMyTrips, fetchTripDetails]);

  if (authLoading) {
    return (
      <div className="min-h-screen bg-slate-900 flex flex-col items-center justify-center text-white p-4">
        <Loader2 className="w-10 h-10 animate-spin text-blue-500 mb-3" />
        <p className="text-sm text-slate-300 font-medium">Connecting to Supabase Cloud...</p>
      </div>
    );
  }

  if (!user || !profile) {
    return <AuthScreen />;
  }

  // Add Expense
  const handleAddExpense = async (expenseData: {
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
  }) => {
    if (!activeTrip) return;
    if (activeTrip.status === 'paused') {
      alert('This trip is currently paused by admin. New expenses cannot be added.');
      return;
    }
    const res = await fetch(`/api/trips/${activeTrip.id}/expenses`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...expenseData,
        createdBy: profile.id,
      }),
    });
    if (!res.ok) {
      const errData = await res.json();
      throw new Error(errData.error || 'Failed to add expense');
    }
    await fetchTripDetails(activeTrip.id, { silent: true });
  };

  // Update Expense (Trip Host only)
  const handleUpdateExpense = async (
    expenseId: string,
    expenseData: {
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
  ) => {
    if (!activeTrip) return;
    const res = await fetch(`/api/trips/${activeTrip.id}/expenses/${expenseId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...expenseData,
        requesterId: profile.id,
      }),
    });
    if (!res.ok) {
      const errData = await res.json();
      throw new Error(errData.error || 'Failed to update expense');
    }
    await fetchTripDetails(activeTrip.id, { silent: true });
  };

  // Delete Expense
  const handleDeleteExpense = async (expenseId: string) => {
    if (!activeTrip) return;
    const res = await fetch(
      `/api/trips/${activeTrip.id}/expenses/${expenseId}?userId=${profile.id}`,
      { method: 'DELETE' }
    );
    if (!res.ok) {
      const data = await res.json();
      alert(data.error || 'Failed to delete');
      return;
    }
    await fetchTripDetails(activeTrip.id, { silent: true });
  };

  // Raise Concern
  const handleRaiseConcern = async (expenseId: string, message: string) => {
    if (!activeTrip) return;
    const res = await fetch(`/api/trips/${activeTrip.id}/concerns`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        expenseId,
        raisedBy: profile.id,
        raisedByName: profile.full_name,
        message,
      }),
    });
    if (!res.ok) throw new Error('Failed to raise concern');
    await fetchTripDetails(activeTrip.id, { silent: true });
  };

  // Resolve Concern
  const handleResolveConcern = async (concernId: string) => {
    if (!activeTrip) return;
    const res = await fetch(`/api/trips/${activeTrip.id}/concerns/${concernId}`, {
      method: 'PATCH',
    });
    if (!res.ok) throw new Error('Failed to resolve concern');
    await fetchTripDetails(activeTrip.id, { silent: true });
  };

  // Record Settlement (Pay -> pending, Receive Request -> requested, Recipient Direct Confirm -> approved)
  const handleRecordSettlement = async (settlementData: {
    fromUser: string;
    toUser: string;
    amount: number;
    paymentMode: 'cash' | 'online';
    notes?: string;
    status: 'requested' | 'pending' | 'approved';
    autoApprove?: boolean;
  }) => {
    if (!activeTrip) return;
    const res = await fetch(`/api/trips/${activeTrip.id}/settlements`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...settlementData,
        initiatedBy: profile.id,
      }),
    });
    if (!res.ok) {
      const errData = await res.json();
      throw new Error(errData.error || 'Failed to record settlement');
    }
    await fetchTripDetails(activeTrip.id, { silent: true });
  };

  // Update Settlement Status (requested -> pending -> approved | rejected)
  const handleUpdateSettlementStatus = async (
    settlementId: string,
    status: 'pending' | 'approved' | 'rejected'
  ): Promise<boolean> => {
    if (!activeTrip) return false;
    const res = await fetch(`/api/trips/${activeTrip.id}/settlements/${settlementId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        status,
        resolvedBy: profile.id,
      }),
    });
    if (!res.ok) {
      const data = await res.json();
      alert(data.error || 'Failed to update settlement');
      return false;
    }
    await fetchTripDetails(activeTrip.id, { silent: true });
    return true;
  };

  // Create Trip
  const handleCreateTrip = async (data: {
    name: string;
    description?: string;
    currency: string;
    memberUserIds: string[];
  }) => {
    const res = await fetch('/api/trips', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...data,
        creatorId: profile.id,
      }),
    });
    if (!res.ok) throw new Error('Failed to create trip');
    const result = await res.json();

    localStorage.setItem(`last_trip_${profile.id}`, result.trip.id);
    await fetchMyTrips(profile.id);
    await fetchTripDetails(result.trip.id);
  };

  // Add registered member
  const handleAddMember = async (userId: string) => {
    if (!activeTrip) return;
    const res = await fetch(`/api/trips/${activeTrip.id}/join`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId }),
    });
    if (!res.ok) throw new Error('Failed to add member');
    await fetchTripDetails(activeTrip.id, { silent: true });
  };

  // Remove member (Trip Hoster only)
  const handleRemoveMember = async (memberId: string) => {
    if (!activeTrip) return;
    const res = await fetch(
      `/api/trips/${activeTrip.id}/members/${memberId}?requesterId=${profile.id}`,
      { method: 'DELETE' }
    );
    if (!res.ok) {
      const data = await res.json();
      alert(data.error || 'Failed to remove member');
      return;
    }
    await fetchTripDetails(activeTrip.id, { silent: true });
  };

  // Create Trip Pool
  const handleCreatePool = async (data: {
    name: string;
    holderId: string;
    contributions: {
      contributorId: string;
      amount: number;
      paymentMode: 'cash' | 'online';
    }[];
  }) => {
    if (!activeTrip) return;
    const res = await fetch(`/api/trips/${activeTrip.id}/pools`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...data,
        createdBy: profile.id,
      }),
    });
    if (!res.ok) {
      const errData = await res.json();
      throw new Error(errData.error || 'Failed to create pool');
    }
    await fetchTripDetails(activeTrip.id, { silent: true });
  };

  // Add deposit to existing pool
  const handleAddPoolDeposit = async (
    poolId: string,
    data: {
      contributorId: string;
      amount: number;
      paymentMode: 'cash' | 'online';
      notes?: string;
    }
  ) => {
    if (!activeTrip) return;
    const res = await fetch(`/api/trips/${activeTrip.id}/pools/${poolId}/contributions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
    if (!res.ok) {
      const errData = await res.json();
      throw new Error(errData.error || 'Failed to add deposit');
    }
    await fetchTripDetails(activeTrip.id, { silent: true });
  };

  // Delete empty pool
  const handleDeletePool = async (poolId: string) => {
    if (!activeTrip) return;
    if (!confirm('Delete this empty pool?')) return;
    const res = await fetch(`/api/trips/${activeTrip.id}/pools/${poolId}`, {
      method: 'DELETE',
    });
    if (!res.ok) {
      const errData = await res.json();
      alert(errData.error || 'Failed to delete pool');
      return;
    }
    await fetchTripDetails(activeTrip.id, { silent: true });
  };

  // Private Personal Expense handlers (invisible to other members)
  const handleAddPersonalExpense = async (data: {
    title: string;
    amount: number;
    paymentMode: 'cash' | 'online';
    category: string;
    notes?: string;
    date: string;
  }) => {
    if (!activeTrip) return;
    const res = await authedFetch(`/api/trips/${activeTrip.id}/personal-expenses`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...data,
        userId: profile.id,
      }),
    });
    if (!res.ok) {
      const errData = await res.json();
      throw new Error(errData.error || 'Failed to save personal spend');
    }
    const resData = await res.json();
    if (resData.tableMissing) {
      const key = `personal_spends_${activeTrip.id}_${profile.id}`;
      const existing: PersonalExpense[] = JSON.parse(localStorage.getItem(key) || '[]');
      const created: PersonalExpense = {
        id: `local-${Date.now()}`,
        tripId: activeTrip.id,
        userId: profile.id,
        title: data.title,
        amount: data.amount,
        paymentMode: data.paymentMode,
        category: data.category,
        notes: data.notes,
        date: data.date,
        createdAt: new Date().toISOString(),
      };
      const updated = [created, ...existing];
      localStorage.setItem(key, JSON.stringify(updated));
      setPersonalExpenses(updated);
      return;
    }
    await fetchPersonalExpenses(activeTrip.id, profile.id);
  };

  const handleDeletePersonalExpense = async (expenseId: string) => {
    if (!activeTrip) return;
    if (expenseId.startsWith('local-')) {
      const key = `personal_spends_${activeTrip.id}_${profile.id}`;
      const existing: PersonalExpense[] = JSON.parse(localStorage.getItem(key) || '[]');
      const updated = existing.filter((p) => p.id !== expenseId);
      localStorage.setItem(key, JSON.stringify(updated));
      setPersonalExpenses(updated);
      return;
    }
    const res = await authedFetch(
      `/api/trips/${activeTrip.id}/personal-expenses/${expenseId}?userId=${profile.id}`,
      { method: 'DELETE' }
    );
    if (!res.ok) {
      alert('Failed to delete personal spend');
      return;
    }
    await fetchPersonalExpenses(activeTrip.id, profile.id);
  };

  // Quick Settle from Balances tab (opens Settlement Modal on Card 3)
  const handleQuickSettle = (fromId: string, toId: string, amount: number) => {
    setQuickSettleDraft({ fromUser: fromId, toUser: toId, amount });
    setActiveTab('settlements');
    setShowSettlementModal(true);
  };

  // Update UPI ID and refresh active trip members
  const handleUpdateUpiId = async (newUpiId: string) => {
    const res = await updateUpiId(newUpiId);
    if (!res.error && activeTrip) {
      await fetchTripDetails(activeTrip.id, { silent: true });
    }
    return res;
  };

  // Open Pay via UPI modal from Balances debt card
  const handlePayViaUpiFromDebt = (debt: SimplifiedDebt) => {
    if (!activeTrip) return;
    const recipient = activeTrip.members.find((m) => m.id === debt.toMemberId);
    setUpiPayTarget({
      recipientId: debt.toMemberId,
      recipientUsername: debt.toUsername || debt.toMemberName,
      recipientName: debt.toMemberName,
      recipientUpiId: debt.toUpiId || recipient?.upiId || null,
      amount: debt.amount,
      confirmLabel: "I've Paid — Send for Approval",
    });
  };

  // Creditor sends a 3-step 'requested' payment alert from Balances debt card
  const handleRequestPayFromDebt = async (debt: SimplifiedDebt) => {
    await handleRecordSettlement({
      fromUser: debt.fromMemberId,
      toUser: debt.toMemberId,
      amount: debt.amount,
      paymentMode: 'online',
      notes: 'Payment requested from Balances',
      status: 'requested',
    });
    showToast(`Payment request sent to @${debt.fromUsername || debt.fromMemberName}!`);
  };

  // Creditor directly confirms they received the money (skips approval -> logged as 'approved')
  const handleDirectConfirmSettledFromDebt = async (debt: SimplifiedDebt) => {
    await handleRecordSettlement({
      fromUser: debt.fromMemberId,
      toUser: debt.toMemberId,
      amount: debt.amount,
      paymentMode: 'online',
      notes: 'Confirmed settled directly by recipient',
      status: 'approved',
      autoApprove: true,
    });
    showToast(`Settled ${activeTrip?.currency || '₹'}${debt.amount.toLocaleString()} with @${debt.fromUsername || debt.fromMemberName}!`);
  };

  // Open Pay via UPI modal from an incoming payment request in SettlementsTab
  const handlePayRequestViaUpi = (settlement: Settlement, recipient?: Member) => {
    setUpiPayTarget({
      recipientId: settlement.toUser,
      recipientUsername: recipient?.username || recipient?.name || 'friend',
      recipientName: recipient?.name || recipient?.username || 'friend',
      recipientUpiId: recipient?.upiId || null,
      amount: settlement.amount,
      settlementIdToAdvance: settlement.id,
      confirmLabel: "I've Paid — Mark Payment Done",
    });
  };

  // Pending settlement approvals & payment requests count for badge
  const pendingApprovalsForMe = settlements.filter(
    (s) =>
      (s.status === 'pending' && s.toUser === profile.id) ||
      (s.status === 'requested' && s.fromUser === profile.id)
  ).length;

  const isTripPaused = activeTrip?.status === 'paused';

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col font-sans">
      {/* Top Navbar */}
      <Navbar
        trip={activeTrip}
        currentUser={profile}
        onOpenCreateTrip={() => setShowCreateTrip(true)}
        onOpenAddMember={() => setShowAddMember(true)}
        onOpenAdmin={() => setShowAdminModal(true)}
        onUpdateUpiId={handleUpdateUpiId}
        tripsList={tripsList}
        onSelectTrip={(id) => {
          localStorage.setItem(`last_trip_${profile.id}`, id);
          fetchTripDetails(id);
        }}
        onSignOut={signOut}
      />

      {/* Main Content */}
      <main className="flex-1 max-w-4xl w-full mx-auto px-4 pt-4 pb-24">
        {loadingTrip || (initializingTrips && !activeTrip) ? (
          <div className="flex flex-col items-center justify-center py-24 text-slate-400">
            <Loader2 className="w-8 h-8 animate-spin text-blue-600 mb-2" />
            <p className="text-sm font-medium">Loading your trip...</p>
          </div>
        ) : !activeTrip ? (
          <div className="text-center py-20 px-4 bg-white rounded-3xl border border-slate-200 shadow-sm max-w-md mx-auto space-y-4">
            <div className="w-14 h-14 rounded-2xl bg-blue-50 text-blue-600 mx-auto flex items-center justify-center">
              <Compass className="w-8 h-8" />
            </div>
            <div>
              <h2 className="text-xl font-black text-slate-900">Welcome, {profile.full_name}!</h2>
              <p className="text-xs text-blue-600 font-mono font-bold mt-0.5">Your User ID: @{profile.username}</p>
              <p className="text-xs text-slate-500 mt-2 max-w-xs mx-auto">
                You haven&apos;t joined or created any trips yet. Create your first group trip or have friends add your User ID!
              </p>
            </div>
            <button
              onClick={() => setShowCreateTrip(true)}
              className="bg-blue-600 hover:bg-blue-700 text-white font-bold px-6 py-2.5 rounded-xl text-sm shadow-md shadow-blue-500/20 active:scale-95 transition"
            >
              + Create Your First Trip
            </button>
          </div>
        ) : (
          <>
            {/* Trip Paused Alert Banner */}
            {isTripPaused && (
              <div className="mb-4 bg-amber-500/10 border-2 border-amber-400 text-amber-950 p-4 rounded-2xl flex items-center gap-3">
                <AlertTriangle className="w-6 h-6 text-amber-600 shrink-0" />
                <div>
                  <div className="font-bold text-sm">This Trip is Paused by Platform Admin</div>
                  <div className="text-xs text-amber-800">
                    Existing expenses, balances, and calculations are frozen. No new expenses can be added until resumed.
                  </div>
                </div>
              </div>
            )}

            {/* View Tab Buttons Bar */}
            <div className="bg-white p-1 rounded-2xl border border-slate-200/90 shadow-2xs mb-5 grid grid-cols-4 gap-1">
              <button
                onClick={() => setActiveTab('timeline')}
                className={`py-2.5 px-3 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 transition ${
                  activeTab === 'timeline'
                    ? 'bg-slate-900 text-white shadow-xs'
                    : 'text-slate-600 hover:bg-slate-100/70'
                }`}
              >
                <Receipt className="w-4 h-4 shrink-0" />
                <span>Timeline</span>
              </button>

              <button
                onClick={() => setActiveTab('balances')}
                className={`py-2.5 px-3 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 transition ${
                  activeTab === 'balances'
                    ? 'bg-slate-900 text-white shadow-xs'
                    : 'text-slate-600 hover:bg-slate-100/70'
                }`}
              >
                <Scale className="w-4 h-4 shrink-0" />
                <span>Balances</span>
              </button>

              <button
                onClick={() => setActiveTab('settlements')}
                className={`relative py-2.5 px-3 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 transition ${
                  activeTab === 'settlements'
                    ? 'bg-slate-900 text-white shadow-xs'
                    : 'text-slate-600 hover:bg-slate-100/70'
                }`}
              >
                <HandCoins className="w-4 h-4 shrink-0" />
                <span>Settlements</span>
                {pendingApprovalsForMe > 0 && (
                  <span className="w-2.5 h-2.5 rounded-full bg-amber-500 animate-ping absolute top-2 right-2 sm:right-4" />
                )}
                {pendingApprovalsForMe > 0 && (
                  <span className="w-2.5 h-2.5 rounded-full bg-amber-500 absolute top-2 right-2 sm:right-4" />
                )}
              </button>

              <button
                onClick={() => setActiveTab('analytics')}
                className={`py-2.5 px-3 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 transition ${
                  activeTab === 'analytics'
                    ? 'bg-slate-900 text-white shadow-xs'
                    : 'text-slate-600 hover:bg-slate-100/70'
                }`}
              >
                <BarChart3 className="w-4 h-4 shrink-0" />
                <span>Analytics</span>
              </button>
            </div>

            {/* Tab Contents */}
            {activeTab === 'timeline' && (
              <TimelineTab
                trip={activeTrip}
                expenses={expenses}
                concerns={concerns}
                pools={analytics?.poolSummaries || []}
                currentUser={profile}
                onOpenAddExpense={() => {
                  setEditingExpense(null);
                  setShowAddExpense(true);
                }}
                onOpenEditExpense={(exp) => {
                  setEditingExpense(exp);
                  setShowAddExpense(true);
                }}
                onOpenRaiseConcern={(exp) => {
                  setSelectedExpenseForConcern(exp);
                  setShowRaiseConcern(true);
                }}
                onDeleteExpense={handleDeleteExpense}
                onResolveConcern={handleResolveConcern}
              />
            )}

            {activeTab === 'balances' && analytics && (
              <BalancesTab
                trip={activeTrip}
                memberBalances={analytics.memberBalances}
                debts={analytics.debts}
                poolSummaries={analytics.poolSummaries || []}
                currentUser={profile}
                onQuickSettle={handleQuickSettle}
                onPayViaUpi={handlePayViaUpiFromDebt}
                onRequestPay={handleRequestPayFromDebt}
                onDirectConfirmSettled={handleDirectConfirmSettledFromDebt}
                onOpenCreatePool={() => {
                  setTargetPoolForDeposit(null);
                  setShowPoolModal(true);
                }}
                onOpenAddDeposit={(pool) => {
                  setTargetPoolForDeposit(pool);
                  setShowPoolModal(true);
                }}
                onDeletePool={handleDeletePool}
              />
            )}

            {activeTab === 'settlements' && (
              <SettlementsTab
                trip={activeTrip}
                settlements={settlements}
                currentUser={profile}
                onOpenSettlementModal={() => {
                  clearQuickSettleDraft();
                  setShowSettlementModal(true);
                }}
                onPayRequestViaUpi={handlePayRequestViaUpi}
                onUpdateStatus={handleUpdateSettlementStatus}
              />
            )}

            {activeTab === 'analytics' && analytics && (
              <AnalyticsTab
                trip={activeTrip}
                analytics={analytics}
                currentUser={profile}
                expenses={expenses}
                personalExpenses={personalExpenses}
                showPersonalStatement={showPersonalStatement}
                onTogglePersonalStatement={setShowPersonalStatement}
                onDeletePersonalExpense={handleDeletePersonalExpense}
              />
            )}
          </>
        )}
      </main>

      {/* Floating Action Button: Personal Spend only inside Personal Statement, Add Expense everywhere else */}
      {activeTrip && (
        <div className="fixed bottom-6 right-6 z-40">
          {activeTab === 'analytics' && showPersonalStatement ? (
            <button
              onClick={() => setShowAddPersonalExpense(true)}
              className="flex items-center gap-2 bg-slate-900 hover:bg-slate-800 text-white font-bold py-3.5 px-5 rounded-2xl shadow-xl shadow-slate-900/25 active:scale-95 transition-all"
            >
              <Lock className="w-4 h-4 text-slate-300" />
              <span className="text-sm">+ Personal Spend</span>
            </button>
          ) : (
            !isTripPaused && (
              <button
                onClick={() => {
                  setEditingExpense(null);
                  setShowAddExpense(true);
                }}
                className="flex items-center gap-2 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white font-bold py-3.5 px-5 rounded-2xl shadow-xl shadow-blue-500/30 active:scale-95 transition-all"
              >
                <Plus className="w-5 h-5 stroke-[2.5]" />
                <span className="text-sm">Add Expense</span>
              </button>
            )
          )}
        </div>
      )}

      {/* Modals */}
      {activeTrip && (
        <>
          <AddExpenseModal
            trip={activeTrip}
            currentUser={profile}
            pools={analytics?.poolSummaries || []}
            editingExpense={editingExpense}
            isOpen={showAddExpense}
            onClose={() => {
              setShowAddExpense(false);
              setEditingExpense(null);
            }}
            onAddExpense={handleAddExpense}
            onUpdateExpense={handleUpdateExpense}
          />

          <AddPersonalExpenseModal
            trip={activeTrip}
            isOpen={showAddPersonalExpense}
            onClose={() => setShowAddPersonalExpense(false)}
            onAddPersonalExpense={handleAddPersonalExpense}
          />

          <RaiseConcernModal
            trip={activeTrip}
            expense={selectedExpenseForConcern}
            currentUser={profile}
            isOpen={showRaiseConcern}
            onClose={() => {
              setShowRaiseConcern(false);
              setSelectedExpenseForConcern(null);
            }}
            onSubmitConcern={handleRaiseConcern}
          />

          <AddMemberModal
            trip={activeTrip}
            currentUser={profile}
            isOpen={showAddMember}
            onClose={() => setShowAddMember(false)}
            onAddMember={handleAddMember}
            onRemoveMember={handleRemoveMember}
          />

          <PoolModal
            trip={activeTrip}
            currentUser={profile}
            isOpen={showPoolModal}
            targetPool={targetPoolForDeposit}
            onClose={() => {
              setShowPoolModal(false);
              setTargetPoolForDeposit(null);
            }}
            onCreatePool={handleCreatePool}
            onAddDeposit={handleAddPoolDeposit}
          />

          <SettlementModal
            trip={activeTrip}
            currentUser={profile}
            debts={analytics?.debts || []}
            memberBalances={analytics?.memberBalances || []}
            isOpen={showSettlementModal}
            quickSettleDraft={quickSettleDraft}
            onClose={() => {
              setShowSettlementModal(false);
              clearQuickSettleDraft();
            }}
            onSubmitSettlement={handleRecordSettlement}
          />
        </>
      )}

      <CreateTripModal
        isOpen={showCreateTrip}
        onClose={() => setShowCreateTrip(false)}
        currentUser={profile}
        onCreateTrip={handleCreateTrip}
      />

      <AdminModal
        isOpen={showAdminModal}
        onClose={() => setShowAdminModal(false)}
        onTripUpdated={() => {
          if (profile) {
            fetchMyTrips(profile.id);
            if (activeTrip) fetchTripDetails(activeTrip.id, { silent: true });
          }
        }}
      />

      {/* UPI Payment Modal (Deep link + QR + Confirm) */}
      {activeTrip && upiPayTarget && (
        <UpiPayModal
          recipientUsername={upiPayTarget.recipientUsername}
          recipientName={upiPayTarget.recipientName}
          recipientUpiId={upiPayTarget.recipientUpiId}
          amount={upiPayTarget.amount}
          currency={activeTrip.currency}
          confirmLabel={upiPayTarget.confirmLabel}
          onClose={() => setUpiPayTarget(null)}
          onConfirmPaid={async () => {
            if (upiPayTarget.settlementIdToAdvance) {
              const ok = await handleUpdateSettlementStatus(upiPayTarget.settlementIdToAdvance, 'pending');
              if (!ok) {
                throw new Error('Could not mark payment as done.');
              }
              showToast(`Marked paid to @${upiPayTarget.recipientUsername}! Waiting for their confirmation.`);
            } else {
              await handleRecordSettlement({
                fromUser: profile.id,
                toUser: upiPayTarget.recipientId,
                amount: upiPayTarget.amount,
                paymentMode: 'online',
                notes: 'Paid via UPI',
                status: 'pending',
              });
              showToast(`Payment sent for @${upiPayTarget.recipientUsername}'s approval!`);
            }
            setUpiPayTarget(null);
          }}
        />
      )}

      {/* First-Login UPI ID Setup Prompt */}
      {showFirstLoginUpiPrompt && !profile.upi_id && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs">
          <div className="w-full max-w-sm bg-white rounded-3xl shadow-2xl border border-slate-200 overflow-hidden p-5 space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-2xl bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-600 shrink-0">
                  <Smartphone className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-slate-900 text-sm">Add your UPI ID</h3>
                  <p className="text-[11px] text-slate-500">So trip friends can pay you in 1 tap</p>
                </div>
              </div>
              <button
                type="button"
                aria-label="Skip UPI setup"
                onClick={() => {
                  localStorage.setItem(`upi_prompt_dismissed_${profile.id}`, '1');
                  setShowFirstLoginUpiPrompt(false);
                }}
                className="p-1.5 rounded-full text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setFirstLoginUpiError('');
                if (!firstLoginUpiInput.trim()) {
                  setFirstLoginUpiError('Enter your UPI ID or tap Skip.');
                  return;
                }
                setFirstLoginUpiSaving(true);
                const res = await handleUpdateUpiId(firstLoginUpiInput);
                setFirstLoginUpiSaving(false);
                if (res.error) {
                  setFirstLoginUpiError(res.error);
                } else {
                  setShowFirstLoginUpiPrompt(false);
                  showToast('UPI ID saved! Friends can now pay you directly.');
                }
              }}
              className="space-y-3"
            >
              <input
                type="text"
                value={firstLoginUpiInput}
                onChange={(e) => setFirstLoginUpiInput(e.target.value.trim().toLowerCase())}
                placeholder="e.g. yourname@okaxis or 9876543210@ybl"
                className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-2xl text-sm font-mono text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />

              {firstLoginUpiError && (
                <p className="text-xs font-semibold text-rose-600">{firstLoginUpiError}</p>
              )}

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    localStorage.setItem(`upi_prompt_dismissed_${profile.id}`, '1');
                    setShowFirstLoginUpiPrompt(false);
                  }}
                  className="px-4 py-2.5 rounded-2xl border border-slate-200 text-xs font-bold text-slate-600 hover:bg-slate-50 transition"
                >
                  Skip for now
                </button>
                <button
                  type="submit"
                  disabled={firstLoginUpiSaving}
                  className="flex-1 py-2.5 px-4 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm transition disabled:opacity-60"
                >
                  {firstLoginUpiSaving ? 'Saving...' : 'Save UPI ID'}
                </button>
              </div>
              <p className="text-[11px] text-slate-400 text-center">
                You can update this anytime from your profile menu.
              </p>
            </form>
          </div>
        </div>
      )}

      {/* Action Confirmation Toast */}
      {actionToast && (
        <div className="fixed bottom-24 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-2xl bg-slate-900 text-white text-xs font-bold shadow-xl border border-slate-700 animate-in fade-in slide-in-from-bottom-2 duration-150">
          {actionToast}
        </div>
      )}
    </div>
  );
}

export default function Home() {
  return (
    <AuthProvider>
      <MainApp />
    </AuthProvider>
  );
}
