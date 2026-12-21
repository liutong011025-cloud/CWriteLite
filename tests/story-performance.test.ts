import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import {
  SCENIC_BACKGROUND_CATALOG,
  buildAiDirectorPayload,
  buildCanonicalPanels,
  buildFallbackDirections,
  buildPerformanceTimeline,
  computeStoryPerformanceHash,
  parseAiDirectorReply,
  resolveCueCaptionDisplay,
  sha256Hex,
  validatePerformanceTimeline,
  withinAiDirectorLimits,
  type PerformanceStoryInput,
} from '../lib/story-performance';
import { computeCameraTransform } from '../lib/story-canvas-renderer';
import {
  ProxyAssetError,
  fetchSafeProxyImage,
  sniffRasterImageMime,
  validateProxyImageUrl,
} from '../lib/story-performance-asset';

test('pure TypeScript sha256Hex matches node:crypto sha256 exactly', () => {
  for (const sample of ['', 'hello world', '你好，故事剧场！', 'a'.repeat(1024)]) {
    const expected = createHash('sha256').update(sample).digest('hex');
    assert.equal(sha256Hex(sample), expected);
  }
});

test('canonical inputHash is deterministic and ignores stage, status, updatedAt, activeSection, and pin', () => {
  const baseStory = {
    id: 'story_1',
    title: 'Moonlight Crossing',
    status: 'draft',
    stage: 'write',
    updatedAt: '2026-12-01T10:00:00.000Z',
    activeSection: 0,
    pin: { x: 10, y: 20 },
    sections: [
      'Alice met Bob by the river. "Ready to cross?" Alice asked.',
      'Bob smiled. "Let us go together!"',
    ],
    canvas: {
      writingType: 'story' as const,
      adventureTopic: 'forest',
      nodes: [
        { id: 'n-set', type: 'setting' as const, label: 'river', imageUrl: '/river.webp', x: 0, y: 0 },
      ],
      edges: [],
    },
    characterSnapshots: [
      { id: 'alice', name: 'Alice', imageUrl: '/alice.png', spriteUrl: '/alice-sprite.png' },
      { id: 'bob', name: 'Bob', imageUrl: '/bob.png', spriteUrl: '/bob-sprite.png' },
    ],
  };

  const mutatedVolatile = {
    ...baseStory,
    status: 'published',
    stage: 'finish',
    updatedAt: '2026-12-21T16:30:00.000Z',
    activeSection: 4,
    pin: { x: 88, y: 72 },
  };

  const hash1 = computeStoryPerformanceHash(baseStory);
  const hash2 = computeStoryPerformanceHash(mutatedVolatile);
  assert.equal(hash1, hash2, 'volatile fields must not change inputHash');

  const mutatedText = {
    ...baseStory,
    sections: [
      'Alice met Bob by the river. "Ready to leap?" Alice asked.',
      baseStory.sections[1],
    ],
  };
  assert.notEqual(
    computeStoryPerformanceHash(mutatedText),
    hash1,
    'text edits must produce a new inputHash',
  );

  const mutatedCastAsset = {
    ...baseStory,
    characterSnapshots: [
      { id: 'alice', name: 'Alice', imageUrl: '/alice-v2.png', spriteUrl: '/alice-v2-sprite.png' },
      baseStory.characterSnapshots[1],
    ],
  };
  assert.notEqual(
    computeStoryPerformanceHash(mutatedCastAsset),
    hash1,
    'character asset edits must produce a new inputHash',
  );
});

