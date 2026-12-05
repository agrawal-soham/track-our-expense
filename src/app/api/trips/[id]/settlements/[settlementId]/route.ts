import { NextRequest, NextResponse } from 'next/server';
import { supabaseDb } from '@/lib/supabaseStore';

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string; settlementId: string }> }
) {
  try {
    const { settlementId } = await params;
    const body = await req.json();
    const { status, resolvedBy } = body;

    if (status !== 'pending' && status !== 'approved' && status !== 'rejected') {
      return NextResponse.json({ error: 'Invalid status' }, { status: 400 });
    }

    const updated = await supabaseDb.updateSettlementStatus(settlementId, status, resolvedBy);
    return NextResponse.json({ settlement: updated });
  } catch (err: any) {
    console.error('Error updating settlement:', err);
    const msg = err.message || 'Failed to update settlement';
    const status = msg.includes('Only the') ? 403 : msg.includes('already') || msg.includes('must') ? 400 : 500;
    return NextResponse.json({ error: msg }, { status });
  }
}
