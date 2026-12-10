import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { currentUser } from '@/lib/session';
import { THEATER_MODEL_TAG } from '@/lib/story-theater';

export async function GET() {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: 'Please log in.' }, { status: 401 });

  const stories = await prisma.story.findMany({
    where: {
      userId: user.id,
      videoJobs: { some: { userId: user.id, model: THEATER_MODEL_TAG } },
    },
    select: {
      id: true,
      videoJobs: {
        where: { userId: user.id, model: THEATER_MODEL_TAG },
        orderBy: { createdAt: 'desc' },
        take: 1,
        select: { status: true },
      },
    },
  });

  return NextResponse.json({
    films: stories.map(story => ({ storyId: story.id, ready: story.videoJobs[0]?.status === 'succeeded' })),
  }, { headers: { 'Cache-Control': 'private, no-store' } });
}
