import {
  Expense,
  Member,
  Settlement,
  MemberBalance,
  SimplifiedDebt,
  DebtExpenseDetail,
  TripAnalytics,
  Pool,
  PoolSummary,
} from '@/types';
import { normalizeCategory } from '@/lib/categories';

/**
 * Rounds a number to 2 decimal places to avoid floating point anomalies
 */
export function round2(num: number): number {
  return Math.round((num + Number.EPSILON) * 100) / 100;
}

/**
 * Returns a single member's share of an expense (supports equal & custom splits)
 */
export function getMemberExpenseShare(exp: Expense, memberId: string): number {
  if (exp.splitAmounts && Object.keys(exp.splitAmounts).length > 0) {
    return Number(exp.splitAmounts[memberId] || 0);
  }
  if (exp.splitBetween.includes(memberId) && exp.splitBetween.length > 0) {
    return exp.amount / exp.splitBetween.length;
  }
  return 0;
}

/**
 * Calculates net balance and full breakdown for all members in a trip,
 * including Trip Pools / Kitty held by designated pool holders.
 */
export function calculateBalances(
  members: Member[],
  expenses: Expense[],
  settlements: Settlement[],
  pools: Pool[] = []
): {
  memberBalances: MemberBalance[];
  debts: SimplifiedDebt[];
  totalSpend: number;
  poolSummaries: PoolSummary[];
} {
  const memberMap = new Map<string, Member>();
  members.forEach((m) => memberMap.set(m.id, m));

  const poolMap = new Map<string, Pool>();
  pools.forEach((p) => poolMap.set(p.id, p));

  const directPaidMap = new Map<string, number>();
  const poolDepositedMap = new Map<string, number>();
  const poolCashHeldMap = new Map<string, number>();
  const totalShareMap = new Map<string, number>();
  const settlementsPaidMap = new Map<string, number>();
  const settlementsReceivedMap = new Map<string, number>();
  const poolSpentMap = new Map<string, number>();

  // Initialize maps for all members
  members.forEach((m) => {
    directPaidMap.set(m.id, 0);
    poolDepositedMap.set(m.id, 0);
    poolCashHeldMap.set(m.id, 0);
    totalShareMap.set(m.id, 0);
    settlementsPaidMap.set(m.id, 0);
    settlementsReceivedMap.set(m.id, 0);
  });

  pools.forEach((p) => poolSpentMap.set(p.id, 0));

  let totalSpend = 0;

  // Process all expenses
  expenses.forEach((exp) => {
    totalSpend += exp.amount;

    // If paid from a valid pool, track against poolSpentMap; otherwise personal directPaidMap
    if (exp.poolId && poolMap.has(exp.poolId)) {
      poolSpentMap.set(exp.poolId, (poolSpentMap.get(exp.poolId) || 0) + exp.amount);
    } else {
      const currentPaid = directPaidMap.get(exp.paidBy) || 0;
      directPaidMap.set(exp.paidBy, currentPaid + exp.amount);
    }

    if (exp.splitAmounts && Object.keys(exp.splitAmounts).length > 0) {
      Object.entries(exp.splitAmounts).forEach(([memberId, shareAmt]) => {
        const numericShare = Number(shareAmt) || 0;
        if (numericShare > 0) {
          totalShareMap.set(memberId, (totalShareMap.get(memberId) || 0) + numericShare);
        }
      });
    } else {
      const splitCount = exp.splitBetween.length;
      if (splitCount > 0) {
        const perPersonShare = exp.amount / splitCount;
        exp.splitBetween.forEach((memberId) => {
          const currentShare = totalShareMap.get(memberId) || 0;
          totalShareMap.set(memberId, currentShare + perPersonShare);
        });
      }
    }
  });

  // Process Pools & Pool Contributions
  const poolSummaries: PoolSummary[] = pools.map((p) => {
    let totalDeposited = 0;
    const contributorMap = new Map<string, number>();

    (p.contributions || []).forEach((c) => {
      totalDeposited += c.amount;
      poolDepositedMap.set(c.contributorId, (poolDepositedMap.get(c.contributorId) || 0) + c.amount);
      contributorMap.set(c.contributorId, (contributorMap.get(c.contributorId) || 0) + c.amount);
    });

    const totalSpent = round2(poolSpentMap.get(p.id) || 0);
    const remainingBalance = round2(totalDeposited - totalSpent);

    // Holder holds the net unspent pool cash (if negative, holder covered overspend personally)
    poolCashHeldMap.set(p.holderId, (poolCashHeldMap.get(p.holderId) || 0) + remainingBalance);

    const holder = memberMap.get(p.holderId);
    const contributorTotals = Array.from(contributorMap.entries())
      .map(([memberId, amount]) => {
        const m = memberMap.get(memberId);
        return {
          memberId,
          username: m?.username || m?.name || 'user',
          amount: round2(amount),
        };
      })
      .sort((a, b) => b.amount - a.amount);

    return {
      poolId: p.id,
      poolName: p.name,
      holderId: p.holderId,
      holderUsername: holder?.username || holder?.name || 'holder',
      totalDeposited: round2(totalDeposited),
      totalSpent,
      remainingBalance,
      contributorTotals,
    };
  });

  // Process settlements (only APPROVED settlements alter balances)
  settlements
    .filter((s) => s.status === 'approved')
    .forEach((s) => {
      const paid = settlementsPaidMap.get(s.fromUser) || 0;
      settlementsPaidMap.set(s.fromUser, paid + s.amount);

      const received = settlementsReceivedMap.get(s.toUser) || 0;
      settlementsReceivedMap.set(s.toUser, received + s.amount);
    });

  // Calculate net balances for each member
  const memberBalances: MemberBalance[] = members.map((m) => {
    const directPaid = round2(directPaidMap.get(m.id) || 0);
    const poolDeposited = round2(poolDepositedMap.get(m.id) || 0);
    const totalPaid = round2(directPaid + poolDeposited);
    const poolCashHeld = round2(poolCashHeldMap.get(m.id) || 0);
    const share = round2(totalShareMap.get(m.id) || 0);
    const sPaid = round2(settlementsPaidMap.get(m.id) || 0);
    const sReceived = round2(settlementsReceivedMap.get(m.id) || 0);

    const netBalance = round2((totalPaid - share) + (sPaid - sReceived) - poolCashHeld);

    return {
      memberId: m.id,
      memberName: m.name,
      username: m.username || m.name,
      memberColor: m.color || '#3b82f6',
      totalPaid,
      poolDeposited,
      poolCashHeld,
      totalShare: share,
      settlementsPaid: sPaid,
      settlementsReceived: sReceived,
      netBalance,
    };
  });

  // Pairwise debts: who owes whom, netted per pair of members
  const debts = calculatePairwiseDebts(expenses, settlements, pools, memberMap);

  return {
    memberBalances,
    debts,
    totalSpend: round2(totalSpend),
    poolSummaries,
  };
}

