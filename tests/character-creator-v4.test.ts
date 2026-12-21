import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';
import {
  CHARACTER_TEMPLATES,
  TEMPLATE_CATEGORIES,
  findTemplateByImageUrl,
  hasDuplicateCharacterName,
  isAllowedCharacterImageUrl,
  pickRandomCharacterName,
  templatesForCategory,
} from '../lib/character-templates';
import {
  MAX_DRAMA_STAGE_ACTORS,
  applySavedCharacterToDraft,
  buildCharacterSavePayload,
  inferCharacterLook,
  isPolishResultFresh,
  resolveLookForSave,
  resolveStoryCharacterSnapshots,
  studioBackLabel,
  studioPrimaryCta,
} from '../lib/character-flows';
import { gateHash, approvedSections } from '../lib/section-gate';
import { sectionSignature } from '../lib/story-plan';
import type { Character, Story } from '../lib/types';

function makeCharacter(overrides: Partial<Character> = {}): Character {
  return {
    id: 'char_1',
    name: 'Leo',
    age: '10',
    species: 'Fox',
    appearance: 'bright red scarf and fluffy tail',
    traits: 'curious, kind',
    background: 'forest explorer',
    strength: 'solving riddles',
    challenge: 'afraid of thunder',
    imageUrl: '/character-templates/fox.png',
    spriteUrl: '',
    sketch: '',
    ...overrides,
  };
}

function makeStory(overrides: Partial<Story> = {}): Story {
  const char = makeCharacter();
  return {
    id: 'story_1',
    title: 'Forest Journey',
    status: 'draft',
    stage: 'write',
    level: 2,
    characterIds: [char.id],
    characterSnapshots: [char],
    canvas: {
      writingType: 'story',
      nodes: [
        {
          id: 'node_char_1',
          type: 'character',
          label: char.name,
          imageUrl: char.imageUrl,
          characterId: char.id,
          details: char.traits,
          x: 80,
          y: 70,
        },
      ],
      edges: [],
    },
    sections: [
      'Leo walked along the sunny forest path looking for the golden acorn today.',
      '',
      '',
      '',
      '',
    ],
    activeSection: 0,
    content: '',
    pin: null,
    chapterIndex: 0,
    updatedAt: '2026-12-21T00:00:00.000Z',
    ...overrides,
  };
}

function makeDrama(overrides: Partial<Story> = {}): Story {
  return {
    id: 'drama_1',
    title: 'Stage Adventure',
    status: 'draft',
    stage: 'drama-scenes',
    level: 2,
    characterIds: [],
    characterSnapshots: [],
    canvas: {
      writingType: 'drama',
      nodes: [],
      edges: [],
      drama: {
        mode: 'tableau',
        activeScene: 0,
        scenes: [
          {
            id: 'scene-1',
            name: 'Scene 1',
            backgroundPrompt: 'Sunny forest clearing',
            backgroundImageUrl: '/storybook-forest.webp',
            sceneDescription: 'Two friends meet in the forest.',
            notes: '',
            actors: [],
            lines: [],
          },
        ],
      },
    },
    sections: [],
    activeSection: 0,
    content: '',
    pin: null,
    chapterIndex: 0,
    updatedAt: '2026-12-21T00:00:00.000Z',
    ...overrides,
  };
}

test('character template registry exposes 26 PNG templates across All, Popular, People, Animals, and Fantasy & Sci-Fi', () => {
  assert.equal(CHARACTER_TEMPLATES.length, 26);
  const expectedSlugs = [
    'fox',
    'girl',
    'turtle',
    'guide',
    'polarbear',
    'dragon',
    'robot',
    'panda',
    'wizard',
    'fairy',
    'boy',
    'painter',
    'explorer',
    'teacher',
    'chef',
    'firefighter',
    'frog',
    'rabbit',
    'cat',
    'owl',
    'penguin',
    'knight',
    'astronaut',
    'snowman',
    'pirate',
    'spacedog',
  ];
  assert.deepEqual(
    CHARACTER_TEMPLATES.map((t) => t.id),
    expectedSlugs,
  );
  for (const template of CHARACTER_TEMPLATES) {
    assert.equal(template.imageUrl, `/character-templates/${template.id}.png`);
    assert.equal(isAllowedCharacterImageUrl(template.imageUrl), true);
    assert.equal(findTemplateByImageUrl(template.imageUrl)?.id, template.id);
  }
  const counts = Object.fromEntries(
    TEMPLATE_CATEGORIES.map((cat) => [cat.id, templatesForCategory(cat.id).length]),
  );
  assert.deepEqual(counts, { all: 26, popular: 10, kids: 8, animals: 9, fantasy: 9 });

  const nonAllIds = new Set(
    TEMPLATE_CATEGORIES.filter((cat) => cat.id !== 'all').flatMap((cat) =>
      templatesForCategory(cat.id).map((t) => t.id),
    ),
  );
  assert.equal(nonAllIds.size, 26, 'All 26 templates must be reachable across themed categories');
});

