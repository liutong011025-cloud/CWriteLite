import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import ts from 'typescript';
import * as storyPerformance from '../lib/story-performance';

type MockPerfRow = {
  id: string;
  storyId: string;
  inputHash: string;
  version: number;
  status: string;
  claimToken: string | null;
  expiresAt: Date | null;
  timeline: unknown;
  createdAt: Date;
  updatedAt: Date;
};

type MockStory = {
  id: string;
  userId: string;
  status: string;
  stage: string;
  title: string;
  sections: string[];
  content: string;
  canvas: Record<string, unknown>;
  characterIds: string[];
  characterSnapshots: Array<{ id: string; name: string; imageUrl: string; spriteUrl?: string }>;
  user: { username: string; role: string };
};

function loadDirectRoute(options: {
  user?: { id: string; username: string; role: string } | null;
  stories?: MockStory[];
  initialPerformances?: MockPerfRow[];
  deepseekConfigured?: boolean;
  chatHandler?: (opts: unknown) => Promise<string>;
  onCreateConflict?: boolean;
}) {
  const stories: MockStory[] = options.stories ?? [
    {
      id: 'story_alice_1',
      userId: 'user_alice',
      status: 'published',
      stage: 'finish',
      title: 'Starlight Adventure',
      sections: ['Bob stood nearby as Alice stepped into the forest. "Let us explore!"', 'Bob smiled warmly in the classroom.'],
      content: '',
      canvas: { writingType: 'story', nodes: [] },
      characterIds: ['c_alice', 'c_bob'],
      characterSnapshots: [
        { id: 'c_alice', name: 'Alice', imageUrl: '/alice.png' },
        { id: 'c_bob', name: 'Bob', imageUrl: '/bob.png' },
      ],
      user: { username: 'alice', role: 'student' },
    },
    {
      id: 'story_alice_draft',
      userId: 'user_alice',
      status: 'draft',
      stage: 'write',
      title: 'Unfinished Draft',
      sections: ['A secret draft sentence.'],
      content: '',
      canvas: { writingType: 'story', nodes: [] },
      characterIds: [],
      characterSnapshots: [],
      user: { username: 'alice', role: 'student' },
    },
  ];

  const performances: MockPerfRow[] = [...(options.initialPerformances ?? [])];
  let chatCalls = 0;
  let createCalls = 0;
  let seq = 1;

  const db = {
    story: {
      findFirst: async (query: { where: Record<string, unknown> }) => {
        const w = query.where;
        return (
          stories.find((s) => {
            if (s.id !== w.id) return false;
            if (typeof w.userId === 'string') return s.userId === w.userId;
            if (Array.isArray(w.OR)) {
              return w.OR.some((clause: Record<string, unknown>) => {
                if (typeof clause.userId === 'string') return s.userId === clause.userId;
                if (clause.status === 'published') {
                  const u = clause.user as { role?: string } | undefined;
                  return s.status === 'published' && (!u?.role || s.user.role === u.role);
                }
                return false;
              });
            }
            return false;
          }) ?? null
        );
      },
    },
    character: {
      findMany: async () => [],
    },
    storyPerformance: {
      findUnique: async (query: { where: { storyId_inputHash: { storyId: string; inputHash: string } } }) => {
        const { storyId, inputHash } = query.where.storyId_inputHash;
        return performances.find((p) => p.storyId === storyId && p.inputHash === inputHash) ?? null;
      },
      create: async (query: { data: Omit<MockPerfRow, 'id' | 'createdAt' | 'updatedAt' | 'timeline'> }) => {
        createCalls++;
        if (options.onCreateConflict) {
          const err = Object.assign(new Error('Unique constraint failed'), { code: 'P2002' });
          throw err;
        }
        const dup = performances.find(
          (p) => p.storyId === query.data.storyId && p.inputHash === query.data.inputHash,
        );
        if (dup) {
          throw Object.assign(new Error('Unique constraint failed'), { code: 'P2002' });
        }
        const row: MockPerfRow = {
          id: `perf_${seq++}`,
          ...query.data,
          timeline: null,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        performances.push(row);
        return row;
      },
      updateMany: async (query: {
        where: { id: string; status: string; claimToken: string | null };
        data: Partial<MockPerfRow>;
      }) => {
        const match = performances.find(
          (p) =>
            p.id === query.where.id &&
            p.status === query.where.status &&
            p.claimToken === query.where.claimToken,
        );
        if (!match) return { count: 0 };
        Object.assign(match, query.data, { updatedAt: new Date() });
        return { count: 1 };
      },
    },
  };

  const deps: Record<string, unknown> = {
    'node:crypto': { randomUUID },
    '@/lib/prisma': { prisma: db },
    '@/lib/session': {
      currentUser: async () =>
        options.user === undefined
          ? { id: 'user_alice', username: 'alice', role: 'student' }
          : options.user,
    },
    '@/lib/deepseek': {
      isConfigured: () => options.deepseekConfigured ?? true,
      chat: async (opts: unknown) => {
        chatCalls++;
        if (options.chatHandler) return options.chatHandler(opts);
        return '[["happy","enter_walk",1.06],["happy","step_closer",1.09],["neutral","none",1.04]]';
      },
    },
    '@/lib/story-performance': storyPerformance,
  };

  const src = readFileSync('app/api/story-theater/direct/route.ts', 'utf8');
  const js = ts.transpileModule(src, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const mod = { exports: {} as Record<string, (req: Request) => Promise<Response>> };
  new Function('require', 'module', 'exports', js)((name: string) => deps[name], mod, mod.exports);

  return {
    post: (body: unknown) =>
      mod.exports.POST(
        new Request('https://test.invalid/api/story-theater/direct', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        }),
      ),
    get: (query = '') =>
      mod.exports.GET(new Request(`https://test.invalid/api/story-theater/direct${query}`)),
    chatCalls: () => chatCalls,
    createCalls: () => createCalls,
    performances: () => performances,
    stories,
  };
}

test('the director cannot substitute an unrelated catalog location outside the shortlist', async () => {
  const ctx = loadDirectRoute({
    chatHandler: async () => JSON.stringify({
      scenes: [{ sceneId: 'scene-0', locationId: 'ocean' }],
      cues: [{}, {}, {}],
    }),
  });
  const response = await ctx.post({ kind: 'plan', storyId: 'story_alice_1' });
  const { timeline } = await response.json();
  assert.equal(timeline.source, 'ai');
  assert.equal(timeline.scenes[0].locationId, 'enchanted-forest');
});

test('POST plan claims before billing, sends rich structured context, persists AI timeline, and repeat POST is idempotent without re-calling LLM', async () => {
  let capturedPrompt: { messages?: Array<{ role: string; content: string }> } | null = null;
  const ctx = loadDirectRoute({
    chatHandler: async (opts) => {
      capturedPrompt = opts as { messages?: Array<{ role: string; content: string }> };
      return JSON.stringify({
        narrativeStyle: 'dialogue',
        audioMood: 'playful',
        scenes: [
          {
            sceneId: 'scene-0',
            locationId: 'enchanted-forest',
            timeOfDay: 'sunset',
            weather: 'clear',
            lighting: 'warm_sunlight',
            transition: 'fade',
            audioMood: 'playful',
            accents: ['autumn_leaves'],
          },
          {
            sceneId: 'scene-1',
            locationId: 'cozy-classroom',
            timeOfDay: 'night',
            weather: 'rain',
            lighting: 'magical_glow',
            transition: 'iris',
            audioMood: 'triumphant',
            accents: [],
          },
        ],
        cues: [
          { emotion: 'happy', motion: 'enter_walk', zoom: 1.04, cameraShot: 'wide', cameraFocusActorId: null, cameraShake: 'none', lighting: 'warm_sunlight', sfx: 'whoosh', reactions: [] },
          { emotion: 'happy', motion: 'step_closer', zoom: 1.22, cameraShot: 'closeup', cameraFocusActorId: 'c_alice', cameraShake: 'none', lighting: 'warm_sunlight', sfx: 'sparkle', reactions: [{ actorId: 'c_bob', emotion: 'happy', motion: 'none' }] },
          { emotion: 'happy', motion: 'none', zoom: 1.08, cameraShot: 'medium', cameraFocusActorId: 'c_bob', cameraShake: 'none', lighting: 'magical_glow', sfx: 'cheer', reactions: [] },
        ],
      });
    },
  });

  const first = await ctx.post({ kind: 'plan', storyId: 'story_alice_1' });
  assert.equal(first.status, 200);
  const firstBody = await first.json();
  assert.equal(firstBody.status, 'ready');
  assert.equal(firstBody.version, storyPerformance.PERFORMANCE_SCHEMA_VERSION);
  assert.equal(firstBody.timeline.source, 'ai');
  assert.equal(firstBody.timeline.catalogVersion, storyPerformance.SCENE_CATALOG_VERSION);
  assert.equal(firstBody.timeline.subtitleMode, 'auto_smart');
  assert.equal(firstBody.timeline.audioMood, 'playful');
  assert.equal(firstBody.timeline.narrativeStyle, 'dialogue');
  assert.equal(firstBody.timeline.scenes[0].locationId, 'enchanted-forest');
  assert.equal(firstBody.timeline.scenes[0].bg, '/scenes/v3/enchanted-forest/sunset.webp');
  assert.deepEqual(firstBody.timeline.scenes[0].accents, ['autumn_leaves']);
  assert.equal(firstBody.timeline.scenes[1].locationId, 'cozy-classroom');
  assert.equal(firstBody.timeline.scenes[1].realm, 'indoor');
  assert.equal(firstBody.timeline.scenes[1].weather, 'rain');
  assert.ok(firstBody.timeline.scenes[1].windowMask?.windowRect);
  assert.equal(firstBody.timeline.scenes[1].transition, 'iris');
  assert.equal(firstBody.timeline.cues[1].cameraShot, 'closeup');
  assert.equal(firstBody.timeline.cues[1].sfx, 'sparkle');
  assert.equal(firstBody.timeline.cues[1].reactions[0].actorId, 'c_bob');
  assert.equal(ctx.chatCalls(), 1);
  assert.equal(ctx.createCalls(), 1);
  assert.equal(ctx.performances()[0].status, 'ready');
  assert.equal(ctx.performances()[0].claimToken, null);

  // Verify Stage-1 Top-4 locationCandidates + structured payload were sent to LLM
  assert.ok(capturedPrompt?.messages?.[1]?.content);
  const sentPayload = JSON.parse(capturedPrompt.messages[1].content);
  assert.ok(Array.isArray(sentPayload.scenicCatalog) && sentPayload.scenicCatalog.length >= 14);
  assert.ok(Array.isArray(sentPayload.scenes) && sentPayload.scenes.length === 2);
  assert.equal(sentPayload.scenes[0].locationCandidates.length, 4);
  assert.equal(sentPayload.scenes[1].locationCandidates.length, 4);
  assert.ok(Array.isArray(sentPayload.characters) && sentPayload.characters.length === 2);
  assert.ok(Array.isArray(sentPayload.cues) && sentPayload.cues.length === 3);

  // Repeat POST hits persisted row with zero extra LLM calls
  const second = await ctx.post({ kind: 'plan', storyId: 'story_alice_1' });
  assert.equal(second.status, 200);
  const secondBody = await second.json();
  assert.equal(secondBody.hash, firstBody.hash);
  assert.equal(secondBody.status, 'ready');
  assert.equal(ctx.chatCalls(), 1, 'idempotent POST must never rebill LLM');
});

test('LLM timeout or error persists terminal rule-based fallback timeline cleanly', async () => {
  const ctx = loadDirectRoute({
    chatHandler: async () => {
      throw new Error('DeepSeek API request timed out');
    },
  });

  const resp = await ctx.post({ kind: 'plan', storyId: 'story_alice_1' });
  assert.equal(resp.status, 200);
  const data = await resp.json();
  assert.equal(data.status, 'fallback');
  assert.equal(data.timeline.source, 'fallback');
  assert.equal(data.timeline.subtitleMode, 'auto_smart');
  assert.equal(ctx.chatCalls(), 1);
  assert.equal(ctx.performances()[0].status, 'fallback');

  // Subsequent POST returns persisted fallback without automatic rebill
  const retry = await ctx.post({ kind: 'plan', storyId: 'story_alice_1' });
  assert.equal(retry.status, 200);
  assert.equal(ctx.chatCalls(), 1, 'terminal fallback must not auto-rebill');
});

test('active pending claim returns 202 with Retry-After and stale expired claim finalizes to fallback without rebill', async () => {
  const story = {
    id: 'story_alice_1',
    userId: 'user_alice',
    status: 'published',
    stage: 'finish',
    title: 'Starlight Adventure',
    sections: ['Alice stepped into the forest. "Let us explore!"', 'Bob smiled warmly.'],
    content: '',
    canvas: { writingType: 'story', nodes: [] },
    characterIds: ['c_alice', 'c_bob'],
    characterSnapshots: [
      { id: 'c_alice', name: 'Alice', imageUrl: '/alice.png' },
      { id: 'c_bob', name: 'Bob', imageUrl: '/bob.png' },
    ],
    user: { username: 'alice', role: 'student' },
  };
  const hash = storyPerformance.computeStoryPerformanceHash(story);

  // 1. Active in-flight claim -> 202 Retry-After, zero LLM call
  const activeCtx = loadDirectRoute({
    stories: [story],
    initialPerformances: [
      {
        id: 'perf_active',
        storyId: story.id,
        inputHash: hash,
        version: 1,
        status: 'pending',
        claimToken: 'tok_active',
        expiresAt: new Date(Date.now() + 30_000),
        timeline: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    ],
  });

  const postPending = await activeCtx.post({ kind: 'plan', storyId: story.id });
  assert.equal(postPending.status, 202);
  assert.equal(postPending.headers.get('retry-after'), '2');
  assert.equal(activeCtx.chatCalls(), 0);

  const getPending = await activeCtx.get(`?storyId=${story.id}`);
  assert.equal(getPending.status, 202);
  assert.equal(getPending.headers.get('retry-after'), '2');

  // 2. Stale expired claim -> finalized to terminal fallback with ZERO rebill
  const staleCtx = loadDirectRoute({
    stories: [story],
    initialPerformances: [
      {
        id: 'perf_stale',
        storyId: story.id,
        inputHash: hash,
        version: 1,
        status: 'pending',
        claimToken: 'tok_stale',
        expiresAt: new Date(Date.now() - 5_000),
        timeline: null,
        createdAt: new Date(Date.now() - 60_000),
        updatedAt: new Date(Date.now() - 60_000),
      },
    ],
  });

  const stalePost = await staleCtx.post({ kind: 'plan', storyId: story.id });
  assert.equal(stalePost.status, 200);
  const staleData = await stalePost.json();
  assert.equal(staleData.status, 'fallback');
  assert.equal(staleData.timeline.source, 'fallback');
  assert.equal(staleCtx.chatCalls(), 0, 'stale claim must NEVER auto-rebill LLM');
  assert.equal(staleCtx.performances()[0].status, 'fallback');
  assert.equal(staleCtx.performances()[0].claimToken, null);
});

test('concurrent P2002 create race returns 202 pending without calling LLM', async () => {
  const ctx = loadDirectRoute({ onCreateConflict: true });
  const resp = await ctx.post({ kind: 'plan', storyId: 'story_alice_1' });
  assert.equal(resp.status, 202);
  assert.equal(resp.headers.get('retry-after'), '2');
  assert.equal(ctx.chatCalls(), 0);
});

test('over-limit stories (>100 lines) persist deterministic fallback without calling LLM', async () => {
  const longStory: MockStory = {
    id: 'story_huge',
    userId: 'user_alice',
    status: 'draft',
    stage: 'finish',
    title: 'Very Long Epic',
    sections: Array.from({ length: 105 }, (_, i) => `Sentence number ${i + 1} happened in the valley.`),
    content: '',
    canvas: { writingType: 'story', nodes: [] },
    characterIds: [],
    characterSnapshots: [],
    user: { username: 'alice', role: 'student' },
  };
  const ctx = loadDirectRoute({ stories: [longStory] });
  const resp = await ctx.post({ kind: 'plan', storyId: 'story_huge' });
  assert.equal(resp.status, 200);
  const data = await resp.json();
  assert.equal(data.status, 'fallback');
  assert.equal(ctx.chatCalls(), 0, 'over-limit story must not invoke DeepSeek');
});

test('GET allows authorized published teacher replay while blocking unpublished drafts and teacher POST', async () => {
  const teacherCtx = loadDirectRoute({
    user: { id: 'teacher_1', username: 'ms_lin', role: 'teacher' },
  });

  // Teacher cannot trigger POST plan on student's story (owner-only)
  const teacherPost = await teacherCtx.post({ kind: 'plan', storyId: 'story_alice_1' });
  assert.equal(teacherPost.status, 404);
  assert.equal(teacherCtx.chatCalls(), 0);

  // Teacher CAN GET published student story performance
  const teacherGetPub = await teacherCtx.get('?storyId=story_alice_1');
  assert.equal(teacherGetPub.status, 200);
  const pubData = await teacherGetPub.json();
  assert.ok(pubData.timeline);
  assert.equal(pubData.timeline.subtitleMode, 'auto_smart');

  // Teacher CANNOT GET unpublished student draft
  const teacherGetDraft = await teacherCtx.get('?storyId=story_alice_draft');
  assert.equal(teacherGetDraft.status, 404);

  // Other student cannot GET Alice's story
  const bobCtx = loadDirectRoute({
    user: { id: 'user_bob', username: 'bob', role: 'student' },
  });
  const bobGet = await bobCtx.get('?storyId=story_alice_1');
  assert.equal(bobGet.status, 404);
});
