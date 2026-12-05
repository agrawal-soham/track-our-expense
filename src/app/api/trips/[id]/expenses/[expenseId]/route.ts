import { NextRequest, NextResponse } from 'next/server';
import { supabaseDb } from '@/lib/supabaseStore';

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string; expenseId: string }> }
) {
  try {
    const { id, expenseId } = await params;
    const body = await req.json();
    const {
      title,
      amount,
      paidBy,
      poolId = null,
      splitBetween,
      splitAmounts = null,
      paymentMode = 'online',
      remarks,
      category = 'General',
      date,
      requesterId,
    } = body;

    if (!requesterId) {
      return NextResponse.json({ error: 'Requester ID is required' }, { status: 400 });
    }

    const numAmount = parseFloat(amount);
    if (!title || !title.trim()) {
      return NextResponse.json({ error: 'Expense title is required' }, { status: 400 });
    }
    if (isNaN(numAmount) || numAmount <= 0) {
      return NextResponse.json({ error: 'Valid expense amount is required' }, { status: 400 });
    }
    if (!paidBy) {
      return NextResponse.json({ error: 'Payer is required' }, { status: 400 });
    }

    let resolvedSplitBetween: string[] = Array.isArray(splitBetween) ? splitBetween : [];
    let cleanedSplitAmounts: Record<string, number> | null = null;

    if (splitAmounts && typeof splitAmounts === 'object') {
      const entries = Object.entries(splitAmounts as Record<string, unknown>);
      cleanedSplitAmounts = {};
      let sum = 0;
      const participants: string[] = [];

      for (const [mId, rawVal] of entries) {
        const val = Math.round((Number(rawVal) || 0) * 100) / 100;
        if (val < 0) {
          return NextResponse.json({ error: 'Custom split amounts cannot be negative' }, { status: 400 });
        }
        if (val > 0) {
          cleanedSplitAmounts[mId] = val;
          participants.push(mId);
          sum += val;
        }
      }

      if (participants.length === 0) {
        return NextResponse.json({ error: 'At least one person must have a share > 0' }, { status: 400 });
      }
      if (Math.abs(sum - numAmount) > 0.05) {
        return NextResponse.json(
          { error: `Custom split total (${sum.toFixed(2)}) must equal expense amount (${numAmount.toFixed(2)})` },
          { status: 400 }
        );
      }

      resolvedSplitBetween = participants;
    } else if (resolvedSplitBetween.length === 0) {
      return NextResponse.json({ error: 'At least one person must be in split' }, { status: 400 });
    }

    const updated = await supabaseDb.updateExpense({
      tripId: id,
      expenseId,
      title: title.trim(),
      amount: Math.round(numAmount * 100) / 100,
      paidBy,
      poolId: poolId || null,
      splitBetween: resolvedSplitBetween,
      splitAmounts: cleanedSplitAmounts,
      paymentMode: paymentMode === 'cash' ? 'cash' : 'online',
      remarks: remarks?.trim() || '',
      category: category.trim(),
      date: date || new Date().toISOString().split('T')[0],
      requesterId,
    });

    return NextResponse.json({ expense: updated });
  } catch (err: any) {
    console.error('Error updating expense:', err);
    const status = err.message?.includes('Only the Trip Host') ? 403 : 500;
    return NextResponse.json({ error: err.message }, { status });
  }
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string; expenseId: string }> }
) {
  try {
    const { expenseId } = await params;
    const { searchParams } = new URL(req.url);
    const userId = searchParams.get('userId') || '';

    const success = await supabaseDb.deleteExpense(expenseId, userId);
    return NextResponse.json({ success });
  } catch (err: any) {
    console.error('Error deleting expense:', err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
