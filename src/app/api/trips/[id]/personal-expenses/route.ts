import { NextRequest, NextResponse } from 'next/server';
import { supabaseDb } from '@/lib/supabaseStore';
import { authenticateRequest } from '@/lib/serverAuth';

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const { searchParams } = new URL(req.url);
    const userId = searchParams.get('userId') || '';

    const auth = await authenticateRequest(req.headers.get('authorization'), userId);
    if (!auth.ok) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const result = await supabaseDb.getPersonalExpenses(auth.db, id, auth.userId);
    return NextResponse.json({
      personalExpenses: result.items,
      tableMissing: Boolean(result.tableMissing),
    });
  } catch (err: any) {
    console.error('Error fetching personal expenses:', err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const body = await req.json();
    const {
      id: clientId,
      userId,
      title,
      amount,
      paymentMode = 'online',
      category = 'General',
      notes,
      date,
    } = body;

    const numAmount = parseFloat(amount);
    // Optional client-supplied UUID, used by the localStorage->cloud migration
    // as an idempotency key. Must be a UUID when present.
    if (clientId !== undefined && clientId !== null) {
      if (typeof clientId !== 'string' || !/^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/.test(clientId)) {
        return NextResponse.json({ error: 'Invalid id' }, { status: 400 });
      }
    }
    const auth = await authenticateRequest(req.headers.get('authorization'), userId);
    if (!auth.ok) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }
    if (!title || !title.trim()) {
      return NextResponse.json({ error: 'Title is required' }, { status: 400 });
    }
    if (isNaN(numAmount) || numAmount <= 0) {
      return NextResponse.json({ error: 'Valid amount is required' }, { status: 400 });
    }

    const result = await supabaseDb.addPersonalExpense(auth.db, {
      id: clientId,
      tripId: id,
      userId: auth.userId,
      title: title.trim(),
      amount: numAmount,
      paymentMode: paymentMode === 'cash' ? 'cash' : 'online',
      category: category.trim(),
      notes: notes?.trim() || '',
      date: date || new Date().toISOString().split('T')[0],
    });

    if (result.tableMissing) {
      return NextResponse.json({ tableMissing: true }, { status: 201 });
    }

    if (result.duplicate) {
      // Idempotency: this migration entry was already uploaded.
      return NextResponse.json({ duplicate: true }, { status: 200 });
    }

    return NextResponse.json({ personalExpense: result.item }, { status: 201 });
  } catch (err: any) {
    console.error('Error adding personal expense:', err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
