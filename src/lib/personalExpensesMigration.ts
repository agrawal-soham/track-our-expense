import type { PersonalExpense } from '@/types';

// One-time migration of personal spends saved in browser localStorage
// (written before the personal_expenses table existed) into Supabase.
//
// Design goals:
// - Idempotent: retrying or running in two tabs at once must not duplicate rows.
//   Each local entry gets a deterministic UUID derived from its own local id,
//   so re-uploading the same local entry hits a primary-key conflict, which we
//   treat as "already migrated". Two genuinely different expenses keep distinct
//   ids even when their contents are identical.
// - Safe: the local copy is cleared only after every entry is confirmed in the
//   cloud. Anything that fails stays local and is retried on the next load.
// - Scoped: only the exact trip+user key of the signed-in profile is touched.

export interface MigrationDeps {
  fetchFn: typeof fetch;
  getLocal: () => PersonalExpense[];
  setLocal: (items: PersonalExpense[]) => void;
  clearLocal: () => void;
  // Called with the full local list before anything is uploaded or cleared.
  // Must persist a copy that is never auto-deleted (safety net).
  backupLocal?: (items: PersonalExpense[]) => void;
}

// Deterministic UUID (v5-style, SHA-256 based) so retries and overlapping tabs
// converge on the same row id instead of creating duplicates.
export async function migrationId(tripId: string, userId: string, localId: string): Promise<string> {
  const data = new TextEncoder().encode(`personal-expense-migration|${tripId}|${userId}|${localId}`);
  const hash = await crypto.subtle.digest('SHA-256', data);
  const bytes = new Uint8Array(hash).slice(0, 16);
  bytes[6] = (bytes[6] & 0x0f) | 0x50; // version 5
  bytes[8] = (bytes[8] & 0x3f) | 0x80; // variant 1
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export interface MigrationResult {
  failed: PersonalExpense[];
  uploaded: number;
  alreadyInCloud: number;
}

export async function migrateLocalPersonalExpenses(
  tripId: string,
  userId: string,
  deps: MigrationDeps
): Promise<MigrationResult> {
  const localItems = deps.getLocal();
  if (localItems.length > 0 && deps.backupLocal) {
    try {
      deps.backupLocal(localItems);
    } catch {
      // No backup possible (e.g. storage full): do not clear local data later.
      return { failed: localItems, uploaded: 0, alreadyInCloud: 0 };
    }
  }
  const failed: PersonalExpense[] = [];
  let uploaded = 0;
  let alreadyInCloud = 0;

  for (const item of localItems) {
    try {
      const id = await migrationId(tripId, userId, item.id);
      const res = await deps.fetchFn(`/api/trips/${tripId}/personal-expenses`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id,
          title: item.title,
          amount: item.amount,
          paymentMode: item.paymentMode,
          category: item.category,
          notes: item.notes,
          date: item.date,
          userId,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (data.duplicate) {
        // Same local entry was uploaded before (retry or another tab).
        alreadyInCloud += 1;
      } else if (!res.ok || data.tableMissing) {
        failed.push(item);
      } else {
        uploaded += 1;
      }
    } catch {
      failed.push(item);
    }
  }

  // Clear the local copy only when every entry is confirmed in the cloud.
  // Failures stay local so the next load can retry them.
  if (failed.length === 0) {
    deps.clearLocal();
  } else {
    deps.setLocal(failed);
  }

  return { failed, uploaded, alreadyInCloud };
}
