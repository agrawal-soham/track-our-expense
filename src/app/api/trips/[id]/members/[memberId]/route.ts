import { NextRequest, NextResponse } from 'next/server';
import { supabaseDb } from '@/lib/supabaseStore';

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string; memberId: string }> }
) {
  try {
    const { id, memberId } = await params;
    const { searchParams } = new URL(req.url);
    const requesterId = searchParams.get('requesterId') || '';

    if (!requesterId) {
      return NextResponse.json({ error: 'Requester ID is required' }, { status: 400 });
    }

    const result = await supabaseDb.removeMember(id, memberId, requesterId);
    if (!result.success) {
      return NextResponse.json({ error: result.error }, { status: result.status || 400 });
    }

    return NextResponse.json({ success: true });
  } catch (err: any) {
    console.error('Error removing member:', err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
