import { NextRequest, NextResponse } from 'next/server';
import { getJob, updateImage, getJobStats } from '@/lib/job-store';
import type { ImageStatus } from '@/lib/types';

export const runtime = 'nodejs';

// 'completed' clears any prior accept/reject and returns the image to "ready for review".
interface ReviewItem {
  path: string;
  decision: 'accepted' | 'rejected' | 'completed';
  reason?: string;
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { jobId, reviews } = body as { jobId: string; reviews: ReviewItem[] };

    if (!jobId || !reviews?.length) {
      return NextResponse.json({ error: 'jobId and reviews required' }, { status: 400 });
    }

    const job = await getJob(jobId);
    if (!job) {
      return NextResponse.json({ error: 'Job not found' }, { status: 404 });
    }

    for (const review of reviews) {
      const img = job.images.get(review.path);
      if (img) {
        await updateImage(jobId, review.path, {
          status: review.decision as ImageStatus,
          reviewReason: review.reason || undefined,
        });
      }
    }

    return NextResponse.json({
      status: 'ok',
      stats: getJobStats(job),
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Review failed';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