test('Drama mode preserves all 8 actors with exact bottom-center x/y, scale, and flipped coordinates', () => {
  const snapshots = Array.from({ length: 8 }, (_, idx) => ({
    id: `actor_${idx + 1}`,
    name: `Hero ${idx + 1}`,
    imageUrl: `/hero-${idx + 1}.png`,
    spriteUrl: `/hero-${idx + 1}-sprite.png`,
  }));

  const dramaActors = [
    { characterId: 'actor_1', x: 10, y: 72, scale: 0.65, flipped: false },
    { characterId: 'actor_2', x: 22, y: 88, scale: 1.15, flipped: true },
    { characterId: 'actor_3', x: 35, y: 60, scale: 0.8, flipped: false },
    { characterId: 'actor_4', x: 47, y: 92, scale: 1.4, flipped: true },
    { characterId: 'actor_5', x: 58, y: 80, scale: 0.9, flipped: false },
    { characterId: 'actor_6', x: 70, y: 86, scale: 1.25, flipped: true },
    { characterId: 'actor_7', x: 82, y: 68, scale: 0.75, flipped: false },
    { characterId: 'actor_8', x: 93, y: 94, scale: 1.6, flipped: true },
  ];

  const dramaStory: PerformanceStoryInput = {
    id: 'drama_8_actors',
    title: 'Grand Ensemble',
    canvas: {
      writingType: 'drama',
      nodes: [],
      drama: {
        activeScene: 0,
        scenes: [
          {
            id: 's1',
            name: 'Town Square',
            backgroundPrompt: 'Sunny square',
            backgroundImageUrl: '/square.webp',
            sceneDescription: 'Eight friends gather in the sunny square.',
            notes: '',
            actors: dramaActors,
            lines: [
              { id: 'l1', kind: 'dialogue', characterId: 'actor_8', text: 'Everyone, look at the sky!' },
              { id: 'l2', kind: 'thought', characterId: 'actor_2', text: 'This is going to be amazing.' },
            ],
          },
        ],
      },
    },
    characterSnapshots: snapshots,
  };

  const panels = buildCanonicalPanels(dramaStory);
  assert.equal(panels.length, 3);
  for (const panel of panels) {
    assert.equal(panel.mode, 'drama');
    assert.equal(panel.cast.length, 8, 'must retain all 8 Drama actors');
    dramaActors.forEach((expected, i) => {
      const actual = panel.cast[i];
      assert.equal(actual.id, expected.characterId);
      assert.equal(actual.x, expected.x);
      assert.equal(actual.y, expected.y);
      assert.equal(actual.scale, expected.scale);
      assert.equal(actual.flipped, expected.flipped);
      assert.equal(actual.isDramaLayout, true);
    });
  }

  // Speaking actor_8 must NOT be moved to index 0!
  assert.equal(panels[1].speakerId, 'actor_8');
  assert.equal(panels[1].cast[0].id, 'actor_1');
  assert.equal(panels[1].cast[7].id, 'actor_8');
  assert.equal(panels[1].cast[7].x, 93);
  assert.equal(panels[1].cast[7].flipped, true);

  const hash = computeStoryPerformanceHash(dramaStory);
  const timeline = buildPerformanceTimeline({
    story: dramaStory,
    panels,
    source: 'fallback',
    inputHash: hash,
    author: 'Student',
  });
  assert.equal(timeline.scenes.length, 1);
  assert.equal(timeline.scenes[0].actors.length, 8);
  dramaActors.forEach((expected, i) => {
    const actor = timeline.scenes[0].actors[i];
    assert.equal(actor.id, expected.characterId);
    assert.equal(actor.x, expected.x);
    assert.equal(actor.y, expected.y);
    assert.equal(actor.scale, expected.scale);
    assert.equal(actor.flipped, expected.flipped);
    assert.equal(actor.isDramaLayout, true);
  });
  assert.equal(timeline.cues[1].speakerId, 'actor_8');
  assert.equal(timeline.cues[2].kind, 'thought');
  assert.equal(timeline.cues[2].speakerId, 'actor_2');
});

