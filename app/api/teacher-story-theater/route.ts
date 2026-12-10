import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { currentUser } from '@/lib/session';
import {
  buildTheaterRevisionHash,
  fetchTheaterWorker,
  getTheaterWorkerConfig,
  isValidWorkerJobId,
  normalizeStyleOverride,
  normalizeTheaterQuality,
  THEATER_MODEL_TAG,
  type StoryRecordLike,
} from '@/lib/story-theater';

export const preferredRegion = 'hkg1';

const privateHeaders = { 'Cache-Control': 'private, no-store' };
const reviewableStatuses = ['queued', 'running', 'succeeded'];

type FilmJob = {
  id: string;
  userId: string;
  revisionHash: string;
  plan: unknown;
  status: string;
  createdAt: Date;
  updatedAt: Date;
};

function response(data: object, status = 200) {
  return NextResponse.json(data, { status, headers: privateHeaders });
}

function matchingWorkerId(job: FilmJob, story: StoryRecordLike): string | null {
  if (!job.plan || typeof job.plan !== 'object' || Array.isArray(job.plan)) return null;
  const plan = job.plan as Record<string, unknown>;
  const id = plan.workerJobId;
  if (typeof id !== 'string' || !isValidWorkerJobId(id)) return null;
  const currentRevision = buildTheaterRevisionHash(
    story, null, normalizeTheaterQuality(plan.quality), normalizeStyleOverride(plan.styleOverride),
  );
  return currentRevision === job.revisionHash ? id : null;
}

async function filmIsReady(job: FilmJob, workerJobId: string): Promise<boolean> {
  if (job.status === 'succeeded') return true;
  // The worker may have finished after the student left, before their browser could poll.
  try {
    const result = await fetchTheaterWorker('/jobs/' + encodeURIComponent(workerJobId), {
      signal: AbortSignal.timeout(4000),
    });
    return result.ok && (await result.json()).status === 'succeeded';
  } catch {
    return false;
  }
}

function movieUrls(storyId: string, workerJobId: string) {
  const query = new URLSearchParams({ storyId, workerJobId });
  const base = '/api/teacher-story-theater?' + query.toString();
  return { outputUrl: base + '&stream=video', previewUrl: base + '&stream=preview' };
}

async function streamFilm(request: Request, workerJobId: string, stream: 'video' | 'preview') {
  const range = stream === 'video' ? request.headers.get('range') : null;
  const file = stream === 'video' ? 'video.mp4' : 'preview.png';
  try {
    const upstream = await fetchTheaterWorker('/jobs/' + encodeURIComponent(workerJobId) + '/' + file, {
      headers: range ? { Range: range } : undefined,
      signal: request.signal,
    });
    if (upstream.status === 404) return response({ error: 'Film not available.' }, 404);
    if (!upstream.ok && upstream.status !== 416) {
      return response({ error: 'Could not load the film.' }, 502);
    }
    const headers = new Headers(privateHeaders);
    headers.set('Content-Type', stream === 'video' ? 'video/mp4' : 'image/png');
    headers.set('X-Content-Type-Options', 'nosniff');
    if (stream === 'video') headers.set('Accept-Ranges', 'bytes');
    for (const name of ['Content-Length', 'Content-Range']) {
      const value = upstream.headers.get(name);
      if (value) headers.set(name, value);
    }
    return new NextResponse(upstream.body, { status: upstream.status, headers });
  } catch {
    return response({ error: 'Could not load the film.' }, 502);
  }
}

export async function GET(request: Request) {
  const user = await currentUser();
  if (user?.role !== 'teacher') return response({ error: 'Teacher access required.' }, 403);

  const { searchParams } = new URL(request.url);
  const storyId = searchParams.get('storyId')?.trim();
  const workerJobId = searchParams.get('workerJobId')?.trim();
  const stream = searchParams.get('stream');
  if (!storyId) return response({ error: 'Missing storyId.' }, 400);
  if (stream !== null && stream !== 'video' && stream !== 'preview') {
    return response({ error: 'Invalid film format.' }, 400);
  }
  if (stream !== null && (!workerJobId || !isValidWorkerJobId(workerJobId))) {
    return response({ error: 'Invalid film reference.' }, 400);
  }

  // The dashboard permits teacher review of student work. Film playback further
  // requires publishing and an exact match to the material used to make the film.
  const story = await prisma.story.findFirst({
    where: { id: storyId, status: 'published', user: { role: 'student' } },
    select: {
      id: true,
      userId: true,
      title: true,
      sections: true,
      canvas: true,
      characterIds: true,
      characterSnapshots: true,
      videoJobs: {
        where: {
          model: THEATER_MODEL_TAG,
          status: { in: reviewableStatuses },
          ...(stream ? { plan: { path: ['workerJobId'], equals: workerJobId } } : {}),
        },
        select: {
          id: true, userId: true, revisionHash: true, plan: true, status: true, createdAt: true, updatedAt: true,
        },
        orderBy: { createdAt: 'desc' },
        take: stream ? 1 : 20,
      },
    },
  });
  const writingType = (story?.canvas as { writingType?: string } | null)?.writingType;
  if (!story || writingType === 'drama') return response({ error: 'Published story not found.' }, 404);

  const configured = Boolean(getTheaterWorkerConfig());
  if (!configured) {
    return stream
      ? response({ error: 'Short films are currently unavailable.' }, 503)
      : response({ configured, jobs: [] });
  }

  const jobs = await Promise.all(story.videoJobs.map(async job => {
    if (job.userId !== story.userId) return null;
    const id = matchingWorkerId(job, story);
    if (!id || (stream && id !== workerJobId) || !await filmIsReady(job, id)) return null;
    return {
      jobId: job.id,
      workerJobId: id,
      status: 'succeeded',
      createdAt: job.createdAt,
      updatedAt: job.updatedAt,
      ...movieUrls(story.id, id),
    };
  }));
  const ready = jobs.filter(job => job !== null);
  if (stream) {
    const film = ready[0];
    return film ? streamFilm(request, film.workerJobId, stream) : response({ error: 'Film not available.' }, 404);
  }
  return response({ configured, jobs: ready });
}
