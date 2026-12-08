import { NextRequest, NextResponse } from 'next/server';
import { supabaseDb } from '@/lib/supabaseStore';
import { authenticateRequest } from '@/lib/serverAuth';

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string; expenseId: string }> }
) {
  try {
    const { id, expenseId } = await params;
    const { searchParams } = new URL(req.url);
    const userId = searchParams.get('userId') || '';

    const auth = await authenticateRequest(req.headers.get('authorization'), userId);
    if (!auth.ok) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    await supabaseDb.deletePersonalExpense(auth.db, id, expenseId, auth.userId);
    return NextResponse.json({ success: true });
  } catch (err: any) {
    console.error('Error deleting personal expense:', err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
