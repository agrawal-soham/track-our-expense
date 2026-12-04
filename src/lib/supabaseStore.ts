import { supabase } from '@/lib/supabaseClient';
import { Trip, Member, Expense, Concern, Settlement, Pool, PoolContribution } from '@/types';
import { calculateAnalytics } from '@/lib/calculations';

const COLORS = ['#3b82f6', '#10b981', '#ec4899', '#f59e0b', '#8b5cf6', '#06b6d4', '#f97316', '#14b8a6', '#6366f1'];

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
    const { data, error } = await supabase
      .from('trip_members')
      .select('user_id, joined_at, profiles(id, username, full_name, email, avatar_url)')
      .eq('trip_id', tripId)
      .order('joined_at', { ascending: true });

    if (error || !data) return [];

    return data.map((row: any, idx: number) => {
      const p = row.profiles;
      return {
        id: row.user_id,
        username: p?.username || 'user',
        name: p?.full_name || p?.username || 'Member',
        email: p?.email || '',
        avatar: p?.avatar_url,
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

  // Add Expense
  async addExpense(expenseData: {
    tripId: string;
    title: string;
    amount: number;
    paidBy: string;
    poolId?: string | null;
    splitBetween: string[];
    paymentMode: 'cash' | 'online';
    remarks?: string;
    category: string;
    date: string;
    createdBy: string;
  }) {
    const insertPayload: Record<string, any> = {
      trip_id: expenseData.tripId,
      title: expenseData.title,
      amount: expenseData.amount,
      paid_by: expenseData.paidBy,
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

    const { data, error } = await supabase
      .from('expenses')
      .insert(insertPayload)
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
    autoApprove?: boolean;
    resolvedBy?: string;
  }) {
    const isApproved = Boolean(data.autoApprove && data.resolvedBy === data.toUser);
    const { data: set, error } = await supabase
      .from('settlements')
      .insert({
        trip_id: data.tripId,
        from_user: data.fromUser,
        to_user: data.toUser,
        amount: data.amount,
        payment_mode: data.paymentMode,
        notes: data.notes || '',
        status: isApproved ? 'approved' : 'pending',
        ...(isApproved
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

  // Update Settlement Status
  async updateSettlementStatus(settlementId: string, status: 'approved' | 'rejected', resolvedBy: string) {
    const { data, error } = await supabase
      .from('settlements')
      .update({
        status,
        resolved_at: new Date().toISOString(),
        resolved_by: resolvedBy,
      })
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
};
