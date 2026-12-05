import { NextRequest, NextResponse } from 'next/server';
import { supabaseDb } from '@/lib/supabaseStore';

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string; expenseId: string }> }
) {
  try {
    const { id, expenseId } = await params;
    const { searchParams } = new URL(req.url);
    const userId = searchParams.get('userId') || '';

    if (!userId) {
      return NextResponse.json({ error: 'User ID is required' }, { status: 400 });
    }

    await supabaseDb.deletePersonalExpense(id, expenseId, userId);
    return NextResponse.json({ success: true });
  } catch (err: any) {
    console.error('Error deleting personal expense:', err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
