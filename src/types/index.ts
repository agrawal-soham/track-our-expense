export type PaymentMode = 'cash' | 'online';

export interface UserProfile {
  id: string; // auth.users UUID
  username: string; // unique handle e.g. @soham
  full_name: string;
  email: string;
  avatar_url?: string;
  upi_id?: string | null;
  is_admin?: boolean;
  created_at: string;
}

export interface Member {
  id: string; // user profile UUID
  username?: string;
  name: string;
  email?: string;
  avatar?: string;
  upiId?: string | null;
  color: string;
  joinedAt: string;
}

export interface Trip {
  id: string;
  code: string; // 6-character short code
  name: string;
  description?: string;
  currency: string;
  status?: 'active' | 'paused';
  createdBy: string; // user profile UUID
  createdAt: string;
  members: Member[];
}

export interface Expense {
  id: string;
  tripId: string;
  title: string;
  amount: number;
  paidBy: string; // user profile UUID
  poolId?: string | null; // optional pool UUID if paid from a trip pool
  splitBetween: string[]; // user profile UUIDs
  splitAmounts?: Record<string, number> | null; // optional custom amounts per memberId
  paymentMode: PaymentMode;
  remarks?: string;
  category: string;
  date: string;
  createdAt: string;
  createdBy: string;
}

export interface PersonalExpense {
  id: string;
  tripId: string;
  userId: string;
  title: string;
  amount: number;
  paymentMode: PaymentMode;
  category: string;
  notes?: string;
  date: string;
  createdAt: string;
}

export interface PoolContribution {
  id: string;
  poolId: string;
  tripId: string;
  contributorId: string;
  amount: number;
  paymentMode: PaymentMode;
  notes?: string;
  createdAt: string;
}

export interface Pool {
  id: string;
  tripId: string;
  name: string;
  holderId: string;
  createdBy: string;
  createdAt: string;
  contributions: PoolContribution[];
}

export interface PoolSummary {
  poolId: string;
  poolName: string;
  holderId: string;
  holderUsername: string;
  totalDeposited: number;
  totalSpent: number;
  remainingBalance: number;
  contributorTotals: {
    memberId: string;
    username: string;
    amount: number;
  }[];
}

export interface Concern {
  id: string;
  expenseId: string;
  tripId: string;
  raisedBy: string; // user profile UUID
  raisedByName: string;
  message: string;
  resolved: boolean;
  createdAt: string;
}

export type SettlementStatus = 'requested' | 'pending' | 'approved' | 'rejected';

export interface Settlement {
  id: string;
  tripId: string;
  fromUser: string; // user profile UUID
  toUser: string; // user profile UUID
  amount: number;
  paymentMode: PaymentMode;
  notes?: string;
  status: SettlementStatus;
  createdAt: string;
  resolvedAt?: string;
  resolvedBy?: string;
}

export interface MemberBalance {
  memberId: string;
  memberName: string;
  username: string;
  memberColor: string;
  totalPaid: number;
  poolDeposited: number;
  poolCashHeld: number;
  totalShare: number;
  settlementsPaid: number;
  settlementsReceived: number;
  netBalance: number;
}

export interface DebtExpenseDetail {
  title: string;
  amount: number;
}

export interface SimplifiedDebt {
  fromMemberId: string;
  fromMemberName: string;
  fromUsername: string;
  toMemberId: string;
  toMemberName: string;
  toUsername: string;
  toUpiId?: string | null;
  amount: number;
  // Expenses (and pool leftovers) that make up what the debtor owes the
  // creditor, before offsetting anything going the other way.
  expenseDetails?: DebtExpenseDetail[];
  // Total going the other way (reverse expenses + settlements) that was
  // netted against the expenseDetails to reach `amount`. 0 when nothing
  // was offset.
  offsetAmount?: number;
}

export interface TripAnalytics {
  totalSpend: number;
  memberBalances: MemberBalance[];
  debts: SimplifiedDebt[];
  poolSummaries: PoolSummary[];
  categoryBreakdown: {
    category: string;
    amount: number;
    percentage: number;
  }[];
  paymentModeBreakdown: {
    cash: number;
    online: number;
  };
  dailySpending: {
    date: string;
    amount: number;
  }[];
}
