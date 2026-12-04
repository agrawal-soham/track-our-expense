import { NextRequest, NextResponse } from 'next/server';
import { supabaseDb } from '@/lib/supabaseStore';

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const body = await req.json();
    const { name, holderId, createdBy, contributions = [] } = body;

    if (!name || !name.trim()) {
      return NextResponse.json({ error: 'Pool name is required' }, { status: 400 });
    }
    if (!holderId) {
      return NextResponse.json({ error: 'Pool holder is required' }, { status: 400 });
    }

    const pool = await supabaseDb.createPool({
      tripId: id,
      name: name.trim(),
      holderId,
      createdBy: createdBy || holderId,
      contributions,
    });

    return NextResponse.json({ pool }, { status: 201 });
  } catch (err: any) {
    console.error('Error creating pool:', err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