test('Story mode uses stable character slots and NEVER teleports the speaking character to slot 0 (x=31%)', () => {
  const story: PerformanceStoryInput = {
    id: 'story_slots',
    title: 'Two Friends Talk',
    sections: [
      'Alice waved warmly. "Hello Bob!" Alice cheered. Bob laughed loudly. "Hi Alice, I found the map!" Bob replied.',
    ],
    canvas: {
      writingType: 'story',
      nodes: [],
    },
    characterSnapshots: [
      { id: 'alice', name: 'Alice', imageUrl: '/alice.png' },
      { id: 'bob', name: 'Bob', imageUrl: '/bob.png' },
    ],
  };

  const panels = buildCanonicalPanels(story);
  const aliceSpeech = panels.find((p) => p.speakerId === 'alice');
  const bobSpeech = panels.find((p) => p.speakerId === 'bob');

  assert.ok(aliceSpeech, 'expected a dialogue panel spoken by Alice');
  assert.ok(bobSpeech, 'expected a dialogue panel spoken by Bob');

  // Both panels must keep Alice in slot 0 (x=31) and Bob in slot 1 (x=69)
  assert.equal(aliceSpeech.cast[0].id, 'alice');
  assert.equal(aliceSpeech.cast[0].x, 31);
  assert.equal(aliceSpeech.cast[1].id, 'bob');
  assert.equal(aliceSpeech.cast[1].x, 69);

  // When Bob speaks, Bob MUST stay at slot 1 (x=69) — NEVER teleported to index 0 (x=31%)!
  assert.equal(bobSpeech.speakerId, 'bob');
  assert.equal(bobSpeech.cast[0].id, 'alice');
  assert.equal(bobSpeech.cast[0].x, 31);
  assert.equal(bobSpeech.cast[1].id, 'bob');
  assert.equal(bobSpeech.cast[1].x, 69);
  assert.equal(bobSpeech.cast[1].slotIndex, 1);

  const timeline = buildPerformanceTimeline({
    story,
    panels,
    source: 'fallback',
    inputHash: computeStoryPerformanceHash(story),
  });
  assert.equal(timeline.scenes[0].actors[0].id, 'alice');
  assert.equal(timeline.scenes[0].actors[0].x, 31);
  assert.equal(timeline.scenes[0].actors[1].id, 'bob');
  assert.equal(timeline.scenes[0].actors[1].x, 69);
  assert.ok(timeline.cues.some((c) => c.speakerId === 'bob' && c.actorId === 'bob'));
});

test('auto_smart subtitle mode deduplicates bubbles and subtitles and validation blocks "always"', () => {
  const story: PerformanceStoryInput = {
    id: 'story_bubbles',
    title: 'Quiet Forest',
    sections: ['The wind whispered softly. Alice smiled. "Look at the fireflies!"'],
    characterSnapshots: [{ id: 'alice', name: 'Alice', imageUrl: '/alice.png' }],
  };
  const panels = buildCanonicalPanels(story);
  const timeline = buildPerformanceTimeline({
    story,
    panels,
    source: 'fallback',
    inputHash: computeStoryPerformanceHash(story),
  });

  assert.equal(timeline.subtitleMode, 'auto_smart');

  const narrationCue = timeline.cues.find((c) => c.kind === 'narration');
  const dialogueCue = timeline.cues.find((c) => c.kind === 'dialogue');
  assert.ok(narrationCue);
  assert.ok(dialogueCue);

  // Narration has no bubble -> subtitle shown
  assert.deepEqual(resolveCueCaptionDisplay(narrationCue, timeline.subtitleMode), {
    showBubble: false,
    showSubtitle: true,
  });

  // Dialogue has bubble -> subtitle suppressed so caption is NOT duplicated!
  assert.deepEqual(resolveCueCaptionDisplay(dialogueCue, timeline.subtitleMode), {
    showBubble: true,
    showSubtitle: false,
  });

  // Even if a stored payload had subtitleMode: 'always', validator coerces to 'auto_smart'
  const coerced = validatePerformanceTimeline({ ...timeline, subtitleMode: 'always' });
  assert.ok(coerced);
  assert.equal(coerced.subtitleMode, 'auto_smart');
});