/**
 * Pairwise debts: totals up who owes whom per expense, then nets each pair of
 * members. If A owes B ₹50 from one expense and B owes A ₹100 from another,
 * the pair settles as B owes A ₹50. Approved settlements reduce the pair they
 * were paid against. Pool-funded expenses credit contributors in proportion to
 * their deposits: the holder covers any overspend beyond deposits and owes
 * back any unspent cash. Every member's pairwise total matches their net
 * balance (up to rounding).
 */
function calculatePairwiseDebts(
  expenses: Expense[],
  settlements: Settlement[],
  pools: Pool[],
  memberMap: Map<string, Member>
): SimplifiedDebt[] {
  // gross[debtorId][creditorId] = amount owed before netting both directions
  const gross = new Map<string, Map<string, number>>();

  // details[debtorId][creditorId] = what makes up that direction of the debt
  // (expense shares, pool leftovers, settlement payments)
  const details = new Map<string, Map<string, DebtExpenseDetail[]>>();

  const addDebt = (fromId: string, toId: string, amount: number, title?: string) => {
    if (fromId === toId || amount <= 0) return;
    let inner = gross.get(fromId);
    if (!inner) {
      inner = new Map<string, number>();
      gross.set(fromId, inner);
    }
    inner.set(toId, (inner.get(toId) || 0) + amount);

    if (title) {
      let innerDetails = details.get(fromId);
      if (!innerDetails) {
        innerDetails = new Map<string, DebtExpenseDetail[]>();
        details.set(fromId, innerDetails);
      }
      const list = innerDetails.get(toId) || [];
      list.push({ title, amount: round2(amount) });
      innerDetails.set(toId, list);
    }
  };

  // Total spent from each pool
  const poolSpent = new Map<string, number>();
  expenses.forEach((exp) => {
    if (exp.poolId && pools.some((p) => p.id === exp.poolId)) {
      poolSpent.set(exp.poolId, (poolSpent.get(exp.poolId) || 0) + exp.amount);
    }
  });

  // Deposits per contributor, and who each pool expense effectively credits:
  // contributors in proportion to their deposits (up to what the pool holds),
  // the holder for any spend beyond deposits, or the holder alone when the
  // pool has no deposits.
  const poolDeposits = new Map<string, Map<string, number>>();
  const poolCreditPlan = new Map<string, { memberId: string; fraction: number }[]>();

  pools.forEach((p) => {
    const deposits = new Map<string, number>();
    (p.contributions || []).forEach((c) => {
      deposits.set(c.contributorId, (deposits.get(c.contributorId) || 0) + c.amount);
    });
    poolDeposits.set(p.id, deposits);

    const totalDeposited = Array.from(deposits.values()).reduce((a, b) => a + b, 0);
    const spent = poolSpent.get(p.id) || 0;
    const plan: { memberId: string; fraction: number }[] = [];

    if (totalDeposited > 0) {
      const contributorCoverage = spent > 0 ? Math.min(1, totalDeposited / spent) : 0;
      deposits.forEach((deposit, memberId) => {
        plan.push({ memberId, fraction: contributorCoverage * (deposit / totalDeposited) });
      });
      if (spent > totalDeposited) {
        plan.push({ memberId: p.holderId, fraction: (spent - totalDeposited) / spent });
      }
    } else {
      plan.push({ memberId: p.holderId, fraction: 1 });
    }

    poolCreditPlan.set(p.id, plan);
  });

  // Each expense adds to the debt between each participant and its payer(s)
  expenses.forEach((exp) => {
    const shares: [string, number][] =
      exp.splitAmounts && Object.keys(exp.splitAmounts).length > 0
        ? Object.entries(exp.splitAmounts).map(
            ([memberId, shareAmt]) => [memberId, Number(shareAmt) || 0] as [string, number]
          )
        : exp.splitBetween.map((memberId) => [
            memberId,
            exp.splitBetween.length > 0 ? exp.amount / exp.splitBetween.length : 0,
          ]);

    const creditPlan = exp.poolId ? poolCreditPlan.get(exp.poolId) : undefined;

    shares.forEach(([memberId, share]) => {
      if (share <= 0) return;
      if (creditPlan) {
        creditPlan.forEach(({ memberId: creditorId, fraction }) => {
          addDebt(memberId, creditorId, share * fraction, exp.title);
        });
      } else {
        addDebt(memberId, exp.paidBy, share, exp.title);
      }
    });
  });

  // Unspent pool cash is held by the holder but belongs to the contributors
  pools.forEach((p) => {
    const deposits = poolDeposits.get(p.id) || new Map<string, number>();
    const totalDeposited = Array.from(deposits.values()).reduce((a, b) => a + b, 0);
    const remaining = totalDeposited - (poolSpent.get(p.id) || 0);
    if (totalDeposited > 0 && remaining > 0) {
      deposits.forEach((deposit, memberId) => {
        addDebt(
          p.holderId,
          memberId,
          (remaining * deposit) / totalDeposited,
          `Unspent cash in pool "${p.name}"`
        );
      });
    }
  });

  // Approved settlements reduce the pair they were paid against
  settlements
    .filter((s) => s.status === 'approved')
    .forEach((s) => {
      addDebt(s.toUser, s.fromUser, s.amount, 'Settlement payment');
    });

  // Net each unordered pair into a single direction
  const result: SimplifiedDebt[] = [];
  const seenPairs = new Set<string>();

  gross.forEach((inner, fromId) => {
    inner.forEach((amount, toId) => {
      const pairKey = [fromId, toId].sort().join('->');
      if (seenPairs.has(pairKey)) return;
      seenPairs.add(pairKey);

      const net = round2(amount - (gross.get(toId)?.get(fromId) || 0));
      if (Math.abs(net) <= 0.01) return;

      const debtorId = net > 0 ? fromId : toId;
      const creditorId = net > 0 ? toId : fromId;
      const fromM = memberMap.get(debtorId);
      const toM = memberMap.get(creditorId);

      result.push({
        fromMemberId: debtorId,
        fromMemberName: fromM?.name || 'Unknown',
        fromUsername: fromM?.username || '',
        toMemberId: creditorId,
        toMemberName: toM?.name || 'Unknown',
        toUsername: toM?.username || '',
        toUpiId: toM?.upiId || null,
        amount: Math.abs(net),
        expenseDetails: details.get(debtorId)?.get(creditorId) || [],
        offsetAmount: round2(gross.get(creditorId)?.get(debtorId) || 0),
      });
    });
  });

  result.sort((a, b) => b.amount - a.amount);
  return result;
}

