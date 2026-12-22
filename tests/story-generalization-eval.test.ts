import assert from 'node:assert/strict';
import test from 'node:test';
import sharp from 'sharp';
import {
  buildAiDirectorPayload, buildCanonicalPanels, buildPerformanceTimeline,
  parseAiDirectorReply, rankSceneCandidatesForScene, SCENE_CATALOG_V3,
  validatePerformanceTimeline, type PerformanceStoryInput,
} from '../lib/story-performance';
import { computeCameraTransform, computeWeatherStateAtTime, drawFrame } from '../lib/story-canvas-renderer';

const fairytale: PerformanceStoryInput = {
  title: '森林王國',
  characterSnapshots: [
    { id: 'fox', name: 'Fox', imageUrl: '/fox.png' },
    { id: 'bear', name: 'Bear', imageUrl: '/bear.png' },
  ],
  canvas: {
    writingType: 'drama', nodes: [],
    drama: { activeScene: 0, scenes: [{
      id: 'hall', name: 'Magic castle', actors: [],
      lines: [
        { id: 'first', kind: 'dialogue', characterId: 'fox', text: 'Welcome to the palace!' },
        { id: 'second', kind: 'dialogue', characterId: 'bear', text: 'Where is the king?' },
      ],
    }] },
  },
};

const examples: [string, PerformanceStoryInput, string, string][] = [
  ['diary', { title: '星期一日記', sections: ['我在廚房做早餐。窗外下雨了。'] }, 'monologue', 'family-kitchen'],
  ['travelogue', { title: '遊記', sections: ['山頂的雲海像白色絲帶。夕陽照亮山峰。'] }, 'scenic', 'mountain-summit'],
  ['fairytale', fairytale, 'dialogue', 'magic-castle'],
  ['sci-fi', { sections: ['Our rocket flew into space to rescue an astronaut.'] }, 'adventure', 'space'],
  ['letter', { sections: ['親愛的媽媽，我在書桌前寫信。窗外下雨了。'] }, 'monologue', 'warm-storybook-desk'],
  ['bilingual', { sections: ['在火車站，we boarded the train for an adventure.'] }, 'adventure', 'train-station'],
];

for (const [genre, story, style, location] of examples) {
  test(`golden scene and camera — ${genre}`, () => {
    const panels = buildCanonicalPanels(story);
    const candidates = buildAiDirectorPayload(story, panels).scenes[0].locationCandidates;
    assert.equal(new Set(candidates.map(item => item.id)).size, 4);
    assert.equal(candidates[0].id, location);
    const timeline = buildPerformanceTimeline({ story, panels, source: 'fallback', inputHash: genre });
    assert.equal(timeline.narrativeStyle, style);
    assert.equal(validatePerformanceTimeline(timeline)?.narrativeStyle, style);
    const scene = timeline.scenes[0];
    assert.equal(scene.locationId, location);
    if (style === 'scenic') assert.ok(timeline.cues.every(cue => !cue.speakerId));
    if (style === 'dialogue') assert.equal(new Set(timeline.cues.map(cue => cue.speakerId)).size, 2);
    if (scene.realm === 'indoor') {
      const weather = computeWeatherStateAtTime({
        ...scene, weather: 'rain', hasWindowMask: !!scene.windowMask, time: 1,
      });
      assert.equal(weather.rippleCount, 0);
      assert.ok(!weather.precipitationEnabled || weather.clippedToWindow);
    }
    let previousZoom = 0;
    for (let frame = 0; frame < 120; frame++) {
      const time = scene.start + (scene.end - scene.start) * frame / 120;
      const index = timeline.cues.findIndex(cue => time >= cue.start && time < cue.end);
      const camera = computeCameraTransform(timeline, scene, timeline.cues[index] ?? null, index, time, 1920, 1080);
      assert.ok(camera.zoom >= 1 && camera.zoom <= 1.42);
      assert.ok(Math.abs(camera.panX + camera.shakeX) <= 960 * (camera.zoom - 1));
      assert.ok(Math.abs(camera.panY + camera.shakeY) <= 540 * (camera.zoom - 1));
      if (style === 'monologue' || style === 'scenic') {
        assert.equal(Math.hypot(camera.shakeX, camera.shakeY), 0);
        if (frame) assert.ok(Math.abs(camera.zoom - previousZoom) < 0.001);
      }
      previousZoom = camera.zoom;
    }
    for (const version of [1, 2]) {
      assert.equal(validatePerformanceTimeline({ ...timeline, version, narrativeStyle: undefined })?.narrativeStyle, 'dialogue');
    }
  });
}