test('fallback directions and AI director limit checks behave deterministically', () => {
  const story: PerformanceStoryInput = {
    id: 'story_emotions',
    title: 'Stormy Surprise',
    sections: [
      'A dark storm made Mia afraid.',
      'Suddenly, wow! A golden rainbow appeared!',
      'Mia smiled happily.',
    ],
    characterSnapshots: [{ id: 'mia', name: 'Mia', imageUrl: '/mia.png' }],
  };
  const panels = buildCanonicalPanels(story);
  const dirs = buildFallbackDirections(panels);
  assert.equal(dirs.length, 3);
  assert.equal(dirs[0].emotion, 'fearful');
  assert.equal(dirs[1].emotion, 'surprised');
  assert.equal(dirs[2].emotion, 'happy');

  assert.equal(withinAiDirectorLimits(['short line']), true);
  assert.equal(withinAiDirectorLimits([]), false);
  assert.equal(withinAiDirectorLimits(Array.from({ length: 101 }, () => 'line')), false);
  assert.equal(withinAiDirectorLimits(['a'.repeat(901)]), false);
  assert.equal(withinAiDirectorLimits(Array.from({ length: 20 }, () => 'a'.repeat(850))), false);
});

test('stories without explicit setting images reuse matching public/adventure scenic backgrounds', () => {
  const story: PerformanceStoryInput = {
    id: 'story_scenic_fallback',
    title: 'Across Worlds',
    sections: [
      'Fox crossed the wooden bridge over the river.',
      'Then Rabbit blasted off in a rocket to a glowing planet in space.',
    ],
    characterSnapshots: [
      { id: 'fox', name: 'Fox', imageUrl: '/dramacharacter/Fox Vendor.webp' },
      { id: 'rabbit', name: 'Rabbit', imageUrl: '/dramacharacter/Rabbit Postman.webp' },
    ],
  };
  const panels = buildCanonicalPanels(story);
  assert.equal(panels[0].background, '/adventure/scene-wetlands.webp');
  assert.equal(panels[1].background, '/adventure/scene-space.webp');
});

