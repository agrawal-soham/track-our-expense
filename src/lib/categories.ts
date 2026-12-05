export type UniformCategory = 'Food' | 'Travel' | 'Tickets' | 'Stay' | 'Shop' | 'Other';

export interface CategoryMeta {
  name: UniformCategory;
  badgeClass: string;
  cardClass: string;
}

export const UNIFORM_CATEGORIES: CategoryMeta[] = [
  {
    name: 'Food',
    badgeClass: 'bg-orange-50 text-orange-700 border-orange-200',
    cardClass: 'border-orange-200 bg-orange-50/70 text-orange-900 hover:border-orange-400',
  },
  {
    name: 'Travel',
    badgeClass: 'bg-sky-50 text-sky-700 border-sky-200',
    cardClass: 'border-sky-200 bg-sky-50/70 text-sky-900 hover:border-sky-400',
  },
  {
    name: 'Tickets',
    badgeClass: 'bg-purple-50 text-purple-700 border-purple-200',
    cardClass: 'border-purple-200 bg-purple-50/70 text-purple-900 hover:border-purple-400',
  },
  {
    name: 'Stay',
    badgeClass: 'bg-indigo-50 text-indigo-700 border-indigo-200',
    cardClass: 'border-indigo-200 bg-indigo-50/70 text-indigo-900 hover:border-indigo-400',
  },
  {
    name: 'Shop',
    badgeClass: 'bg-teal-50 text-teal-700 border-teal-200',
    cardClass: 'border-teal-200 bg-teal-50/70 text-teal-900 hover:border-teal-400',
  },
  {
    name: 'Other',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
    cardClass: 'border-slate-200 bg-slate-50/80 text-slate-900 hover:border-slate-400',
  },
];

/**
 * Normalizes legacy category labels (e.g. "Food & Dining", "General") into
 * one of the 6 uniform categories: Food, Travel, Tickets, Stay, Shop, Other.
 */
export function normalizeCategory(raw?: string | null): UniformCategory {
  if (!raw) return 'Other';
  const lower = raw.trim().toLowerCase();
  if (lower.includes('food') || lower.includes('dining') || lower.includes('drink') || lower.includes('party')) {
    return 'Food';
  }
  if (lower.includes('travel') || lower.includes('fuel') || lower.includes('cab')) {
    return 'Travel';
  }
  if (lower.includes('ticket') || lower.includes('sightseeing') || lower.includes('entertainment')) {
    return 'Tickets';
  }
  if (lower.includes('stay') || lower.includes('hotel')) {
    return 'Stay';
  }
  if (lower.includes('shop')) {
    return 'Shop';
  }
  return 'Other';
}