/**
 * Calculates comprehensive analytics for the trip
 */
export function calculateAnalytics(
  members: Member[],
  expenses: Expense[],
  settlements: Settlement[],
  pools: Pool[] = []
): TripAnalytics {
  const { memberBalances, debts, totalSpend, poolSummaries } = calculateBalances(
    members,
    expenses,
    settlements,
    pools
  );

  const categoryMap = new Map<string, number>();
  let cashTotal = 0;
  let onlineTotal = 0;
  const dailyMap = new Map<string, number>();

  expenses.forEach((exp) => {
    const cat = normalizeCategory(exp.category);
    categoryMap.set(cat, (categoryMap.get(cat) || 0) + exp.amount);

    if (exp.paymentMode === 'cash') {
      cashTotal += exp.amount;
    } else {
      onlineTotal += exp.amount;
    }

    const dateKey = exp.date ? exp.date.substring(0, 10) : 'Other';
    dailyMap.set(dateKey, (dailyMap.get(dateKey) || 0) + exp.amount);
  });

  const categoryBreakdown = Array.from(categoryMap.entries())
    .map(([category, amount]) => ({
      category,
      amount: round2(amount),
      percentage: totalSpend > 0 ? round2((amount / totalSpend) * 100) : 0,
    }))
    .sort((a, b) => b.amount - a.amount);

  const dailySpending = Array.from(dailyMap.entries())
    .map(([date, amount]) => ({
      date,
      amount: round2(amount),
    }))
    .sort((a, b) => a.date.localeCompare(b.date));

  return {
    totalSpend,
    memberBalances,
    debts,
    poolSummaries,
    categoryBreakdown,
    paymentModeBreakdown: {
      cash: round2(cashTotal),
      online: round2(onlineTotal),
    },
    dailySpending,
  };
}