test('buildAiDirectorPayload and parseAiDirectorReply handle rich cinematic direction, reactions, and unlocked scenic choice', () => {
  const story: PerformanceStoryInput = {
    id: 'story_cinematic_v2',
    title: 'Lantern Rescue',
    sections: [
      'Rabbit listened nearby while Fox pointed ahead. "Whoa! Look at that glowing lantern!"',
    ],
    characterSnapshots: [
      { id: 'fox', name: 'Fox', species: 'Fox', traits: 'brave', imageUrl: '/dramacharacter/Fox Vendor.webp' },
      { id: 'rabbit', name: 'Rabbit', species: 'Rabbit', traits: 'kind', imageUrl: '/dramacharacter/Rabbit Postman.webp' },
    ],
  };
  const panels = buildCanonicalPanels(story);
  const payload = buildAiDirectorPayload(story, panels);

  assert.equal(payload.title, 'Lantern Rescue');
  assert.equal(payload.scenicCatalog.length, SCENIC_BACKGROUND_CATALOG.length);
  assert.equal(payload.characters.length, 2);
  assert.equal(payload.scenes[0].backgroundLocked, false);
  assert.equal(payload.scenes[0].cast.length, 2);
  assert.equal(payload.cues.length, panels.length);

  const aiReply = JSON.stringify({
    audioMood: 'mysterious',
    scenes: [
      {
        sceneId: 'scene-0',
        transition: 'iris',
        lighting: 'magical_glow',
        audioMood: 'mysterious',
        background: '/adventure/scene-wetlands.webp',
      },
    ],
    cues: panels.map((p, idx) => ({
      emotion: idx === 1 ? 'surprised' : 'neutral',
      motion: idx === 1 ? 'step_closer' : 'none',
      zoom: idx === 1 ? 1.24 : 1.04,
      cameraShot: idx === 1 ? 'closeup' : 'wide',
      cameraFocusActorId: idx === 1 ? 'fox' : null,
      cameraShake: idx === 1 ? 'impact' : 'none',
      lighting: idx === 1 ? 'tense_spotlight' : 'magical_glow',
      sfx: idx === 1 ? 'gasp' : 'sparkle',
      reactions:
        idx === 1
          ? [
              { actorId: 'rabbit', emotion: 'surprised', motion: 'step_back' },
              { actorId: 'fox', emotion: 'happy', motion: 'none' }, // speaker must be stripped!
              { actorId: 'unknown_ghost', emotion: 'sad', motion: 'none' }, // unknown must be stripped!
            ]
          : [],
    })),
  });

  const plan = parseAiDirectorReply(aiReply, panels);
  assert.ok(plan);
  assert.equal(plan.audioMood, 'mysterious');
  assert.equal(plan.scenes[0].transition, 'iris');
  assert.equal(plan.scenes[0].background, '/adventure/scene-wetlands.webp');
  assert.equal(plan.cues[1].cameraShot, 'closeup');
  assert.equal(plan.cues[1].cameraShake, 'impact');
  assert.equal(plan.cues[1].sfx, 'gasp');
  assert.equal(plan.cues[1].reactions?.length, 1, 'must strip speaker and unknown actor IDs from reactions');
  assert.equal(plan.cues[1].reactions?.[0].actorId, 'rabbit');

  const timeline = buildPerformanceTimeline({
    story,
    panels,
    directorPlan: plan,
    source: 'ai',
    inputHash: computeStoryPerformanceHash(story),
  });
  assert.equal(timeline.scenes[0].bg, '/adventure/scene-wetlands.webp');
  assert.equal(timeline.scenes[0].transition, 'iris');
  assert.equal(timeline.cues[1].cameraShot, 'closeup');
  assert.equal(timeline.cues[1].reactions.length, 1);
  assert.equal(timeline.cues[1].reactions[0].acting.emotion, 'surprised_jolt');

  // Verify smooth camera transform stays bounded inside zoom slack and impact shake decays smoothly
  const cue1 = timeline.cues[1];
  const camStart = computeCameraTransform(timeline, timeline.scenes[0], cue1, 1, cue1.start + 0.08, 1280, 720);
  const camSettled = computeCameraTransform(timeline, timeline.scenes[0], cue1, 1, cue1.start + 0.8, 1280, 720);
  assert.ok(camSettled.zoom > 1.15, 'closeup zoom should ease in');
  assert.ok(Math.abs(camStart.shakeX) > Math.abs(camSettled.shakeX), 'impact shake must damp to zero');
  assert.equal(camSettled.shakeX, 0);
  assert.ok(Math.abs(camSettled.panX) <= ((camSettled.zoom - 1) * 1280) / 2);
});

test('validatePerformanceTimeline remains backward-compatible with persisted v1 timelines', () => {
  const legacyV1 = {
    version: 1,
    source: 'ai',
    inputHash: 'abc123',
    title: 'Legacy Tale',
    author: 'Tony',
    titleKicker: 'ANIMATED STORY THEATER',
    mode: 'story',
    styleId: 'watercolor_storybook',
    subtitleMode: 'always',
    titleBg: '/storybook-forest.webp',
    titleAct: { start: 0, end: 3.2 },
    creditsAct: { start: 8.2, end: 12.4 },
    totalDuration: 12.4,
    creditsCast: [],
    scenes: [
      {
        id: 'scene-0',
        sceneNumber: 1,
        partIndex: 0,
        name: 'The Beginning',
        mode: 'story',
        start: 3.2,
        end: 8.2,
        bg: '/storybook-forest.webp',
        shotType: 'establishing_wide',
        lighting: 'twilight_blue',
        transition: 'crossfade',
        fx: ['fireflies'],
        kenBurns: { z0: 1.01, z1: 1.06, x0: 0, x1: -10, y0: 0, y1: 0 },
        actors: [{ id: 'a1', name: 'Fox', cutout: '/fox.png', x: 50, y: 87, scale: 1, h: 408, flipped: false, slotIndex: 0, isDramaLayout: false, emotion: 'idle_calm', emote: 'none', motion: 'none' }],
        props: [],
      },
    ],
    cues: [
      {
        id: 'cue-0',
        sceneId: 'scene-0',
        start: 3.2,
        end: 8.2,
        durationMs: 5000,
        kind: 'narration',
        speakerId: null,
        actorId: null,
        speakerName: null,
        voice: 0,
        caption: 'Night fell softly.',
        bubble: null,
        subtitle: 'Night fell softly.',
        emotion: 'neutral',
        motion: 'none',
        zoom: 1.05,
        acting: { emotion: 'idle_calm', emote: 'none', motion: 'none' },
      },
    ],
  };

  const validated = validatePerformanceTimeline(legacyV1);
  assert.ok(validated);
  assert.equal(validated.subtitleMode, 'auto_smart');
  assert.equal(validated.scenes[0].lighting, 'night_blue');
  assert.equal(validated.scenes[0].transition, 'fade');
  assert.equal(validated.scenes[0].audioMood, 'gentle');
  assert.equal(validated.cues[0].cameraShot, 'wide');
  assert.equal(validated.cues[0].cameraShake, 'none');
  assert.equal(validated.cues[0].sfx, 'none');
  assert.deepEqual(validated.cues[0].reactions, []);
});

