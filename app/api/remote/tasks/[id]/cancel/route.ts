import { NextRequest, NextResponse } from 'next/server';
import { remoteRelay } from '@/lib/remote-relay';

export async function POST(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  if (!id || !/^task_[a-f0-9]{12}$/.test(id)) {
    return NextResponse.json({ error: 'Invalid task ID.' }, { status: 400 });
  }
  const task = remoteRelay.cancelTask(id);
  if (!task) {
    return NextResponse.json({ error: 'Task not found.' }, { status: 404 });
  }
  return NextResponse.json({ ok: true, task });
}