test('rare places override incompatible continuity and preserve compatible alternatives', () => {
  for (const [sceneText, category] of [["grandma's old courtyard", 'civic'], ['dinosaur valley', 'nature'], ['恐龍山谷', 'nature']]) {
    const ranked = rankSceneCandidatesForScene({ sceneText, previousLocationId: 'science-lab' });
    assert.equal(ranked[0].entry.category, category);
    assert.ok(ranked.every(candidate => candidate.entry.realm === 'outdoor'));
  }
});

test('invalid director style falls back to the title and captions', () => {
  const story = examples[1][1];
  const panels = buildCanonicalPanels(story);
  const directorPlan = parseAiDirectorReply(JSON.stringify({ narrativeStyle: 'unknown', cues: panels.map(() => ({})) }), panels, story.title ?? '');
  assert.ok(directorPlan);
  assert.equal(buildPerformanceTimeline({ story, panels, directorPlan, source: 'ai', inputHash: 'sample' }).narrativeStyle, 'scenic');
});

test('Chinese quotation marks preserve speakers and quiet styles simplify the cast', () => {
  const story = {
    sections: ['小兔和小熊來到山頂。小兔說：「Hello!」小熊答：「早安！」'],
    characterSnapshots: [
      { id: 'rabbit', name: '小兔', imageUrl: '/rabbit.png' },
      { id: 'bear', name: '小熊', imageUrl: '/bear.png' },
    ],
  };
  const panels = buildCanonicalPanels(story);
  const timeline = buildPerformanceTimeline({ story, panels, source: 'fallback', inputHash: 'bilingual' });
  assert.deepEqual(timeline.cues.flatMap(cue => cue.speakerId ?? []), ['rabbit', 'bear']);
  const labels: string[] = [];
  const gradient = { addColorStop() {} };
  const context = new Proxy({
    measureText: (text: string) => ({ width: text.length * 20 }),
    fillText: (text: string) => labels.push(text),
    createLinearGradient: () => gradient,
    createRadialGradient: () => gradient,
  }, { get: (target, key) => Reflect.get(target, key) ?? (() => {}) }) as unknown as CanvasRenderingContext2D;
  const cue = timeline.cues[0];
  for (const narrativeStyle of ['dialogue', 'adventure', 'scenic', 'monologue'] as const) {
    labels.length = 0;
    drawFrame(context, { ...timeline, narrativeStyle }, (cue.start + cue.end) / 2, new Map(), { width: 1920, height: 1080 });
    const names = labels.filter(label => label === '小兔' || label === '小熊');
    assert.equal(names.length, narrativeStyle === 'scenic' ? 0 : narrativeStyle === 'monologue' ? 1 : 2);
    assert.ok(labels.includes(cue.subtitle));
  }
});

test('all illustrated keys are full HD WebP with unique locations', async () => {
  assert.equal(new Set(SCENE_CATALOG_V3.map(entry => entry.id)).size, 26);
  const illustrated = SCENE_CATALOG_V3.filter(entry => entry.keys.day.startsWith('/scenes/v3/'));
  assert.equal(illustrated.length, 18);
  for (const entry of illustrated) {
    assert.equal(Object.keys(entry.keys).length, entry.realm === 'outdoor' ? 3 : 1);
    for (const url of Object.values(entry.keys)) {
      const metadata = await sharp(`public${url}`).metadata();
      assert.deepEqual([metadata.width, metadata.height, metadata.format], [1920, 1080, 'webp']);
    }
  }
});