test('safe image proxy helper enforces HTTPS allowlist, public DNS, MIME sniffing, redirect rejection, and size limits', async () => {
  // Protocol & allowlist checks
  assert.equal(validateProxyImageUrl('http://v3.fal.media/a.png'), null);
  assert.equal(validateProxyImageUrl('https://evil.example.com/a.png'), null);
  assert.equal(validateProxyImageUrl('https://127.0.0.1/a.png'), null);
  assert.equal(validateProxyImageUrl('https://user:pass@v3.fal.media/a.png'), null);
  assert.ok(validateProxyImageUrl('https://v3.fal.media/files/hero.png'));
  assert.ok(validateProxyImageUrl('https://cdn.volccdn.com/bg.webp'));

  // Magic-byte sniffing
  const validPng = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 73, 72, 68, 82]);
  assert.equal(sniffRasterImageMime(validPng), 'image/png');
  assert.equal(sniffRasterImageMime(new TextEncoder().encode('<svg onload="alert(1)"></svg>')), null);

  // Rejects private DNS resolution
  await assert.rejects(
    () =>
      fetchSafeProxyImage('https://v3.fal.media/files/hero.png', {
        resolveHost: async () => [{ address: '169.254.169.254' }],
      }),
    (err: unknown) => err instanceof ProxyAssetError && err.status === 403,
  );

  // Rejects SVG/HTML response
  await assert.rejects(
    () =>
      fetchSafeProxyImage('https://v3.fal.media/files/hero.svg', {
        resolveHost: async () => [{ address: '93.184.216.34' }],
        fetchImpl: async () =>
          new Response('<svg></svg>', {
            status: 200,
            headers: { 'Content-Type': 'image/svg+xml' },
          }),
      }),
    (err: unknown) => err instanceof ProxyAssetError && err.status === 415,
  );

  // Rejects oversized image
  await assert.rejects(
    () =>
      fetchSafeProxyImage('https://v3.fal.media/files/big.png', {
        maxBytes: 10,
        resolveHost: async () => [{ address: '93.184.216.34' }],
        fetchImpl: async () =>
          new Response(validPng, {
            status: 200,
            headers: { 'Content-Type': 'image/png' },
          }),
      }),
    (err: unknown) => err instanceof ProxyAssetError && err.status === 413,
  );

  // Accepts valid PNG and passes redirect: 'error'
  let seenRedirect: RequestRedirect | undefined;
  const ok = await fetchSafeProxyImage('https://v3.fal.media/files/ok.png', {
    resolveHost: async () => [{ address: '93.184.216.34' }],
    fetchImpl: async (_input, init) => {
      seenRedirect = init?.redirect;
      return new Response(validPng, {
        status: 200,
        headers: { 'Content-Type': 'image/png' },
      });
    },
  });
  assert.equal(seenRedirect, 'error');
  assert.equal(ok.contentType, 'image/png');
  assert.equal(ok.bytes.byteLength, validPng.byteLength);
});
