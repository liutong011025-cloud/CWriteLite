import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { NextResponse } from 'next/server';
import ts from 'typescript';
import * as theater from '../lib/story-theater';

const published = {
  id: 'story-1', userId: 'student-1', title: 'A Lantern at Sea',
  sections: ['Mina turned on a light.'], canvas: { writingType: 'story' },
  characterIds: [], characterSnapshots: [],
};
const currentRevision = theater.buildTheaterRevisionHash(published, null, '720p30', null);
const currentFilm = {
  id: 'film-1', userId: published.userId, revisionHash: currentRevision,
  plan: { workerJobId: 'worker-1', mode: theater.THEATER_JOB_MODE },
  status: 'succeeded', createdAt: new Date(0), updatedAt: new Date(0),
};

const source = readFileSync('app/api/teacher-story-theater/route.ts', 'utf8');
const code = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;

function setup({
  role = 'teacher',
  story = published,
  jobs = [currentFilm],
}: {
  role?: 'teacher' | 'student' | 'anonymous';
  story?: typeof published | null;
  jobs?: Array<typeof currentFilm>;
} = {}) {
  const reads: unknown[] = [];
  const workerCalls: Array<{ path: string; range: string | null }> = [];
  const dependencies: Record<string, unknown> = {
    'next/server': { NextResponse },
    '@/lib/session': { currentUser: async () => role === 'anonymous' ? null : { role } },
    '@/lib/prisma': { prisma: { story: { findFirst: async (query: unknown) => {
      reads.push(query);
      return story ? { ...story, videoJobs: jobs } : null;
    } } } },
    '@/lib/story-theater': {
      ...theater,
      getTheaterWorkerConfig: () => true,
      fetchTheaterWorker: async (path: string, init?: RequestInit) => {
        const range = new Headers(init?.headers).get('Range');
        workerCalls.push({ path, range });
        if (path.endsWith('/video.mp4')) {
          return new Response(new Uint8Array([1, 2, 3, 4]), {
            status: 206, headers: { 'Content-Length': '4', 'Content-Range': 'bytes 0-3/92' },
          });
        }
        return Response.json({ status: 'succeeded' });
      },
    },
  };
  const module = { exports: {} as { GET: (request: Request) => Promise<Response> } };
  new Function('require', 'module', 'exports', code)(
    (id: string) => dependencies[id], module, module.exports,
  );
  return {
    reads, workerCalls,
    get: (query = '', init?: RequestInit) => module.exports.GET(
      new Request('https://cwrite.test/api/teacher-story-theater?storyId=' + published.id + query, init),
    ),
  };
}

test('require a teacher session before looking up a film for review', async () => {
  for (const role of ['anonymous', 'student'] as const) {
    const review = setup({ role });
    assert.equal((await review.get()).status, 403);
    assert.deepEqual(review.reads, []);
    assert.deepEqual(review.workerCalls, []);
  }
});

test('review forms require published student stories and only expose the current Story revision', async () => {
  const oldRevision = theater.buildTheaterRevisionHash(
    { ...published, sections: ['An earlier draft.'] }, null, '720p30', null,
  );
  const review = setup({ jobs: [
    currentFilm,
    { ...currentFilm, id: 'older', revisionHash: oldRevision },
    { ...currentFilm, id: 'other', userId: 'other-student' },
  ] });
  const result = await review.get();
  assert.equal(result.headers.get('Cache-Control'), 'private, no-store');
  const data = await result.json();
  assert.deepEqual(data.jobs.map((job: { jobId: string }) => job.jobId), ['film-1']);
  assert.equal(data.jobs[0].outputUrl, '/api/teacher-story-theater?storyId=story-1&workerJobId=worker-1&stream=video');
  assert.equal('plan' in data.jobs[0], false);
  assert.deepEqual((review.reads[0] as { where: unknown }).where, {
    id: published.id, status: 'published', user: { role: 'student' },
  });
  assert.equal((await setup({ story: null }).get()).status, 404);
});

test('discover a ready film when the student left during rendering', async () => {
  const review = setup({ jobs: [{ ...currentFilm, status: 'running' }] });
  const result = await review.get();
  assert.equal((await result.json()).jobs[0].status, 'succeeded');
  assert.deepEqual(review.workerCalls, [{ path: '/jobs/worker-1', range: null }]);
});

test('stream the current film by byte range and retain private playback', async () => {
  const review = setup();
  const result = await review.get('&workerJobId=worker-1&stream=video', { headers: { Range: 'bytes=0-3' } });
  assert.equal(result.status, 206);
  assert.equal(result.headers.get('Accept-Ranges'), 'bytes');
  assert.equal(result.headers.get('Content-Range'), 'bytes 0-3/92');
  assert.equal(result.headers.get('Cache-Control'), 'private, no-store');
  assert.deepEqual(new Uint8Array(await result.arrayBuffer()), new Uint8Array([1, 2, 3, 4]));
  assert.deepEqual(review.workerCalls, [{ path: '/jobs/worker-1/video.mp4', range: 'bytes=0-3' }]);
});
