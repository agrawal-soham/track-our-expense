import {
  Expense,
  Member,
  Settlement,
  MemberBalance,
  SimplifiedDebt,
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

  // Debt Simplification Algorithm (Greedy matching)
  const debts = simplifyDebts(memberBalances, memberMap);

  return {
    memberBalances,
    debts,
    totalSpend: round2(totalSpend),
    poolSummaries,
  };
}

/**
 * Simplifies multi-party balances into minimal direct payments
 */
function simplifyDebts(
  balances: MemberBalance[],
  memberMap: Map<string, Member>
): SimplifiedDebt[] {
  const debtors: { id: string; amount: number }[] = [];
  const creditors: { id: string; amount: number }[] = [];

  balances.forEach((b) => {
    if (b.netBalance < -0.01) {
      debtors.push({ id: b.memberId, amount: Math.abs(b.netBalance) });
    } else if (b.netBalance > 0.01) {
      creditors.push({ id: b.memberId, amount: b.netBalance });
    }
  });

  const result: SimplifiedDebt[] = [];

  debtors.sort((a, b) => b.amount - a.amount);
  creditors.sort((a, b) => b.amount - a.amount);

  let dIdx = 0;
  let cIdx = 0;

  while (dIdx < debtors.length && cIdx < creditors.length) {
    const debtor = debtors[dIdx];
    const creditor = creditors[cIdx];

    const transferAmount = round2(Math.min(debtor.amount, creditor.amount));

    if (transferAmount > 0.01) {
      const fromM = memberMap.get(debtor.id);
      const toM = memberMap.get(creditor.id);

      result.push({
        fromMemberId: debtor.id,
        fromMemberName: fromM?.name || 'Unknown',
        fromUsername: fromM?.username || '',
        toMemberId: creditor.id,
        toMemberName: toM?.name || 'Unknown',
        toUsername: toM?.username || '',
        toUpiId: toM?.upiId || null,
        amount: transferAmount,
      });
    }

    debtor.amount = round2(debtor.amount - transferAmount);
    creditor.amount = round2(creditor.amount - transferAmount);

    if (debtor.amount <= 0.01) {
      dIdx++;
    }
    if (creditor.amount <= 0.01) {
      cIdx++;
    }
  }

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
