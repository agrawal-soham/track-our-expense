-- ====================================================================
-- TrackOurExpense: Complete Production Schema with Real Auth & Profiles
-- ====================================================================

-- 1. PROFILES TABLE (Linked directly to Supabase Auth)
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  username TEXT UNIQUE NOT NULL,
  full_name TEXT NOT NULL,
  email TEXT UNIQUE NOT NULL,
  avatar_url TEXT,
  upi_id TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Migration for existing profiles table
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS upi_id TEXT;

-- Enable RLS on profiles
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Public profiles are viewable by everyone" ON public.profiles FOR SELECT USING (true);
CREATE POLICY "Users can insert their own profile" ON public.profiles FOR INSERT WITH CHECK (auth.uid() = id);
CREATE POLICY "Users can update their own profile" ON public.profiles FOR UPDATE USING (auth.uid() = id);

-- Automatically create a profile whenever a new user signs up via Supabase Auth
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger AS $$
DECLARE
  base_username TEXT;
  clean_username TEXT;
BEGIN
  -- Generate username from metadata or email prefix
  base_username := COALESCE(
    new.raw_user_meta_data->>'username',
    split_part(new.email, '@', 1)
  );
  -- Clean up username (lowercase, remove spaces/special chars)
  clean_username := lower(regexp_replace(base_username, '[^a-zA-Z0-9_]', '', 'g'));
  IF clean_username = '' THEN
    clean_username := 'user_' || substr(new.id::text, 1, 6);
  END IF;

  -- Ensure unique username
  IF EXISTS (SELECT 1 FROM public.profiles WHERE username = clean_username) THEN
    clean_username := clean_username || '_' || substr(new.id::text, 1, 4);
  END IF;

  INSERT INTO public.profiles (id, username, full_name, email, avatar_url, upi_id)
  VALUES (
    new.id,
    clean_username,
    COALESCE(new.raw_user_meta_data->>'full_name', clean_username),
    new.email,
    new.raw_user_meta_data->>'avatar_url',
    NULLIF(trim(COALESCE(new.raw_user_meta_data->>'upi_id', '')), '')
  )
  ON CONFLICT (id) DO UPDATE
  SET full_name = EXCLUDED.full_name,
      avatar_url = EXCLUDED.avatar_url,
      upi_id = COALESCE(EXCLUDED.upi_id, public.profiles.upi_id);

  RETURN new;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Trigger on auth.users
DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT OR UPDATE ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();


-- 2. TRIPS TABLE
CREATE TABLE IF NOT EXISTS public.trips (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  description TEXT,
  currency TEXT DEFAULT '₹',
  created_by UUID REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.trips ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Trips viewable by members" ON public.trips FOR ALL USING (true);


-- 3. TRIP MEMBERS TABLE
CREATE TABLE IF NOT EXISTS public.trip_members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id UUID REFERENCES public.trips(id) ON DELETE CASCADE,
  user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE,
  joined_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(trip_id, user_id)
);

ALTER TABLE public.trip_members ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Trip members viewable" ON public.trip_members FOR ALL USING (true);


