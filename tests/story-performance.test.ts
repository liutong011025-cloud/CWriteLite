import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import {
  PERFORMANCE_SCHEMA_VERSION,
  SCENE_CATALOG_V3,
  SCENE_CATALOG_VERSION,
  SCENIC_BACKGROUND_CATALOG,
  buildAiDirectorPayload,
  buildCanonicalPanels,
  buildFallbackDirections,
  buildPerformanceTimeline,
  computeStoryPerformanceHash,
  getSceneCatalogEntryById,
  parseAiDirectorReply,
  rankSceneCandidatesForScene,
  resolveCueCaptionDisplay,
  resolveSceneKeyUrl,
  sanitizeAccentsForRealm,
  sanitizeWeatherForRealm,
  sha256Hex,
  validatePerformanceTimeline,
  withinAiDirectorLimits,
  type PerformanceStoryInput,
} from '../lib/story-performance';
import {
  CANVAS_720P,
  CANVAS_1080P,
  CANVAS_HEIGHT,
  CANVAS_WIDTH,
  computeCameraTransform,
  computeRendererScale,
  computeStormLightningIntensity,
  computeWeatherStateAtTime,
  deterministicHash,
  getRendererMetrics,
} from '../lib/story-canvas-renderer';
import { resolveExportProfile } from '../lib/story-video-export';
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