test('character studio UI and registries contain zero emojis (custom SVG icons only)', () => {
  const files = [
    'components/lite/character-studio.tsx',
    'components/lite/character-studio-icons.tsx',
    'lib/character-templates.ts',
    'lib/character-flows.ts',
  ];
  const emojiPattern = /\p{Extended_Pictographic}/u;
  for (const relativePath of files) {
    const content = readFileSync(join(process.cwd(), relativePath), 'utf8');
    const match = content.match(emojiPattern);
    assert.equal(match, null, `Found unexpected emoji ${match?.[0]} in ${relativePath}`);
  }
});

test('isAllowedCharacterImageUrl accepts templates, drawings, dramacharacter, https, and blocks unsafe URLs', () => {
  assert.equal(isAllowedCharacterImageUrl(''), true);
  assert.equal(isAllowedCharacterImageUrl('/character-templates/fox.png'), true);
  assert.equal(isAllowedCharacterImageUrl('/character-templates/dragon.webp'), true);
  assert.equal(isAllowedCharacterImageUrl('/dramacharacter/Fox Vendor.webp'), true);
  assert.equal(isAllowedCharacterImageUrl('https://fal.media/files/portrait.webp'), true);
  assert.equal(isAllowedCharacterImageUrl('data:image/png;base64,iVBORw0KGgo='), true);

  assert.equal(isAllowedCharacterImageUrl('/character-templates/../secret.png'), false);
  assert.equal(isAllowedCharacterImageUrl('/dramacharacter/../secret.png'), false);
  assert.equal(isAllowedCharacterImageUrl('http://insecure.example/a.png'), false);
  assert.equal(isAllowedCharacterImageUrl('javascript:alert(1)'), false);
  assert.equal(isAllowedCharacterImageUrl('/uploads/untrusted.png'), false);
});

test('random name helper avoids duplicates in current cast and detects duplicates case-insensitively', () => {
  const existing = ['Leo', 'Luna', 'Maya', 'Pip'];
  assert.equal(hasDuplicateCharacterName('leo', existing), true);
  assert.equal(hasDuplicateCharacterName('  LUNA  ', existing), true);
  assert.equal(hasDuplicateCharacterName('Toby', existing), false);

  for (let i = 0; i < 20; i += 1) {
    const picked = pickRandomCharacterName(existing, 'Toby', () => (i % 10) / 10);
    assert.equal(hasDuplicateCharacterName(picked, existing), false);
    assert.notEqual(picked.toLowerCase(), 'toby');
  }
});

test('studio labels match Story, Drama, and Edit contexts', () => {
  assert.equal(studioBackLabel('story', false), 'Back to characters');
  assert.equal(studioBackLabel('drama', false), 'Back to drama stage');
  assert.equal(studioBackLabel('story', true), 'Back to character card');
  assert.equal(studioBackLabel('drama', true), 'Back to character card');

  assert.equal(studioPrimaryCta('story', false), 'Save & Start Writing');
  assert.equal(studioPrimaryCta('drama', false), 'Save & Add to Stage');
  assert.equal(studioPrimaryCta('story', true), 'Save Changes');
  assert.equal(studioPrimaryCta('drama', true), 'Save Changes');
});

test('create mode builds minimal 2-step Character payload with backward-compatible empty defaults', () => {
  const payload = buildCharacterSavePayload({
    name: '  Pip  ',
    committedLook: {
      source: 'Template',
      imageUrl: '/character-templates/fox.png',
      spriteUrl: '',
      sketch: '',
      templateId: 'fox',
      species: 'Fox',
    },
  });
  assert.equal(payload.id, '');
  assert.equal(payload.name, 'Pip');
  assert.equal(payload.species, 'Fox');
  assert.equal(payload.imageUrl, '/character-templates/fox.png');
  assert.equal(payload.age, '');
  assert.equal(payload.appearance, '');
  assert.equal(payload.traits, '');
  assert.equal(payload.background, '');
  assert.equal(payload.strength, '');
  assert.equal(payload.challenge, '');
});