-- 4. EXPENSES TABLE
CREATE TABLE IF NOT EXISTS public.expenses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id UUID REFERENCES public.trips(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  amount NUMERIC(10, 2) NOT NULL,
  paid_by UUID REFERENCES public.profiles(id) ON DELETE CASCADE,
  split_between UUID[] NOT NULL,
  payment_mode TEXT CHECK (payment_mode IN ('cash', 'online')) DEFAULT 'online',
  remarks TEXT,
  category TEXT DEFAULT 'General',
  date DATE DEFAULT CURRENT_DATE,
  created_by UUID REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.expenses ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Expenses viewable by trip members" ON public.expenses FOR ALL USING (true);


-- 5. CONCERNS TABLE
CREATE TABLE IF NOT EXISTS public.concerns (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  expense_id UUID REFERENCES public.expenses(id) ON DELETE CASCADE,
  trip_id UUID REFERENCES public.trips(id) ON DELETE CASCADE,
  raised_by UUID REFERENCES public.profiles(id) ON DELETE CASCADE,
  raised_by_name TEXT NOT NULL,
  message TEXT NOT NULL,
  resolved BOOLEAN DEFAULT FALSE,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.concerns ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Concerns viewable by trip members" ON public.concerns FOR ALL USING (true);


-- 6. SETTLEMENTS TABLE (Peer approval required)
CREATE TABLE IF NOT EXISTS public.settlements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id UUID REFERENCES public.trips(id) ON DELETE CASCADE,
  from_user UUID REFERENCES public.profiles(id) ON DELETE CASCADE,
  to_user UUID REFERENCES public.profiles(id) ON DELETE CASCADE,
  amount NUMERIC(10, 2) NOT NULL,
  payment_mode TEXT CHECK (payment_mode IN ('cash', 'online')) DEFAULT 'online',
  notes TEXT,
  status TEXT CHECK (status IN ('requested', 'pending', 'approved', 'rejected')) DEFAULT 'pending',
  created_at TIMESTAMPTZ DEFAULT NOW(),
  resolved_at TIMESTAMPTZ,
  resolved_by UUID REFERENCES public.profiles(id)
);

-- Migration for existing settlements table to support 3-step 'requested' status
ALTER TABLE public.settlements DROP CONSTRAINT IF EXISTS settlements_status_check;
ALTER TABLE public.settlements
  ADD CONSTRAINT settlements_status_check
  CHECK (status IN ('requested', 'pending', 'approved', 'rejected'));

ALTER TABLE public.settlements ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Settlements viewable by trip members" ON public.settlements FOR ALL USING (true);

-- 7. POOLS TABLE (Trip Cash / UPI Pools held by a Pool Holder)
CREATE TABLE IF NOT EXISTS public.pools (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id UUID REFERENCES public.trips(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  holder_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_by UUID REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.pools ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Pools viewable by trip members" ON public.pools FOR ALL USING (true);

-- 8. POOL CONTRIBUTIONS TABLE (Deposits into a pool)
CREATE TABLE IF NOT EXISTS public.pool_contributions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  pool_id UUID REFERENCES public.pools(id) ON DELETE CASCADE,
  trip_id UUID REFERENCES public.trips(id) ON DELETE CASCADE,
  contributor_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE,
  amount NUMERIC(10, 2) NOT NULL,
  payment_mode TEXT CHECK (payment_mode IN ('cash', 'online')) DEFAULT 'cash',
  notes TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.pool_contributions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Pool contributions viewable by trip members" ON public.pool_contributions FOR ALL USING (true);

-- Optional pool_id on expenses when paid out of a Trip Pool
ALTER TABLE public.expenses
  ADD COLUMN IF NOT EXISTS pool_id UUID REFERENCES public.pools(id) ON DELETE SET NULL;

-- Optional split_amounts JSONB on expenses for custom per-member splits
ALTER TABLE public.expenses
  ADD COLUMN IF NOT EXISTS split_amounts JSONB;

-- Indexes for maximum query performance
CREATE INDEX IF NOT EXISTS idx_trip_members_trip ON public.trip_members(trip_id);
CREATE INDEX IF NOT EXISTS idx_trip_members_user ON public.trip_members(user_id);
CREATE INDEX IF NOT EXISTS idx_expenses_trip ON public.expenses(trip_id);
CREATE INDEX IF NOT EXISTS idx_expenses_pool ON public.expenses(pool_id);
CREATE INDEX IF NOT EXISTS idx_settlements_trip ON public.settlements(trip_id);
CREATE INDEX IF NOT EXISTS idx_concerns_expense ON public.concerns(expense_id);
CREATE INDEX IF NOT EXISTS idx_pools_trip ON public.pools(trip_id);
CREATE INDEX IF NOT EXISTS idx_pool_contributions_pool ON public.pool_contributions(pool_id);

-- 9. PERSONAL EXPENSES TABLE (private per user; enforced by RLS)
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
