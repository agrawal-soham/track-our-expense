import { NextRequest, NextResponse } from 'next/server';
import { supabaseDb } from '@/lib/supabaseStore';

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const { searchParams } = new URL(req.url);
    const userId = searchParams.get('userId') || '';

    if (!userId) {
      return NextResponse.json({ error: 'User ID is required' }, { status: 400 });
    }

    const result = await supabaseDb.getPersonalExpenses(id, userId);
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
      userId,
      title,
      amount,
      paymentMode = 'online',
      category = 'General',
      notes,
      date,
    } = body;

    const numAmount = parseFloat(amount);
    if (!userId) {
      return NextResponse.json({ error: 'User ID is required' }, { status: 400 });
    }
    if (!title || !title.trim()) {
      return NextResponse.json({ error: 'Title is required' }, { status: 400 });
    }
    if (isNaN(numAmount) || numAmount <= 0) {
      return NextResponse.json({ error: 'Valid amount is required' }, { status: 400 });
    }

    const result = await supabaseDb.addPersonalExpense({
      tripId: id,
      userId,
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

    return NextResponse.json({ personalExpense: result.item }, { status: 201 });
  } catch (err: any) {
    console.error('Error adding personal expense:', err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