test('edit guardrail: changing only the look preserves text fields and does not invalidate section-gate checks', () => {
  const original = makeCharacter();
  const draft = makeStory();
  const originalHash = gateHash(draft, 0);
  const originalSig = sectionSignature(draft, 0);
  const passedEvents = [{ payload: { section: 0, hash: originalHash } }];

  assert.equal(approvedSections(draft, passedEvents)[0], true);

  // Student switches portrait to Dragon template and explicitly applies it, without touching text fields.
  const editedPayload = buildCharacterSavePayload({
    initial: original,
    name: original.name,
    committedLook: {
      source: 'Template',
      imageUrl: '/character-templates/dragon.png',
      spriteUrl: '',
      sketch: '',
      templateId: 'dragon',
      species: 'Dragon',
    },
  });

  // All legacy text fields stay intact while species syncs to the newly applied template (M6).
  assert.equal(editedPayload.age, original.age);
  assert.equal(editedPayload.appearance, original.appearance);
  assert.equal(editedPayload.traits, original.traits);
  assert.equal(editedPayload.background, original.background);
  assert.equal(editedPayload.strength, original.strength);
  assert.equal(editedPayload.challenge, original.challenge);
  assert.equal(editedPayload.species, 'Dragon');
  assert.equal(editedPayload.imageUrl, '/character-templates/dragon.png');

  const draftUpdate = applySavedCharacterToDraft(draft, editedPayload, {
    mode: 'edit',
    context: 'story',
  });
  assert.equal(draftUpdate.changed, true);
  assert.equal(draftUpdate.story?.characterSnapshots[0]?.imageUrl, '/character-templates/dragon.png');
  assert.equal(draftUpdate.story?.canvas.nodes[0]?.imageUrl, '/character-templates/dragon.png');

  // Section gate hash and signature must remain 100% unchanged!
  assert.equal(sectionSignature(draftUpdate.story!, 0), originalSig);
  assert.equal(gateHash(draftUpdate.story!, 0), originalHash);
  assert.equal(approvedSections(draftUpdate.story!, passedEvents)[0], true);
});

test('edit guardrail: keeping initial committedLook ignores unapplied template/drawing previews', () => {
  const original = makeCharacter({ imageUrl: 'https://fal.media/files/original.webp', spriteUrl: 'https://fal.media/files/original-sprite.png' });
  const initialLook = inferCharacterLook(original);
  const savedWithoutApply = buildCharacterSavePayload({
    initial: original,
    name: 'Leo the Brave',
    committedLook: initialLook,
  });
  assert.equal(savedWithoutApply.name, 'Leo the Brave');
  assert.equal(savedWithoutApply.imageUrl, 'https://fal.media/files/original.webp');
  assert.equal(savedWithoutApply.spriteUrl, 'https://fal.media/files/original-sprite.png');
});

test('stale snapshot fix: draft snapshots refresh from owned characters while published works stay immutable', () => {
  const stale = makeCharacter({ id: 'char_1', name: 'Old Leo', imageUrl: '/character-templates/fox.png' });
  const updated = makeCharacter({ id: 'char_1', name: 'New Leo', imageUrl: '/character-templates/dragon.png' });
  const deletedFromPack = makeCharacter({ id: 'char_deleted', name: 'Ghost Friend' });

  // Draft prefers latest owned record, falls back to existing snapshot if deleted from pack.
  const draftResolved = resolveStoryCharacterSnapshots(
    ['char_1', 'char_deleted'],
    [stale, deletedFromPack],
    [updated],
    'draft',
  );
  assert.equal(draftResolved.length, 2);
  assert.equal(draftResolved[0].name, 'New Leo');
  assert.equal(draftResolved[0].imageUrl, '/character-templates/dragon.png');
  assert.equal(draftResolved[1].name, 'Ghost Friend');

  // Published historical work keeps its existing snapshot unchanged.
  const publishedResolved = resolveStoryCharacterSnapshots(
    ['char_1'],
    [stale],
    [updated],
    'published',
  );
  assert.equal(publishedResolved.length, 1);
  assert.equal(publishedResolved[0].name, 'Old Leo');
  assert.equal(publishedResolved[0].imageUrl, '/character-templates/fox.png');

  // Client helper also never mutates published stories.
  const publishedStory = makeStory({ status: 'published', characterSnapshots: [stale] });
  const result = applySavedCharacterToDraft(publishedStory, updated, { mode: 'edit', context: 'story' });
  assert.equal(result.changed, false);
  assert.equal(result.story?.characterSnapshots[0].name, 'Old Leo');
});

test('drama create flow auto-places character on stage when background exists and < 8 actors', () => {
  const drama = makeDrama();
  const created = makeCharacter({ id: 'char_new', name: 'Coral', imageUrl: '/character-templates/turtle.png' });
  const result = applySavedCharacterToDraft(drama, created, { mode: 'create', context: 'drama' });

  assert.equal(result.changed, true);
  assert.equal(result.autoPlacedOnStage, true);
  assert.match(result.notice, /added to your drama stage/i);
  assert.equal(result.story?.canvas.drama?.scenes[0].actors.length, 1);
  assert.equal(result.story?.canvas.drama?.scenes[0].actors[0].characterId, 'char_new');
  assert.equal(result.story?.characterSnapshots.some((c) => c.id === 'char_new'), true);
});

