import { NextRequest } from 'next/server';
import { getJob, getJobEmitter, getJobStats, jobImagesToJSON } from '@/lib/job-store';
import type { ProgressEvent } from '@/lib/types';

export const runtime = 'nodejs';

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ jobId: string }> }
) {
  const { jobId } = await params;
  const job = getJob(jobId);
  if (!job) {
    return new Response('Job not found', { status: 404 });
  }

  const emitter = getJobEmitter(jobId);
  if (!emitter) {
    return new Response('Job emitter not found', { status: 404 });
  }

  const stream = new ReadableStream({
    start(controller) {
      const encoder = new TextEncoder();

      function send(data: unknown) {
        try {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(data)}\n\n`));
        } catch {
          // stream closed
        }
      }

      // Send initial state
      send({
        type: 'init',
        jobId,
        phase: job.phase,
        stats: getJobStats(jobId),
        images: jobImagesToJSON(job),
        folders: job.folders,
      });

      // Listen for progress events
      const onProgress = (event: ProgressEvent) => {
        send(event);
      };
      emitter.on('progress', onProgress);

      // Heartbeat to keep connection alive
      const heartbeat = setInterval(() => {
        try {
          controller.enqueue(encoder.encode(': heartbeat\n\n'));
        } catch {
          clearInterval(heartbeat);
        }
      }, 15000);

      // Cleanup when client disconnects
      _request.signal.addEventListener('abort', () => {
        emitter.off('progress', onProgress);
        clearInterval(heartbeat);
        try {
          controller.close();
        } catch {
          // already closed
        }
      });
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      'Connection': 'keep-alive',
    },
  });
}
