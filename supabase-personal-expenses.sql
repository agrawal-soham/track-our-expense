-- Personal expenses cloud table
-- Run this once in the Supabase SQL Editor (supabase.com -> your project -> SQL Editor -> New query -> paste -> Run).
-- It creates the personal_expenses table the app needs to save personal spends to the cloud.
-- Safe to run more than once.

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

DROP POLICY IF EXISTS "Personal expenses access" ON public.personal_expenses;
CREATE POLICY "Personal expenses access" ON public.personal_expenses FOR ALL USING (true);

CREATE INDEX IF NOT EXISTS idx_personal_expenses_trip_user ON public.personal_expenses(trip_id, user_id);
