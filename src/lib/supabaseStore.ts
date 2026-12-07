import { supabase } from '@/lib/supabaseClient';
import type { SupabaseClient } from '@supabase/supabase-js';
import { Trip, Member, Expense, Concern, Settlement, Pool, PoolContribution, PersonalExpense } from '@/types';
import { calculateAnalytics } from '@/lib/calculations';

const COLORS = ['#3b82f6', '#10b981', '#ec4899', '#f59e0b', '#8b5cf6', '#06b6d4', '#f97316', '#14b8a6', '#6366f1'];

// Only a genuinely missing table counts. Matching on the table name in the message is wrong:
// RLS violations and duplicate-key errors also mention "personal_expenses".
function isTableMissing(error: { code?: string; message?: string }): boolean {
  return error.code === 'PGRST205' || error.code === '42P01' || /could not find the table/i.test(error.message || '');
}

export const supabaseDb = {
  // Get all trips for a specific user
  async getTripsForUser(userId: string): Promise<Trip[]> {
    // Find all trip_ids the user is a member of
    const { data: memberRows, error: memberErr } = await supabase
      .from('trip_members')
      .select('trip_id')
      .eq('user_id', userId);

    if (memberErr || !memberRows || memberRows.length === 0) {
      return [];
    }

    const tripIds = memberRows.map((r) => r.trip_id);

    // Fetch trip details
    const { data: trips, error: tripsErr } = await supabase
      .from('trips')
      .select('*')
      .in('id', tripIds)
      .order('created_at', { ascending: false });

    if (tripsErr || !trips) {
      return [];
    }

    // For each trip, load its members
    const result: Trip[] = [];
    for (const t of trips) {
      const members = await this.getTripMembers(t.id);
      result.push({
        id: t.id,
        code: t.code,
        name: t.name,
        description: t.description,
        currency: t.currency || '₹',
        status: t.status || 'active',
        createdBy: t.created_by,
        createdAt: t.created_at,
        members,
      });
    }

    return result;
  },

  // Get trip by Code
  async getTripByCode(code: string): Promise<Trip | null> {
    const { data, error } = await supabase
      .from('trips')
      .select('*')
      .ilike('code', code.trim())
      .single();

    if (error || !data) return null;

    const members = await this.getTripMembers(data.id);
    return {
      id: data.id,
      code: data.code,
      name: data.name,
      description: data.description,
      currency: data.currency || '₹',
      status: data.status || 'active',
      createdBy: data.created_by,
      createdAt: data.created_at,
      members,
    };
  },

  // Get members of a trip
  async getTripMembers(tripId: string): Promise<Member[]> {
    let { data, error } = await supabase
      .from('trip_members')
      .select('user_id, joined_at, profiles(id, username, full_name, email, avatar_url, upi_id)')
      .eq('trip_id', tripId)
      .order('joined_at', { ascending: true });

    // Graceful fallback if profiles.upi_id migration has not been run yet
    if (error) {
      const fallback = await supabase
        .from('trip_members')
        .select('user_id, joined_at, profiles(id, username, full_name, email, avatar_url)')
        .eq('trip_id', tripId)
        .order('joined_at', { ascending: true });
      data = fallback.data as any;
      error = fallback.error;
    }

    if (error || !data) return [];

    return data.map((row: any, idx: number) => {
      const p = row.profiles;
      return {
        id: row.user_id,
        username: p?.username || 'user',
        name: p?.full_name || p?.username || 'Member',
        email: p?.email || '',
        avatar: p?.avatar_url,
        upiId: p?.upi_id || null,
        color: COLORS[idx % COLORS.length],
        joinedAt: row.joined_at,
      };
    });
  },

  // Get full trip details (members, expenses, concerns, settlements, analytics)
  async getTripWithDetails(tripId: string) {
    const { data: tripRow, error: tripErr } = await supabase
      .from('trips')
      .select('*')
      .eq('id', tripId)
      .single();

    if (tripErr || !tripRow) return null;

    const members = await this.getTripMembers(tripId);

    // Load expenses
    const { data: expRows } = await supabase
      .from('expenses')
      .select('*')
      .eq('trip_id', tripId)
      .order('date', { ascending: false });

    const expenses: Expense[] = (expRows || []).map((e: any) => ({
      id: e.id,
      tripId: e.trip_id,
      title: e.title,
      amount: parseFloat(e.amount),
      paidBy: e.paid_by,
      poolId: e.pool_id || null,
      splitBetween: e.split_between || [],
      splitAmounts: e.split_amounts || null,
      paymentMode: e.payment_mode || 'online',
      remarks: e.remarks || '',
      category: e.category || 'General',
      date: e.date,
      createdAt: e.created_at,
      createdBy: e.created_by,
    }));

    // Load settlements
    const { data: setRows } = await supabase
      .from('settlements')
      .select('*')
      .eq('trip_id', tripId)
      .order('created_at', { ascending: false });

    const settlements: Settlement[] = (setRows || []).map((s: any) => ({
      id: s.id,
      tripId: s.trip_id,
      fromUser: s.from_user,
      toUser: s.to_user,
      amount: parseFloat(s.amount),
      paymentMode: s.payment_mode || 'online',
      notes: s.notes || '',
      status: s.status,
      createdAt: s.created_at,
      resolvedAt: s.resolved_at,
      resolvedBy: s.resolved_by,
    }));

    // Load concerns
    const { data: conRows } = await supabase
      .from('concerns')
      .select('*')
      .eq('trip_id', tripId)
      .order('created_at', { ascending: false });

    const concerns: Concern[] = (conRows || []).map((c: any) => ({
      id: c.id,
      expenseId: c.expense_id,
      tripId: c.trip_id,
      raisedBy: c.raised_by,
      raisedByName: c.raised_by_name,
      message: c.message,
      resolved: c.resolved,
      createdAt: c.created_at,
    }));

    // Load pools & contributions (graceful fallback if schema not yet migrated)
    let pools: Pool[] = [];
    try {
      const { data: poolRows, error: poolErr } = await supabase
        .from('pools')
        .select('*')
        .eq('trip_id', tripId)
        .order('created_at', { ascending: false });

      if (!poolErr && poolRows && poolRows.length > 0) {
        const { data: contribRows } = await supabase
          .from('pool_contributions')
          .select('*')
          .eq('trip_id', tripId)
          .order('created_at', { ascending: false });

        const contribByPool = new Map<string, PoolContribution[]>();
        (contribRows || []).forEach((c: any) => {
          const item: PoolContribution = {
            id: c.id,
            poolId: c.pool_id,
            tripId: c.trip_id,
            contributorId: c.contributor_id,
            amount: parseFloat(c.amount),
            paymentMode: c.payment_mode || 'cash',
            notes: c.notes || '',
            createdAt: c.created_at,
          };
          const list = contribByPool.get(c.pool_id) || [];
          list.push(item);
          contribByPool.set(c.pool_id, list);
        });

        pools = poolRows.map((p: any) => ({
          id: p.id,
          tripId: p.trip_id,
          name: p.name,
          holderId: p.holder_id,
          createdBy: p.created_by,
          createdAt: p.created_at,
          contributions: contribByPool.get(p.id) || [],
        }));
      }
    } catch (e) {
      console.warn('Pools table not queried:', e);
    }

    const trip: Trip = {
      id: tripRow.id,
      code: tripRow.code,
      name: tripRow.name,
      description: tripRow.description,
      currency: tripRow.currency || '₹',
      status: tripRow.status || 'active',
      createdBy: tripRow.created_by,
      createdAt: tripRow.created_at,
      members,
    };

    const analytics = calculateAnalytics(members, expenses, settlements, pools);

    return {
      trip,
      expenses,
      settlements,
      concerns,
      pools,
      analytics,
    };
  },

  // Create Trip
  async createTrip(data: {
    name: string;
    description?: string;
    currency: string;
    creatorId: string;
    memberUserIds: string[];
  }): Promise<Trip | null> {
    const randomCode = Math.random().toString(36).substring(2, 8).toUpperCase();

    const { data: tripRow, error: tripErr } = await supabase
      .from('trips')
      .insert({
        code: randomCode,
        name: data.name.trim(),
        description: data.description?.trim() || '',
        currency: data.currency || '₹',
        created_by: data.creatorId,
      })
      .select()
      .single();

    if (tripErr || !tripRow) {
      console.error('Error inserting trip:', tripErr);
      return null;
    }

    // Insert members
    const allUserIds = Array.from(new Set([data.creatorId, ...data.memberUserIds]));
    const memberInserts = allUserIds.map((uId) => ({
      trip_id: tripRow.id,
      user_id: uId,
    }));

    await supabase.from('trip_members').insert(memberInserts);

    const members = await this.getTripMembers(tripRow.id);

    return {
      id: tripRow.id,
      code: tripRow.code,
      name: tripRow.name,
      description: tripRow.description,
      currency: tripRow.currency,
      createdBy: tripRow.created_by,
      createdAt: tripRow.created_at,
      members,
    };
  },

  // Add Member
  async addMember(tripId: string, userId: string): Promise<boolean> {
    const { error } = await supabase.from('trip_members').insert({
      trip_id: tripId,
      user_id: userId,
    });
    return !error;
  },

  // Remove Member (Trip Hoster only, blocked if member has financial history in trip)
  async removeMember(tripId: string, targetUserId: string, requesterId: string): Promise<{ success: boolean; error?: string; status?: number }> {
    const { data: tripRow, error: tripErr } = await supabase
      .from('trips')
      .select('id, created_by')
      .eq('id', tripId)
      .single();

    if (tripErr || !tripRow) {
      return { success: false, error: 'Trip not found', status: 404 };
    }
    if (tripRow.created_by !== requesterId) {
      return { success: false, error: 'Only the Trip Hoster can remove members.', status: 403 };
    }
    if (targetUserId === tripRow.created_by) {
      return { success: false, error: 'Trip Hoster cannot remove themselves from the trip.', status: 400 };
    }

    // Safety check: ensure member is not tied to existing expenses, settlements, or pools
    const { data: expRows } = await supabase
      .from('expenses')
      .select('id, paid_by, split_between')
      .eq('trip_id', tripId);

    const hasExpense = (expRows || []).some(
      (e: any) => e.paid_by === targetUserId || (e.split_between || []).includes(targetUserId)
    );
    if (hasExpense) {
      return {
        success: false,
        error: 'Cannot remove a member who is already included in trip expenses.',
        status: 400,
      };
    }

    const { data: setRows } = await supabase
      .from('settlements')
      .select('id, from_user, to_user')
      .eq('trip_id', tripId);

    const hasSettlement = (setRows || []).some(
      (s: any) => s.from_user === targetUserId || s.to_user === targetUserId
    );
    if (hasSettlement) {
      return {
        success: false,
        error: 'Cannot remove a member who has settlement records in this trip.',
        status: 400,
      };
    }

    try {
      const { data: poolRows } = await supabase
        .from('pools')
        .select('id, holder_id')
        .eq('trip_id', tripId);
      if ((poolRows || []).some((p: any) => p.holder_id === targetUserId)) {
        return {
          success: false,
          error: 'Cannot remove a member who is holding a Trip Pool.',
          status: 400,
        };
      }

      const { data: contribRows } = await supabase
        .from('pool_contributions')
        .select('id, contributor_id')
        .eq('trip_id', tripId);
      if ((contribRows || []).some((c: any) => c.contributor_id === targetUserId)) {
        return {
          success: false,
          error: 'Cannot remove a member who has deposits in a Trip Pool.',
          status: 400,
        };
      }
    } catch {
      // ignore if pools table not yet created
    }

    const { error: delErr } = await supabase
      .from('trip_members')
      .delete()
      .eq('trip_id', tripId)
      .eq('user_id', targetUserId);

    if (delErr) {
      return { success: false, error: delErr.message, status: 500 };
    }
    return { success: true };
  },

  // Add Expense (enforces payer & pool permissions on backend)
  async addExpense(expenseData: {
    tripId: string;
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
    createdBy: string;
  }) {
    const { data: tripRow, error: tripErr } = await supabase
      .from('trips')
      .select('id, created_by')
      .eq('id', expenseData.tripId)
      .single();

    if (tripErr || !tripRow) {
      throw new Error('Trip not found');
    }

    const isHost = tripRow.created_by === expenseData.createdBy;
    let resolvedPaidBy = expenseData.paidBy;

    if (expenseData.poolId) {
      const { data: poolRow, error: poolErr } = await supabase
        .from('pools')
        .select('id, holder_id')
        .eq('id', expenseData.poolId)
        .eq('trip_id', expenseData.tripId)
        .single();

      if (poolErr || !poolRow) {
        throw new Error('Selected pool not found');
      }
      if (!isHost && poolRow.holder_id !== expenseData.createdBy) {
        throw new Error('Only the pool holder or trip host can pay from this pool.');
      }
      resolvedPaidBy = poolRow.holder_id;
    } else if (!isHost && resolvedPaidBy !== expenseData.createdBy) {
      throw new Error('Only the trip host can log an expense paid by another member.');
    }

    const insertPayload: Record<string, any> = {
      trip_id: expenseData.tripId,
      title: expenseData.title,
      amount: expenseData.amount,
      paid_by: resolvedPaidBy,
      split_between: expenseData.splitBetween,
      payment_mode: expenseData.paymentMode,
      remarks: expenseData.remarks || '',
      category: expenseData.category || 'General',
      date: expenseData.date,
      created_by: expenseData.createdBy,
    };
    if (expenseData.poolId) {
      insertPayload.pool_id = expenseData.poolId;
    }
    if (expenseData.splitAmounts && Object.keys(expenseData.splitAmounts).length > 0) {
      insertPayload.split_amounts = expenseData.splitAmounts;
    }

    const { data, error } = await supabase
      .from('expenses')
      .insert(insertPayload)
      .select()
      .single();

    if (error) throw error;
    return data;
  },

  // Update Expense (Trip Host only)
  async updateExpense(expenseData: {
    tripId: string;
    expenseId: string;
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
    requesterId: string;
  }) {
    const { data: tripRow, error: tripErr } = await supabase
      .from('trips')
      .select('id, created_by')
      .eq('id', expenseData.tripId)
      .single();

    if (tripErr || !tripRow) {
      throw new Error('Trip not found');
    }
    if (tripRow.created_by !== expenseData.requesterId) {
      throw new Error('Only the Trip Host can edit expenses.');
    }

    let resolvedPaidBy = expenseData.paidBy;
    if (expenseData.poolId) {
      const { data: poolRow, error: poolErr } = await supabase
        .from('pools')
        .select('id, holder_id')
        .eq('id', expenseData.poolId)
        .eq('trip_id', expenseData.tripId)
        .single();

      if (poolErr || !poolRow) {
        throw new Error('Selected pool not found');
      }
      resolvedPaidBy = poolRow.holder_id;
    }

    const updatePayload: Record<string, any> = {
      title: expenseData.title,
      amount: expenseData.amount,
      paid_by: resolvedPaidBy,
      pool_id: expenseData.poolId || null,
      split_between: expenseData.splitBetween,
      split_amounts:
        expenseData.splitAmounts && Object.keys(expenseData.splitAmounts).length > 0
          ? expenseData.splitAmounts
          : null,
      payment_mode: expenseData.paymentMode,
      remarks: expenseData.remarks || '',
      category: expenseData.category || 'General',
      date: expenseData.date,
    };

    const { data, error } = await supabase
      .from('expenses')
      .update(updatePayload)
      .eq('id', expenseData.expenseId)
      .eq('trip_id', expenseData.tripId)
      .select()
      .single();

    if (error) throw error;
    return data;
  },

  // Delete Expense
  async deleteExpense(expenseId: string, userId: string) {
    const { error } = await supabase
      .from('expenses')
      .delete()
      .eq('id', expenseId);

    if (error) throw error;
    return true;
  },

  // Add Concern
  async addConcern(data: {
    expenseId: string;
    tripId: string;
    raisedBy: string;
    raisedByName: string;
    message: string;
  }) {
    const { data: con, error } = await supabase
      .from('concerns')
      .insert({
        expense_id: data.expenseId,
        trip_id: data.tripId,
        raised_by: data.raisedBy,
        raised_by_name: data.raisedByName,
        message: data.message,
      })
      .select()
      .single();

    if (error) throw error;
    return con;
  },

  // Resolve Concern
  async resolveConcern(concernId: string) {
    const { error } = await supabase
      .from('concerns')
      .update({ resolved: true })
      .eq('id', concernId);

    if (error) throw error;
    return true;
  },

  // Record Settlement
  async recordSettlement(data: {
    tripId: string;
    fromUser: string;
    toUser: string;
    amount: number;
    paymentMode: 'cash' | 'online';
    notes?: string;
    status?: 'requested' | 'pending' | 'approved';
    resolvedBy?: string;
  }) {
    const finalStatus = data.status || 'pending';
    const isResolved = finalStatus === 'approved';
    const { data: set, error } = await supabase
      .from('settlements')
      .insert({
        trip_id: data.tripId,
        from_user: data.fromUser,
        to_user: data.toUser,
        amount: data.amount,
        payment_mode: data.paymentMode,
        notes: data.notes || '',
        status: finalStatus,
        ...(isResolved
          ? {
              resolved_at: new Date().toISOString(),
              resolved_by: data.resolvedBy,
            }
          : {}),
      })
      .select()
      .single();

    if (error) throw error;
    return set;
  },

  // Update Settlement Status with strict state-machine & actor validation
  async updateSettlementStatus(
    settlementId: string,
    status: 'pending' | 'approved' | 'rejected',
    resolvedBy: string
  ) {
    const { data: existing, error: fetchErr } = await supabase
      .from('settlements')
      .select('*')
      .eq('id', settlementId)
      .single();

    if (fetchErr || !existing) {
      throw new Error('Settlement not found');
    }

    if (existing.status === 'approved' || existing.status === 'rejected') {
      throw new Error('This settlement is already finalized.');
    }

    if (existing.status === 'requested') {
      if (status === 'pending' && resolvedBy !== existing.from_user) {
        throw new Error('Only the payer can mark a requested payment as done.');
      }
      if (status === 'approved') {
        throw new Error('Payer must mark payment done before approval.');
      }
      if (
        status === 'rejected' &&
        resolvedBy !== existing.from_user &&
        resolvedBy !== existing.to_user
      ) {
        throw new Error('Only the involved parties can decline or cancel this request.');
      }
    } else if (existing.status === 'pending') {
      if ((status === 'approved' || status === 'rejected') && resolvedBy !== existing.to_user) {
        throw new Error('Only the recipient can approve or reject this payment.');
      }
    }

    const updatePayload: Record<string, any> = { status };
    if (status === 'approved' || status === 'rejected') {
      updatePayload.resolved_at = new Date().toISOString();
      updatePayload.resolved_by = resolvedBy;
    }

    const { data, error } = await supabase
      .from('settlements')
      .update(updatePayload)
      .eq('id', settlementId)
      .select()
      .single();

    if (error) throw error;
    return data;
  },

  // Create Pool & optional initial deposits
  async createPool(data: {
    tripId: string;
    name: string;
    holderId: string;
    createdBy: string;
    contributions?: {
      contributorId: string;
      amount: number;
      paymentMode?: 'cash' | 'online';
      notes?: string;
    }[];
  }) {
    const { data: poolRow, error: poolErr } = await supabase
      .from('pools')
      .insert({
        trip_id: data.tripId,
        name: data.name.trim(),
        holder_id: data.holderId,
        created_by: data.createdBy,
      })
      .select()
      .single();

    if (poolErr || !poolRow) throw poolErr || new Error('Failed to create pool');

    if (data.contributions && data.contributions.length > 0) {
      const inserts = data.contributions
        .filter((c) => c.contributorId && c.amount > 0)
        .map((c) => ({
          pool_id: poolRow.id,
          trip_id: data.tripId,
          contributor_id: c.contributorId,
          amount: Math.round(c.amount * 100) / 100,
          payment_mode: c.paymentMode === 'online' ? 'online' : 'cash',
          notes: c.notes?.trim() || '',
        }));

      if (inserts.length > 0) {
        const { error: contribErr } = await supabase.from('pool_contributions').insert(inserts);
        if (contribErr) throw contribErr;
      }
    }

    return poolRow;
  },

  // Add deposit to an existing pool
  async addPoolContribution(data: {
    poolId: string;
    tripId: string;
    contributorId: string;
    amount: number;
    paymentMode?: 'cash' | 'online';
    notes?: string;
  }) {
    const { data: row, error } = await supabase
      .from('pool_contributions')
      .insert({
        pool_id: data.poolId,
        trip_id: data.tripId,
        contributor_id: data.contributorId,
        amount: Math.round(data.amount * 100) / 100,
        payment_mode: data.paymentMode === 'online' ? 'online' : 'cash',
        notes: data.notes?.trim() || '',
      })
      .select()
      .single();

    if (error) throw error;
    return row;
  },

  // Delete Pool (only if no expenses reference it)
  async deletePool(tripId: string, poolId: string): Promise<{ success: boolean; error?: string; status?: number }> {
    const { count } = await supabase
      .from('expenses')
      .select('*', { count: 'exact', head: true })
      .eq('trip_id', tripId)
      .eq('pool_id', poolId);

    if ((count || 0) > 0) {
      return {
        success: false,
        error: 'Cannot delete a pool that already has expenses paid from it.',
        status: 400,
      };
    }

    const { error } = await supabase
      .from('pools')
      .delete()
      .eq('id', poolId)
      .eq('trip_id', tripId);

    if (error) {
      return { success: false, error: error.message, status: 500 };
    }
    return { success: true };
  },

  // Private Personal Expenses (scoped strictly to tripId + userId)
  async getPersonalExpenses(db: SupabaseClient, tripId: string, userId: string): Promise<{ items: PersonalExpense[]; tableMissing?: boolean }> {
    const { data, error } = await db
      .from('personal_expenses')
      .select('*')
      .eq('trip_id', tripId)
      .eq('user_id', userId)
      .order('date', { ascending: false });

    if (error) {
      if (isTableMissing(error)) {
        return { items: [], tableMissing: true };
      }
      throw error;
    }

    const items: PersonalExpense[] = (data || []).map((row: any) => ({
      id: row.id,
      tripId: row.trip_id,
      userId: row.user_id,
      title: row.title,
      amount: parseFloat(row.amount),
      paymentMode: row.payment_mode || 'online',
      category: row.category || 'General',
      notes: row.notes || '',
      date: row.date,
      createdAt: row.created_at,
    }));

    return { items };
  },

  async addPersonalExpense(db: SupabaseClient, data: {
    id?: string;
    tripId: string;
    userId: string;
    title: string;
    amount: number;
    paymentMode: 'cash' | 'online';
    category: string;
    notes?: string;
    date: string;
  }): Promise<{ item?: PersonalExpense; tableMissing?: boolean; duplicate?: boolean }> {
    const { data: row, error } = await db
      .from('personal_expenses')
      .insert({
        ...(data.id ? { id: data.id } : {}),
        trip_id: data.tripId,
        user_id: data.userId,
        title: data.title.trim(),
        amount: Math.round(data.amount * 100) / 100,
        payment_mode: data.paymentMode === 'cash' ? 'cash' : 'online',
        category: data.category || 'General',
        notes: data.notes?.trim() || '',
        date: data.date,
      })
      .select()
      .single();

    if (error) {
      if (isTableMissing(error)) {
        return { tableMissing: true };
      }
      if (error.code === '23505') {
        // Primary-key conflict: this exact migration entry already exists.
        return { duplicate: true };
      }
      throw error;
    }

    return {
      item: {
        id: row.id,
        tripId: row.trip_id,
        userId: row.user_id,
        title: row.title,
        amount: parseFloat(row.amount),
        paymentMode: row.payment_mode || 'online',
        category: row.category || 'General',
        notes: row.notes || '',
        date: row.date,
        createdAt: row.created_at,
      },
    };
  },

  async deletePersonalExpense(db: SupabaseClient, tripId: string, expenseId: string, userId: string): Promise<boolean> {
    const { error } = await db
      .from('personal_expenses')
      .delete()
      .eq('id', expenseId)
      .eq('trip_id', tripId)
      .eq('user_id', userId);

    if (error) throw error;
    return true;
  },
};