test('drama create flow saves to library with notice when scene has no background or already has 8 actors', () => {
  // Case 1: no background
  const noBgDrama = makeDrama();
  noBgDrama.canvas.drama!.scenes[0].backgroundImageUrl = '';
  const created1 = makeCharacter({ id: 'char_nobg', name: 'Milo' });
  const resNoBg = applySavedCharacterToDraft(noBgDrama, created1, { mode: 'create', context: 'drama' });
  assert.equal(resNoBg.autoPlacedOnStage, false);
  assert.equal(resNoBg.story?.canvas.drama?.scenes[0].actors.length, 0);
  assert.match(resNoBg.notice, /saved to your character library/i);
  assert.match(resNoBg.notice, /background/i);

  // Case 2: stage full (8 actors)
  const fullDrama = makeDrama();
  const existingChars = Array.from({ length: MAX_DRAMA_STAGE_ACTORS }, (_, i) =>
    makeCharacter({ id: `actor_${i}`, name: `Actor ${i}` }),
  );
  fullDrama.characterIds = existingChars.map((c) => c.id);
  fullDrama.characterSnapshots = existingChars;
  fullDrama.canvas.drama!.scenes[0].actors = existingChars.map((c, i) => ({
    characterId: c.id,
    x: 15 + i * 8,
    y: 90,
    scale: 1,
    flipped: false,
  }));

  const created2 = makeCharacter({ id: 'char_ninth', name: 'Nora' });
  const resFull = applySavedCharacterToDraft(fullDrama, created2, { mode: 'create', context: 'drama' });
  assert.equal(resFull.autoPlacedOnStage, false);
  assert.equal(resFull.story?.canvas.drama?.scenes[0].actors.length, MAX_DRAMA_STAGE_ACTORS);
  assert.match(resFull.notice, /saved to your character library/i);
  assert.match(resFull.notice, /8 actors/i);
});

test('H1: stale or aborted AI Polish responses are rejected', () => {
  assert.equal(isPolishResultFresh(3, 3, false), true);
  assert.equal(isPolishResultFresh(2, 3, false), false);
  assert.equal(isPolishResultFresh(3, 3, true), false);
});

test('H2: saving from Draw mode auto-applies unapplied drawing while Templates mode keeps committed look', () => {
  const foxLook = {
    source: 'Template' as const,
    imageUrl: '/character-templates/fox.png',
    spriteUrl: '',
    sketch: '',
    templateId: 'fox',
    species: 'Fox',
  };
  const drawingLook = {
    source: 'My Drawing' as const,
    imageUrl: 'data:image/png;base64,iVBORw0KGgo=',
    spriteUrl: '',
    sketch: 'data:image/png;base64,iVBORw0KGgo=',
    species: '',
  };

  // In Draw mode with unapplied strokes -> auto-apply drawing so artwork is never silently lost.
  const savedFromDraw = resolveLookForSave({
    committedLook: foxLook,
    mode: 'draw',
    hasUnappliedDrawing: true,
    pendingDrawingLook: drawingLook,
  });
  assert.equal(savedFromDraw.source, 'My Drawing');
  assert.equal(savedFromDraw.imageUrl, drawingLook.imageUrl);

  // In Templates mode -> keep committedLook (preserves Edit mode preview guardrail).
  const savedFromTemplates = resolveLookForSave({
    committedLook: foxLook,
    mode: 'templates',
    hasUnappliedDrawing: true,
    pendingDrawingLook: drawingLook,
  });
  assert.equal(savedFromTemplates.source, 'Template');
  assert.equal(savedFromTemplates.imageUrl, foxLook.imageUrl);
});

test('H3: all 26 template PNGs are optimized <=512px transparent PNGs and grid uses lazy async loading', async () => {
  let totalBytes = 0;
  for (const template of CHARACTER_TEMPLATES) {
    const filePath = join(process.cwd(), 'public', template.imageUrl);
    const bytes = statSync(filePath).size;
    totalBytes += bytes;
    assert.ok(bytes < 250_000, `${template.id}.png should be <250KB (got ${bytes} bytes)`);
    const meta = await sharp(filePath).metadata();
    assert.equal(meta.format, 'png');
    assert.equal(meta.hasAlpha, true, `${template.id}.png must keep alpha transparency`);
    assert.ok((meta.width ?? 0) <= 512 && (meta.height ?? 0) <= 512, `${template.id}.png must be <=512px`);
  }
  assert.ok(totalBytes < 3_500_000, `Total template PNG bundle should be <3.5MB (got ${totalBytes} bytes)`);

  const studioSource = readFileSync(join(process.cwd(), 'components/lite/character-studio.tsx'), 'utf8');
  assert.match(studioSource, /loading="lazy"/);
  assert.match(studioSource, /decoding="async"/);
});
