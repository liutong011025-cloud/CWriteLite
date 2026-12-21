import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { NextResponse } from 'next/server';
import ts from 'typescript';

const source = readFileSync('app/api/teacher-dashboard/route.ts', 'utf8');
const code = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;

type StoryRecord = {
  id: string;
  role: 'student' | 'teacher' | 'admin';
  title: string;
  content: string;
  sections: string[];
  canvas: Record<string, unknown>;
};

const sampleStories: StoryRecord[] = [
  {
    id: 'student-story-1',
    role: 'student',
    title: 'Lantern in the Woods',
    content: 'Mina followed the lantern across the quiet bridge.',
    sections: ['Mina followed the lantern across the quiet bridge.'],
    canvas: {},
  },
  {
    id: 'teacher-draft-1',
    role: 'teacher',
    title: 'Private Teacher Draft',
    content: 'Confidential lesson draft.',
    sections: ['Confidential lesson draft.'],
    canvas: {},
  },
  {
    id: 'admin-draft-1',
    role: 'admin',
    title: 'Private Admin Draft',
    content: 'Internal admin notes.',
    sections: ['Internal admin notes.'],
    canvas: {},
  },
];

function setup(role: 'teacher' | 'student' | 'anonymous' = 'teacher') {
  const findFirstCalls: unknown[] = [];
  let findUniqueCalls = 0;
  let chatCalls = 0;

  const dependencies: Record<string, unknown> = {
    'next/server': { NextResponse },
    '@/lib/session': {
      currentUser: async () => (role === 'anonymous' ? null : { id: 'u1', username: 'ms_lin', role }),
    },
    '@/lib/prisma': {
      prisma: {
        story: {
          findUnique: async () => {
            findUniqueCalls += 1;
            throw new Error('advice action must not use unscoped findUnique');
          },
          findFirst: async (query: { where?: { id?: string; user?: { role?: string } } }) => {
            findFirstCalls.push(query);
            const id = query.where?.id;
            const requiredRole = query.where?.user?.role;
            return (
              sampleStories.find(
                (story) => story.id === id && (!requiredRole || story.role === requiredRole),
              ) ?? null
            );
          },
        },
      },
    },
    '@/lib/adventure-progress': { adventureProgress: () => ({ count: 0 }) },
    '@/lib/deepseek': {
      chat: async () => {
        chatCalls += 1;
        return 'Encouraging, specific feedback.';
      },
    },
    '@/lib/local-preview': { localPreviewEnabled: () => false },
    '@/lib/teacher-revision': {
      REVIEW_BATCH_SIZE: 10,
      MAX_TRACKED_CHANGES: 40,
      reviewSentences: () => [],
      trackedChanges: () => [],
    },
  };

  const mod = { exports: {} as { POST: (request: Request) => Promise<Response> } };
  new Function('require', 'module', 'exports', code)(
    (id: string) => dependencies[id],
    mod,
    mod.exports,
  );

  return {
    post: (body: Record<string, unknown>) =>
      mod.exports.POST(
        new Request('https://cwrite.test/api/teacher-dashboard', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        }),
      ),
    findFirstCalls,
    getFindUniqueCalls: () => findUniqueCalls,
    getChatCalls: () => chatCalls,
  };
}

test('teacher dashboard advice action rejects non-teachers before DB or AI access', async () => {
  for (const role of ['anonymous', 'student'] as const) {
    const ctx = setup(role);
    const res = await ctx.post({ action: 'advice', storyId: 'student-story-1' });
    assert.equal(res.status, 403);
    assert.equal(ctx.findFirstCalls.length, 0);
    assert.equal(ctx.getChatCalls(), 0);
  }
});

test('teacher dashboard advice action scopes story lookup to student role only', async () => {
  const ctx = setup('teacher');

  for (const nonStudentId of ['teacher-draft-1', 'admin-draft-1']) {
    const blocked = await ctx.post({ action: 'advice', storyId: nonStudentId });
    assert.equal(blocked.status, 404);
  }
  assert.equal(ctx.getFindUniqueCalls(), 0);
  assert.equal(ctx.getChatCalls(), 0);

  const allowed = await ctx.post({ action: 'advice', storyId: 'student-story-1' });
  assert.equal(allowed.status, 200);
  assert.deepEqual(await allowed.json(), { message: 'Encouraging, specific feedback.' });
  assert.equal(ctx.getChatCalls(), 1);
  assert.deepEqual((ctx.findFirstCalls[0] as { where: unknown }).where, {
    id: 'teacher-draft-1',
    user: { role: 'student' },
  });
});
