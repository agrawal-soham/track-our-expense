import { NextRequest, NextResponse } from 'next/server';
import { supabaseDb } from '@/lib/supabaseStore';

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const body = await req.json();
    const {
      fromUser,
      toUser,
      amount,
      paymentMode = 'online',
      notes,
      initiatedBy,
      status,
      autoApprove = false,
    } = body;

    const numAmount = parseFloat(amount);
    if (!fromUser || !toUser) {
      return NextResponse.json({ error: 'Both sender and recipient are required' }, { status: 400 });
    }
    if (fromUser === toUser) {
      return NextResponse.json({ error: 'Sender and recipient cannot be the same person' }, { status: 400 });
    }
    if (isNaN(numAmount) || numAmount <= 0) {
      return NextResponse.json({ error: 'Valid amount is required' }, { status: 400 });
    }
    if (initiatedBy && initiatedBy !== fromUser && initiatedBy !== toUser) {
      return NextResponse.json(
        { error: 'Only the sender or recipient can record a settlement.' },
        { status: 403 }
      );
    }

    // Integrity rules:
    // - Only the owed recipient (toUser) can directly confirm & log as 'approved' (autoApprove=true)
    //   OR send a payment request ('requested').
    // - The payer (fromUser) ALWAYS creates 'pending' so the recipient must confirm receipt.
    let resolvedStatus: 'requested' | 'pending' | 'approved' = 'pending';
    let resolvedBy: string | undefined = undefined;

    if (initiatedBy && initiatedBy === toUser) {
      if (autoApprove || status === 'approved') {
        resolvedStatus = 'approved';
        resolvedBy = toUser;
      } else {
        resolvedStatus = 'requested';
      }
    } else {
      resolvedStatus = 'pending';
    }

    const saved = await supabaseDb.recordSettlement({
      tripId: id,
      fromUser,
      toUser,
      amount: Math.round(numAmount * 100) / 100,
      paymentMode: paymentMode === 'cash' ? 'cash' : 'online',
      notes: notes?.trim() || '',
      status: resolvedStatus,
      resolvedBy,
    });

    return NextResponse.json({ settlement: saved }, { status: 201 });
  } catch (err: any) {
    console.error('Error recording settlement:', err);
    if (err.message?.includes('settlements_status_check')) {
      return NextResponse.json(
        { error: 'Please run the settlements_status_check SQL update in Supabase to enable payment requests.' },
        { status: 500 }
      );
    }
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
