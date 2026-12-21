import { NextResponse } from 'next/server';
import type { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { currentUser } from '@/lib/session';
import {
  THEATER_JOB_MODE,
  THEATER_MODEL_TAG,
  buildTheaterProxyUrls,
  buildTheaterRevisionHash,
  buildTheaterSubmissionPayload,
  fetchTheaterWorker,
  getTheaterWorkerConfig,
  isValidWorkerJobId,
  normalizeStyleOverride,
  normalizeTheaterQuality,
  resolveStoryCharacters,
} from '@/lib/story-theater';

export const maxDuration = 60;
export const preferredRegion = 'hkg1';

function asPlanObject(plan: unknown): Record<string, unknown> {
  if (plan && typeof plan === 'object' && !Array.isArray(plan)) {
    return plan as Record<string, unknown>;
  }
  return {};
}

export async function POST(request: Request) {
  const user = await currentUser();
  if (!user) {
    return NextResponse.json({ error: 'Please log in.' }, { status: 401 });
  }

  if (!getTheaterWorkerConfig()) {
    return NextResponse.json(
      { error: 'Story Theater worker is not configured.', configured: false },
      { status: 503 },
    );
  }

  let body: Record<string, unknown>;
  try {
    const parsed = await request.json();
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
    }
    body = parsed as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
  }

  const storyId = typeof body.storyId === 'string' ? body.storyId.trim() : '';
  if (!storyId) {
    return NextResponse.json({ error: 'Missing storyId.' }, { status: 400 });
  }

  const dramaId = typeof body.dramaId === 'string' && body.dramaId.trim() ? body.dramaId.trim() : null;
  const quality = normalizeTheaterQuality(body.quality);
  const styleOverride = normalizeStyleOverride(body.styleOverride);

  const story = await prisma.story.findFirst({
    where: { id: storyId, userId: user.id },
  });
  if (!story) {
    return NextResponse.json({ error: 'Story not found.' }, { status: 404 });
  }

  const drama = dramaId
    ? await prisma.story.findFirst({ where: { id: dramaId, userId: user.id } })
    : null;
  if (dramaId && !drama) {
    return NextResponse.json({ error: 'Drama not found.' }, { status: 404 });
  }

  const charIds = Array.from(
    new Set([...(story.characterIds || []), ...(drama?.characterIds || [])]),
  );
  const dbChars = charIds.length
    ? await prisma.character.findMany({
        where: { id: { in: charIds }, userId: user.id },
      })
    : [];

  const mergedSnapshots = [
    ...(Array.isArray(story.characterSnapshots) ? story.characterSnapshots : []),
    ...(Array.isArray(drama?.characterSnapshots) ? drama.characterSnapshots : []),
  ];
  const characters = resolveStoryCharacters(dbChars, mergedSnapshots);

  const revisionHash = buildTheaterRevisionHash(story, drama, quality, styleOverride);

  const existing = await prisma.videoJob.findUnique({
    where: { storyId_revisionHash: { storyId: story.id, revisionHash } },
  });
  if (existing && existing.status === 'succeeded' && existing.outputUrl) {
    const existingPlan = asPlanObject(existing.plan);
    const existingWorkerJobId =
      typeof existingPlan.workerJobId === 'string' ? existingPlan.workerJobId : null;
    return NextResponse.json({
      cached: true,
      jobId: existing.id,
      workerJobId: existingWorkerJobId,
      status: existing.status,
      stage: 'succeeded',
      styleId: existingPlan.styleId ?? null,
      styleRationale: existingPlan.styleRationale ?? null,
      duration: existingPlan.duration ?? null,
      plan: existing.plan,
      outputUrl: existing.outputUrl,
      previewUrl: existingWorkerJobId
        ? buildTheaterProxyUrls(story.id, existingWorkerJobId).previewUrl
        : null,
    });
  }

  const payload = buildTheaterSubmissionPayload({
    story,
    drama,
    username: 'Student Author',
    characters,
    revisionHash,
    quality,
    styleOverride,
  });

  let workerResp: Response;
  try {
    workerResp = await fetchTheaterWorker('/jobs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  } catch (error) {
    console.error('Story Theater worker submit failed', error instanceof Error ? error.message : 'error');
    return NextResponse.json(
      { error: 'Unable to reach Story Theater worker.' },
      { status: 502, headers: { 'Cache-Control': 'private, no-store' } },
    );
  }

  if (!workerResp.ok) {
    console.error('Story Theater worker rejected job', workerResp.status);
    return NextResponse.json(
      { error: 'Story Theater worker could not start this film.' },
      { status: 502, headers: { 'Cache-Control': 'private, no-store' } },
    );
  }

  let workerJob: Record<string, unknown>;
  try {
    workerJob = (await workerResp.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json(
      { error: 'Story Theater worker returned an invalid JSON response.' },
      { status: 502 },
    );
  }

  const workerJobId = typeof workerJob.jobId === 'string' ? workerJob.jobId : '';
  if (!isValidWorkerJobId(workerJobId)) {
    return NextResponse.json(
      { error: 'Story Theater worker returned an invalid jobId.' },
      { status: 502 },
    );
  }

  const proxyUrls = buildTheaterProxyUrls(story.id, workerJobId);
  const status = typeof workerJob.status === 'string' ? workerJob.status : 'queued';
  const stage = typeof workerJob.stage === 'string' ? workerJob.stage : status;
  const errorMessage = typeof workerJob.error === 'string' ? workerJob.error : '';
  const duration = typeof workerJob.duration === 'number' ? workerJob.duration : null;

  const planData: Prisma.InputJsonObject = {
    mode: THEATER_JOB_MODE,
    workerJobId,
    quality,
    styleOverride,
    styleId: typeof workerJob.styleId === 'string' ? workerJob.styleId : null,
    styleRationale: typeof workerJob.styleRationale === 'string' ? workerJob.styleRationale : null,
    duration,
  };

  const saved = await prisma.videoJob.upsert({
    where: { storyId_revisionHash: { storyId: story.id, revisionHash } },
    create: {
      userId: user.id,
      storyId: story.id,
      revisionHash,
      model: THEATER_MODEL_TAG,
      status,
      errorMessage,
      plan: planData,
      outputUrl: status === 'succeeded' ? proxyUrls.outputUrl : '',
    },
    update: {
      model: THEATER_MODEL_TAG,
      status,
      errorMessage,
      plan: planData,
      outputUrl: status === 'succeeded' ? proxyUrls.outputUrl : '',
    },
  });

  return NextResponse.json(
    {
      jobId: saved.id,
      workerJobId,
      cached: Boolean(workerJob.cached),
      status,
      stage,
      styleId: planData.styleId,
      styleRationale: planData.styleRationale,
      duration,
      plan: planData,
      outputUrl: status === 'succeeded' ? proxyUrls.outputUrl : null,
      previewUrl: status === 'succeeded' ? proxyUrls.previewUrl : null,
    },
    { status: status === 'succeeded' || workerJob.cached ? 200 : 202 },
  );
}

export async function GET(request: Request) {
  const user = await currentUser();
  if (!user) {
    return NextResponse.json({ error: 'Please log in.' }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const storyId = (searchParams.get('storyId') || '').trim();
  const workerJobId = (searchParams.get('workerJobId') || '').trim();
  const stream = searchParams.get('stream');

  if (!storyId) {
    return NextResponse.json({ error: 'Missing storyId parameter.' }, { status: 400 });
  }

  const story = await prisma.story.findFirst({
    where: { id: storyId, userId: user.id },
  });
  if (!story) {
    return NextResponse.json({ error: 'Story not found.' }, { status: 404 });
  }

  if (!workerJobId) {
    const dbJobs = await prisma.videoJob.findMany({
      where: { storyId: story.id, userId: user.id, model: THEATER_MODEL_TAG },
      orderBy: { createdAt: 'desc' },
      take: 20,
    });
    const jobs = dbJobs.map((job) => {
      const plan = asPlanObject(job.plan);
      const wId = typeof plan.workerJobId === 'string' ? plan.workerJobId : null;
      const proxy = wId ? buildTheaterProxyUrls(story.id, wId) : null;
      return {
        jobId: job.id,
        workerJobId: wId,
        revisionHash: job.revisionHash,
        status: job.status,
        errorMessage: job.errorMessage || null,
        plan,
        outputUrl: job.status === 'succeeded' ? job.outputUrl || proxy?.outputUrl || null : null,
        previewUrl: job.status === 'succeeded' ? proxy?.previewUrl || null : null,
        createdAt: job.createdAt,
        updatedAt: job.updatedAt,
      };
    });

    if (!getTheaterWorkerConfig()) {
      return NextResponse.json(
        { configured: false, styles: [], jobs },
        { headers: { 'Cache-Control': 'private, no-store' } },
      );
    }

    let styles: unknown[] = [];
    try {
      const stylesResp = await fetchTheaterWorker('/styles');
      if (stylesResp.ok) {
        const data = (await stylesResp.json()) as { styles?: unknown[] };
        styles = Array.isArray(data.styles) ? data.styles : [];
      }
    } catch {
      styles = [];
    }

    return NextResponse.json(
      { configured: true, styles, jobs },
      { headers: { 'Cache-Control': 'private, no-store' } },
    );
  }

  if (!isValidWorkerJobId(workerJobId)) {
    return NextResponse.json({ error: 'Invalid workerJobId.' }, { status: 400 });
  }

  // Strict IDOR protection: verify ownership in Prisma before contacting worker
  const ownedJob = await prisma.videoJob.findFirst({
    where: {
      storyId: story.id,
      userId: user.id,
      model: THEATER_MODEL_TAG,
      plan: { path: ['workerJobId'], equals: workerJobId },
    },
  });
  if (!ownedJob) {
    return NextResponse.json({ error: 'Story Theater job not found.' }, { status: 404 });
  }

  if (!getTheaterWorkerConfig()) {
    return NextResponse.json(
      { error: 'Story Theater worker is not configured.', configured: false },
      { status: 503 },
    );
  }

  if (stream === 'video') {
    const range = request.headers.get('range');
    let upstream: Response;
    try {
      upstream = await fetchTheaterWorker(`/jobs/${encodeURIComponent(workerJobId)}/video.mp4`, {
        headers: range ? { Range: range } : undefined,
      });
    } catch (error) {
      console.error('Story Theater video stream failed', error instanceof Error ? error.message : 'error');
      return NextResponse.json(
        { error: 'Unable to stream Story Theater video.' },
        { status: 502, headers: { 'Cache-Control': 'private, no-store' } },
      );
    }

    if (upstream.status === 416) {
      const headers: Record<string, string> = {
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
      };
      const contentRange = upstream.headers.get('Content-Range');
      if (contentRange) {
        headers['Content-Range'] = contentRange;
      }
      return new NextResponse(null, { status: 416, headers });
    }

    if (!upstream.ok) {
      const status = upstream.status === 404 || upstream.status === 409 ? upstream.status : 502;
      const message =
        status === 404
          ? 'Story Theater video not found.'
          : status === 409
            ? 'Story Theater video is not ready yet.'
            : 'Unable to stream Story Theater video.';
      return NextResponse.json(
        { error: message },
        { status, headers: { 'Cache-Control': 'private, no-store' } },
      );
    }

    const headers: Record<string, string> = {
      'Content-Type': 'video/mp4',
      'Accept-Ranges': 'bytes',
      'Cache-Control': 'private, max-age=3600',
      'X-Content-Type-Options': 'nosniff',
    };
    const contentLength = upstream.headers.get('Content-Length');
    if (contentLength) {
      headers['Content-Length'] = contentLength;
    }
    const contentRange = upstream.headers.get('Content-Range');
    if (contentRange) {
      headers['Content-Range'] = contentRange;
    }
    return new NextResponse(upstream.body, {
      status: upstream.status,
      headers,
    });
  }

  if (stream === 'preview') {
    let upstream: Response;
    try {
      upstream = await fetchTheaterWorker(`/jobs/${encodeURIComponent(workerJobId)}/preview.png`);
    } catch (error) {
      console.error('Story Theater preview fetch failed', error instanceof Error ? error.message : 'error');
      return NextResponse.json(
        { error: 'Unable to fetch Story Theater preview.' },
        { status: 502, headers: { 'Cache-Control': 'private, no-store' } },
      );
    }

    if (!upstream.ok) {
      const status = upstream.status === 404 || upstream.status === 409 ? upstream.status : 502;
      const message =
        status === 404
          ? 'Story Theater preview not found.'
          : status === 409
            ? 'Story Theater preview is not ready yet.'
            : 'Unable to fetch Story Theater preview.';
      return NextResponse.json(
        { error: message },
        { status, headers: { 'Cache-Control': 'private, no-store' } },
      );
    }

    const headers: Record<string, string> = {
      'Content-Type': 'image/png',
      'Cache-Control': 'private, max-age=3600',
      'X-Content-Type-Options': 'nosniff',
    };
    const contentLength = upstream.headers.get('Content-Length');
    if (contentLength) {
      headers['Content-Length'] = contentLength;
    }
    return new NextResponse(upstream.body, {
      status: upstream.status,
      headers,
    });
  }

  let pollResp: Response;
  try {
    pollResp = await fetchTheaterWorker(`/jobs/${encodeURIComponent(workerJobId)}`);
  } catch (error) {
    console.error('Story Theater poll failed', error instanceof Error ? error.message : 'error');
    return NextResponse.json(
      { error: 'Unable to poll Story Theater worker.' },
      { status: 502, headers: { 'Cache-Control': 'private, no-store' } },
    );
  }

  if (!pollResp.ok) {
    const status = pollResp.status === 404 ? 404 : 502;
    return NextResponse.json(
      { error: 'Unable to fetch worker job status.' },
      { status, headers: { 'Cache-Control': 'private, no-store' } },
    );
  }

  const job = (await pollResp.json()) as Record<string, unknown>;
  const proxyUrls = buildTheaterProxyUrls(story.id, workerJobId);
  const status = typeof job.status === 'string' ? job.status : ownedJob.status;
  const errorMessage = typeof job.error === 'string' ? job.error : '';
  const prevPlan = asPlanObject(ownedJob.plan);
  const syncedPlan: Prisma.InputJsonObject = {
    mode: THEATER_JOB_MODE,
    workerJobId: typeof job.jobId === 'string' ? job.jobId : workerJobId,
    quality:
      typeof job.quality === 'string'
        ? job.quality
        : typeof prevPlan.quality === 'string'
          ? prevPlan.quality
          : '720p30',
    styleOverride:
      job.styleOverride !== undefined
        ? typeof job.styleOverride === 'string'
          ? job.styleOverride
          : null
        : typeof prevPlan.styleOverride === 'string'
          ? prevPlan.styleOverride
          : null,
    styleId:
      typeof job.styleId === 'string'
        ? job.styleId
        : typeof prevPlan.styleId === 'string'
          ? prevPlan.styleId
          : null,
    styleRationale:
      typeof job.styleRationale === 'string'
        ? job.styleRationale
        : typeof prevPlan.styleRationale === 'string'
          ? prevPlan.styleRationale
          : null,
    duration:
      typeof job.duration === 'number'
        ? job.duration
        : typeof prevPlan.duration === 'number'
          ? prevPlan.duration
          : null,
  };

  await prisma.videoJob.update({
    where: { id: ownedJob.id },
    data: {
      status,
      errorMessage,
      outputUrl: status === 'succeeded' ? proxyUrls.outputUrl : '',
      plan: syncedPlan,
    },
  });

  return NextResponse.json({
    ...job,
    videoJobId: ownedJob.id,
    workerJobId: syncedPlan.workerJobId,
    outputUrl: status === 'succeeded' ? proxyUrls.outputUrl : null,
    previewUrl: status === 'succeeded' ? proxyUrls.previewUrl : null,
  });
}
