import { NextResponse } from 'next/server';
import { listJobs } from '@/lib/job-store';

export const runtime = 'nodejs';

export async function GET() {
  try {
    const jobs = await listJobs();
    return NextResponse.json({ jobs });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to list jobs';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