test('Phase 1 v3 catalog registers all 6 1080p WebP locations + all 8 legacy scenes with valid assets on disk', () => {
  const phase1Outdoor = ['school-playground', 'enchanted-forest', 'sunny-beach', 'magic-castle'];
  const phase1Indoor = ['cozy-classroom', 'storybook-bedroom'];
  const legacyIds = ['rainforest', 'wetlands', 'ocean', 'space', 'polar', 'winter', 'museum', 'farm'];

  assert.equal(PERFORMANCE_SCHEMA_VERSION, 3);
  assert.equal(SCENE_CATALOG_VERSION, 'v3-phase1');
  assert.equal(SCENE_CATALOG_V3.length, phase1Outdoor.length + phase1Indoor.length + legacyIds.length);

  for (const id of phase1Outdoor) {
    const entry = getSceneCatalogEntryById(id);
    assert.ok(entry, `missing outdoor location ${id}`);
    assert.equal(entry.realm, 'outdoor');
    assert.ok(entry.keys.day && entry.keys.sunset && entry.keys.night, `${id} must have day/sunset/night keys`);
    for (const keyUrl of [entry.keys.day, entry.keys.sunset, entry.keys.night]) {
      const diskPath = join(process.cwd(), 'public', keyUrl.replace(/^\//, ''));
      assert.ok(existsSync(diskPath), `missing 1080p WebP asset ${diskPath}`);
      const kb = statSync(diskPath).size / 1024;
      assert.ok(kb > 20 && kb < 220, `expected compressed 1080p WebP for ${keyUrl}, got ${kb.toFixed(1)} KB`);
    }
    assert.equal(resolveSceneKeyUrl(entry, 'day'), entry.keys.day);
    assert.equal(resolveSceneKeyUrl(entry, 'sunset'), entry.keys.sunset);
    assert.equal(resolveSceneKeyUrl(entry, 'night'), entry.keys.night);
  }

  for (const id of phase1Indoor) {
    const entry = getSceneCatalogEntryById(id);
    assert.ok(entry, `missing indoor location ${id}`);
    assert.equal(entry.realm, 'indoor');
    assert.ok(entry.windowMask?.windowRect, `${id} must define normalized windowRect`);
    const { x, y, w, h } = entry.windowMask.windowRect;
    assert.ok(x > 0 && y > 0 && w > 0.2 && h > 0.2 && x + w <= 1 && y + h <= 1);
    const diskPath = join(process.cwd(), 'public', entry.keys.day.replace(/^\//, ''));
    assert.ok(existsSync(diskPath), `missing indoor 1080p WebP asset ${diskPath}`);
    // Indoor single-base resolves day key while renderer transforms outdoor window sky
    assert.equal(resolveSceneKeyUrl(entry, 'night'), entry.keys.day);
  }

  for (const id of legacyIds) {
    const entry = getSceneCatalogEntryById(id);
    assert.ok(entry, `legacy scene ${id} must remain registered in v3 catalog`);
    const diskPath = join(process.cwd(), 'public', entry.keys.day.replace(/^\//, ''));
    assert.ok(existsSync(diskPath), `legacy asset ${diskPath} must exist`);
  }
});

test('realm and weather constraints prevent indoor/underwater/space rain and clip windowed indoor weather', () => {
  // Underwater and space MUST disable all precipitation and outdoor seasonal accents
  for (const realm of ['underwater', 'space'] as const) {
    assert.equal(sanitizeWeatherForRealm('rain', realm, false), 'clear');
    assert.equal(sanitizeWeatherForRealm('storm', realm, false), 'clear');
    assert.equal(sanitizeWeatherForRealm('snow', realm, false), 'clear');
    assert.deepEqual(sanitizeAccentsForRealm(['autumn_leaves', 'cherry_blossoms', 'fireflies'], realm, false), []);

    const plan = computeWeatherStateAtTime({
      weather: 'storm',
      realm,
      hasWindowMask: false,
      timeOfDay: 'night',
      accents: ['autumn_leaves', 'fireflies'],
      seed: 42,
      time: 2.5,
    });
    assert.equal(plan.effectiveWeather, 'clear');
    assert.equal(plan.precipitationEnabled, false);
    assert.equal(plan.rainStreakCount, 0);
    assert.equal(plan.rippleCount, 0);
    assert.equal(plan.lightningIntensity, 0);
  }

  // Indoor WITHOUT windowMask (e.g. museum): never rains inside!
  assert.equal(sanitizeWeatherForRealm('rain', 'indoor', false), 'clear');
  assert.equal(sanitizeWeatherForRealm('snow', 'indoor', false), 'clear');
  assert.deepEqual(sanitizeAccentsForRealm(['autumn_leaves', 'cherry_blossoms'], 'indoor', false), []);
  const closedRoomPlan = computeWeatherStateAtTime({
    weather: 'rain',
    realm: 'indoor',
    hasWindowMask: false,
    timeOfDay: 'day',
    accents: ['autumn_leaves'],
    seed: 99,
    time: 1.2,
  });
  assert.equal(closedRoomPlan.effectiveWeather, 'clear');
  assert.equal(closedRoomPlan.precipitationEnabled, false);
  assert.equal(closedRoomPlan.rainStreakCount, 0);

  // Indoor WITH windowMask (classroom/bedroom): strictly clipped to window, ZERO interior ground ripples
  const windowedPlan = computeWeatherStateAtTime({
    weather: 'rain',
    realm: 'indoor',
    hasWindowMask: true,
    timeOfDay: 'night',
    accents: ['cherry_blossoms'],
    seed: 99,
    time: 1.2,
  });
  assert.equal(windowedPlan.effectiveWeather, 'rain');
  assert.equal(windowedPlan.clippedToWindow, true);
  assert.ok(windowedPlan.rainStreakCount > 0, 'rain should render outside through the window');
  assert.equal(windowedPlan.rippleCount, 0, 'no ground splash ripples inside an indoor room');

  // Outdoor storm produces deterministic streaks, ground ripples, and bounded damped lightning
  const stormPlanA = computeWeatherStateAtTime({
    weather: 'storm',
    realm: 'outdoor',
    hasWindowMask: false,
    timeOfDay: 'night',
    accents: ['fireflies'],
    seed: 12345,
    time: 3.14,
  });
  const stormPlanB = computeWeatherStateAtTime({
    weather: 'storm',
    realm: 'outdoor',
    hasWindowMask: false,
    timeOfDay: 'night',
    accents: ['fireflies'],
    seed: 12345,
    time: 3.14,
  });
  assert.deepEqual(stormPlanA, stormPlanB, 'weather state must be deterministic for seed + time');
  assert.ok(stormPlanA.rainStreakCount > 100);
  assert.ok(stormPlanA.rippleCount > 15);
  assert.equal(deterministicHash(12345, 7, 31), deterministicHash(12345, 7, 31));

  // Verify storm lightning triggers smoothly and stays damped <= 0.55 across a full cycle
  let peakFlash = 0;
  for (let ms = 0; ms <= 5000; ms += 25) {
    const val = computeStormLightningIntensity(12345, ms / 1000);
    assert.ok(val >= 0 && val <= 0.55);
    if (val > peakFlash) peakFlash = val;
  }
  assert.ok(peakFlash > 0.2, 'storm lightning should trigger a damped flash during a cycle');
});

test('2-stage bilingual EN/ZH matching ranks Top-4 candidates, preserves continuity, and respects backgroundLocked', () => {
  // Bilingual EN & ZH location ranking
  const zhPlayground = rankSceneCandidatesForScene({ sceneText: '小美在陽光下的校園操場盪鞦韆。', topK: 4 });
  assert.equal(zhPlayground.length, 4);
  assert.equal(zhPlayground[0].entry.id, 'school-playground');

  const zhClassroom = rankSceneCandidatesForScene({ sceneText: '窗外下著大雨，大家安靜地在溫馨教室裡上課看黑板。', topK: 4 });
  assert.equal(zhClassroom[0].entry.id, 'cozy-classroom');

  const zhBedroom = rankSceneCandidatesForScene({ sceneText: '夜深了，小明躺在溫暖的臥室床上看著窗外星空。', topK: 4 });
  assert.equal(zhBedroom[0].entry.id, 'storybook-bedroom');

  const enCastle = rankSceneCandidatesForScene({ sceneText: 'The brave knight stood before the magic castle tower at sunset.', topK: 4 });
  assert.equal(enCastle[0].entry.id, 'magic-castle');

  const enBeach = rankSceneCandidatesForScene({ sceneText: 'We built a sandcastle on the sunny beach near the red lighthouse.', topK: 4 });
  assert.equal(enBeach[0].entry.id, 'sunny-beach');

  // Continuity: unspecified scene carries previousLocationId
  const story: PerformanceStoryInput = {
    id: 'story_bilingual_v3',
    title: '雨後的魔法冒險',
    sections: [
      '放學後，小狐狸來到校園操場看夕陽，天空飄著秋天的楓葉。',
      '小狐狸輕聲說：「我們明天還要一起玩！」',
      '回到溫馨教室裡，窗外突然下起大雨，但室內非常溫暖。',
    ],
    characterSnapshots: [{ id: 'fox', name: '小狐狸', imageUrl: '/dramacharacter/Fox Vendor.webp' }],
  };
  const panels = buildCanonicalPanels(story);
  const payload = buildAiDirectorPayload(story, panels);
  assert.equal(payload.catalogVersion, SCENE_CATALOG_VERSION);
  assert.equal(payload.scenes.length, 3);
  for (const sc of payload.scenes) {
    assert.equal(sc.locationCandidates.length, 4, 'Stage 1 must pass Top-4 candidates per scene');
  }
  assert.equal(payload.scenes[0].locationCandidates[0].id, 'school-playground');
  assert.equal(payload.scenes[1].locationCandidates[0].id, 'school-playground', 'continuity keeps scene 1 in school-playground');
  assert.equal(payload.scenes[2].locationCandidates[0].id, 'cozy-classroom');

  // Stage-2 reply: Scene 1 omits locationId (null) -> server carries over school-playground!
  const aiReply = JSON.stringify({
    audioMood: 'gentle',
    scenes: [
      {
        sceneId: 'scene-0',
        locationId: 'school-playground',
        timeOfDay: 'sunset',
        weather: 'clear',
        lighting: 'warm_sunlight',
        transition: 'fade',
        audioMood: 'playful',
        accents: ['autumn_leaves'],
      },
      {
        sceneId: 'scene-1',
        locationId: null,
        timeOfDay: 'sunset',
        weather: 'clear',
        lighting: 'warm_sunlight',
        transition: 'cut',
        audioMood: 'gentle',
        accents: ['autumn_leaves'],
      },
      {
        sceneId: 'scene-2',
        locationId: 'cozy-classroom',
        timeOfDay: 'night',
        weather: 'rain',
        lighting: 'neutral',
        transition: 'iris',
        audioMood: 'gentle',
        accents: [],
      },
    ],
    cues: panels.map(() => ({
      emotion: 'happy',
      motion: 'none',
      zoom: 1.06,
      cameraShot: 'wide',
      cameraFocusActorId: null,
      cameraShake: 'none',
      lighting: 'warm_sunlight',
      sfx: 'none',
      reactions: [],
    })),
  });

  const plan = parseAiDirectorReply(aiReply, panels);
  assert.ok(plan);
  const timeline = buildPerformanceTimeline({
    story,
    panels,
    directorPlan: plan,
    source: 'ai',
    inputHash: computeStoryPerformanceHash(story),
  });
  assert.equal(timeline.version, 3);
  assert.equal(timeline.catalogVersion, SCENE_CATALOG_VERSION);
  assert.equal(timeline.scenes[0].locationId, 'school-playground');
  assert.equal(timeline.scenes[0].bg, '/scenes/v3/school-playground/sunset.webp');
  assert.deepEqual(timeline.scenes[0].accents, ['autumn_leaves']);
  // Carried over from scene 0!
  assert.equal(timeline.scenes[1].locationId, 'school-playground');
  assert.equal(timeline.scenes[1].bg, '/scenes/v3/school-playground/sunset.webp');
  // Indoor classroom with windowMask preserves rain for window-only rendering!
  assert.equal(timeline.scenes[2].locationId, 'cozy-classroom');
  assert.equal(timeline.scenes[2].realm, 'indoor');
  assert.equal(timeline.scenes[2].bg, '/scenes/v3/cozy-classroom/day.webp');
  assert.equal(timeline.scenes[2].weather, 'rain');
  assert.ok(timeline.scenes[2].windowMask?.windowRect);

  // backgroundLocked MUST never be overridden by LLM locationId
  const lockedStory: PerformanceStoryInput = {
    id: 'story_locked_bg',
    title: 'My Custom Drawing',
    sections: ['Alice walked across the school playground at night.'],
    canvas: {
      writingType: 'story',
      nodes: [{ id: 's1', type: 'setting', label: 'playground', imageUrl: '/custom-student-bg.webp', x: 0, y: 0 }],
    },
    characterSnapshots: [{ id: 'alice', name: 'Alice', imageUrl: '/alice.png' }],
  };
  const lockedPanels = buildCanonicalPanels(lockedStory);
  assert.equal(lockedPanels[0].backgroundLocked, true);
  const lockedPlan = parseAiDirectorReply(
    JSON.stringify({
      audioMood: 'playful',
      scenes: [{ sceneId: 'scene-0', locationId: 'magic-castle', timeOfDay: 'night', weather: 'snow', lighting: 'night_blue', transition: 'fade', audioMood: 'playful', accents: [] }],
      cues: [{ emotion: 'happy', motion: 'none', zoom: 1.05 }],
    }),
    lockedPanels,
  );
  assert.ok(lockedPlan);
  const lockedTimeline = buildPerformanceTimeline({
    story: lockedStory,
    panels: lockedPanels,
    directorPlan: lockedPlan,
    source: 'ai',
    inputHash: computeStoryPerformanceHash(lockedStory),
  });
  assert.equal(lockedTimeline.scenes[0].bg, '/custom-student-bg.webp', 'locked background must not be replaced');
});

test('validatePerformanceTimeline remains backward-compatible with persisted v1 and v2 timelines', () => {
  const legacyV2 = {
    version: 2,
    source: 'ai',
    inputHash: 'v2hash999',
    title: 'V2 Ocean Tale',
    author: 'May',
    titleKicker: 'ANIMATED STORY THEATER',
    mode: 'story',
    styleId: 'watercolor_storybook',
    audioMood: 'mysterious',
    subtitleMode: 'auto_smart',
    titleBg: '/adventure/scene-ocean.webp',
    titleAct: { start: 0, end: 3.2 },
    creditsAct: { start: 8.2, end: 12.4 },
    totalDuration: 12.4,
    creditsCast: [],
    scenes: [
      {
        id: 'scene-0',
        sceneNumber: 1,
        partIndex: 0,
        name: 'Deep Reef',
        mode: 'story',
        start: 3.2,
        end: 8.2,
        bg: '/adventure/scene-ocean.webp',
        shotType: 'establishing_wide',
        lighting: 'magical_glow',
        transition: 'iris',
        audioMood: 'mysterious',
        fx: ['fireflies'],
        kenBurns: { z0: 1.01, z1: 1.06, x0: 0, x1: -10, y0: 0, y1: 0 },
        actors: [],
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
        caption: 'Whales swam past the coral reef.',
        bubble: null,
        subtitle: 'Whales swam past the coral reef.',
        emotion: 'neutral',
        motion: 'none',
        zoom: 1.05,
        cameraShot: 'wide',
        cameraFocusActorId: null,
        cameraPanX: 0,
        cameraPanY: 0,
        cameraZoom: 1.05,
        cameraShake: 'none',
        lighting: 'magical_glow',
        sfx: 'sparkle',
        reactions: [],
        acting: { emotion: 'idle_calm', emote: 'none', motion: 'none' },
      },
    ],
  };

  const validated = validatePerformanceTimeline(legacyV2);
  assert.ok(validated);
  assert.equal(validated.version, 2);
  assert.equal(validated.catalogVersion, 'legacy-v2');
  assert.ok(Number.isInteger(validated.seed) && validated.seed > 0);
  assert.equal(validated.scenes[0].locationId, 'ocean');
  assert.equal(validated.scenes[0].realm, 'underwater');
  assert.equal(validated.scenes[0].weather, 'clear');
  assert.deepEqual(validated.scenes[0].accents, [], 'underwater v2 scene strips fireflies');
});

test('1080p renderer defaults and proportional 720p <-> 1080p scaling & export profiles are exact', () => {
  assert.equal(CANVAS_WIDTH, 1920);
  assert.equal(CANVAS_HEIGHT, 1080);
  assert.deepEqual(CANVAS_1080P, { width: 1920, height: 1080 });
  assert.deepEqual(CANVAS_720P, { width: 1280, height: 720 });

  assert.equal(computeRendererScale(1280, 720), 1);
  assert.equal(computeRendererScale(1920, 1080), 1.5);

  const m720 = getRendererMetrics(1280, 720);
  const m1080 = getRendererMetrics(1920, 1080);
  assert.equal(m1080.bubbleFontSize, Math.round(m720.bubbleFontSize * 1.5));
  assert.equal(m1080.subtitleFontSize, Math.round(m720.subtitleFontSize * 1.5));
  assert.equal(m1080.titleFontSize, Math.round(m720.titleFontSize * 1.5));
  assert.equal(m1080.sceneBadgeFontSize, Math.round(m720.sceneBadgeFontSize * 1.5));
  assert.ok(m1080.rainLineWidth > m720.rainLineWidth);
  assert.ok(m1080.snowBaseRadius > m720.snowBaseRadius);

  const p1080 = resolveExportProfile('1080p');
  const p720 = resolveExportProfile('720p');
  assert.equal(p1080.width, 1920);
  assert.equal(p1080.height, 1080);
  assert.ok(p1080.videoBitsPerSecond > p720.videoBitsPerSecond);
  assert.equal(p720.width, 1280);
  assert.equal(p720.height, 720);
});
