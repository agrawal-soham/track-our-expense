import { NextRequest, NextResponse } from 'next/server';
import { supabaseDb } from '@/lib/supabaseStore';

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string; poolId: string }> }
) {
  try {
    const { id, poolId } = await params;
    const result = await supabaseDb.deletePool(id, poolId);
    if (!result.success) {
      return NextResponse.json({ error: result.error }, { status: result.status || 400 });
    }
    return NextResponse.json({ success: true });
  } catch (err: any) {
    console.error('Error deleting pool:', err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
