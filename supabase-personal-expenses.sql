-- Personal expenses cloud table (per-user private).
-- NOT YET RUN on the live Supabase project. Run once in the SQL Editor when approved.
-- Safe to run more than once.
--
-- Privacy model: a row is visible and writable only to the signed-in Supabase Auth
-- user whose id equals user_id. The anonymous (publishable-key-only) role gets nothing.
-- The app's API routes forward the user's own access token, so these rules are enforced
-- by the database itself, not only by the UI.

CREATE TABLE IF NOT EXISTS public.personal_expenses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id UUID REFERENCES public.trips(id) ON DELETE CASCADE,
  user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  amount NUMERIC(10, 2) NOT NULL,
  payment_mode TEXT CHECK (payment_mode IN ('cash', 'online')) DEFAULT 'online',
  category TEXT DEFAULT 'General',
  notes TEXT,
  date DATE DEFAULT CURRENT_DATE,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.personal_expenses ENABLE ROW LEVEL SECURITY;

-- Remove the old open policy if an earlier version created it.
DROP POLICY IF EXISTS "Personal expenses access" ON public.personal_expenses;
DROP POLICY IF EXISTS "pe_select_own" ON public.personal_expenses;
DROP POLICY IF EXISTS "pe_insert_own" ON public.personal_expenses;
DROP POLICY IF EXISTS "pe_delete_own" ON public.personal_expenses;

-- Anonymous role: no access at all. Signed-in users: only what the policies allow.
REVOKE ALL ON public.personal_expenses FROM anon;
REVOKE ALL ON public.personal_expenses FROM authenticated;
GRANT SELECT, INSERT, DELETE ON public.personal_expenses TO authenticated;

CREATE POLICY "pe_select_own" ON public.personal_expenses
  FOR SELECT TO authenticated
  USING (auth.uid() = user_id);

CREATE POLICY "pe_insert_own" ON public.personal_expenses
  FOR INSERT TO authenticated
  WITH CHECK (
    auth.uid() = user_id
    AND EXISTS (
      SELECT 1 FROM public.trip_members tm
      WHERE tm.trip_id = personal_expenses.trip_id AND tm.user_id = auth.uid()
    )
  );

CREATE POLICY "pe_delete_own" ON public.personal_expenses
  FOR DELETE TO authenticated
  USING (auth.uid() = user_id);

CREATE INDEX IF NOT EXISTS idx_personal_expenses_trip_user ON public.personal_expenses(trip_id, user_id);
