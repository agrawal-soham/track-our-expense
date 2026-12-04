import { NextRequest, NextResponse } from 'next/server';
import { supabaseDb } from '@/lib/supabaseStore';

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string; poolId: string }> }
) {
  try {
    const { id, poolId } = await params;
    const body = await req.json();
    const { contributorId, amount, paymentMode = 'cash', notes } = body;

    const numAmount = parseFloat(amount);
    if (!contributorId) {
      return NextResponse.json({ error: 'Contributor is required' }, { status: 400 });
    }
    if (isNaN(numAmount) || numAmount <= 0) {
      return NextResponse.json({ error: 'Valid contribution amount is required' }, { status: 400 });
    }

    const contribution = await supabaseDb.addPoolContribution({
      poolId,
      tripId: id,
      contributorId,
      amount: numAmount,
      paymentMode: paymentMode === 'online' ? 'online' : 'cash',
      notes: notes?.trim() || '',
    });

    return NextResponse.json({ contribution }, { status: 201 });
  } catch (err: any) {
    console.error('Error adding pool contribution:', err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
