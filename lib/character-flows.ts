import type { Character, Story } from './types';
import { isDrama, tableauProject, withDrama } from './drama';
import { findTemplateByImageUrl } from './character-templates';

export type CharacterStudioContext = 'story' | 'drama';

export type CharacterLookSource = 'Template' | 'My Drawing' | 'AI Polished' | 'Current Look';

export type CharacterLook = {
  source: CharacterLookSource;
  imageUrl: string;
  spriteUrl: string;
  sketch: string;
  templateId?: string;
  species?: string;
};

export const MAX_DRAMA_STAGE_ACTORS = 8;

export function inferCharacterLook(character: Character): CharacterLook {
  const matchedTemplate = findTemplateByImageUrl(character.imageUrl);
  const source: CharacterLookSource = matchedTemplate
    ? 'Template'
    : character.imageUrl.startsWith('data:image/png;base64,')
      ? 'My Drawing'
      : character.imageUrl
        ? 'Current Look'
        : 'Template';
  return {
    source,
    imageUrl: character.imageUrl,
    spriteUrl: character.spriteUrl || '',
    sketch: character.sketch || '',
    templateId: matchedTemplate?.id,
    species: character.species || matchedTemplate?.species || '',
  };
}

export function studioBackLabel(context: CharacterStudioContext, isEditing: boolean): string {
  if (isEditing) return 'Back to character card';
  return context === 'drama' ? 'Back to drama stage' : 'Back to characters';
}

export function studioPrimaryCta(context: CharacterStudioContext, isEditing: boolean): string {
  if (isEditing) return 'Save Changes';
  return context === 'drama' ? 'Save & Add to Stage' : 'Save & Start Writing';
}

/**
 * H1 guard: an async AI Polish response may only be applied if it has not been
 * aborted and no newer selection/drawing action occurred while it was in flight.
 */
export function isPolishResultFresh(
  requestSeq: number,
  currentSeq: number,
  aborted: boolean,
): boolean {
  return !aborted && requestSeq === currentSeq;
}

/**
 * H2 guard: when saving from Draw mode with unapplied strokes, automatically use
 * the current transparent drawing so students never lose artwork by forgetting
 * to click "Use My Drawing".
 */
export function resolveLookForSave(params: {
  committedLook: CharacterLook;
  mode: 'templates' | 'draw';
  hasUnappliedDrawing: boolean;
  pendingDrawingLook: CharacterLook | null;
}): CharacterLook {
  if (params.mode === 'draw' && params.hasUnappliedDrawing && params.pendingDrawingLook) {
    return params.pendingDrawingLook;
  }
  return params.committedLook;
}

/**
 * Builds the Character payload to persist via `/api/data` (`saveCharacter`).
 *
 * Edit-mode guardrails:
 * - Preserves all existing text metadata (`age`, `appearance`, `traits`, `background`,
 *   `strength`, `challenge`) so look-only edits never mutate text fields
 *   or invalidate `lib/section-gate.ts` writing checks.
 * - M6: Syncs `species` when a Template look is explicitly applied in edit mode
 *   (`species` is not part of `sectionSignature` / `gateHash`).
 * - Uses only the explicitly committed look (`committedLook`); any unapplied preview
 *   is ignored.
 */
export function buildCharacterSavePayload(params: {
  initial?: Character;
  name: string;
  committedLook: CharacterLook;
}): Character {
  const trimmedName = params.name.trim().slice(0, 80);
  if (params.initial?.id) {
    const nextSpecies =
      params.committedLook.source === 'Template' && params.committedLook.species
        ? params.committedLook.species
        : params.initial.species || '';
    return {
      ...params.initial,
      name: trimmedName,
      species: nextSpecies,
      imageUrl: params.committedLook.imageUrl,
      spriteUrl: params.committedLook.spriteUrl || '',
      sketch: params.committedLook.sketch,
    };
  }
  return {
    id: '',
    name: trimmedName,
    species: params.committedLook.species || '',
    age: '',
    appearance: '',
    traits: '',
    background: '',
    strength: '',
    challenge: '',
    imageUrl: params.committedLook.imageUrl,
    spriteUrl: params.committedLook.spriteUrl || '',
    sketch: params.committedLook.sketch,
  };
}

/**
 * Resolves `characterSnapshots` when saving a story.
 * - For drafts (`status !== 'published'`), prefers the latest owned character record so
 *   edits immediately propagate to the draft (fixing the stale snapshot bug), while
 *   still falling back to the existing snapshot if a character was deleted from the pack.
 * - For historical finished works (`status === 'published'`), preserves the existing
 *   snapshots so finished stories are never mutated.
 */
export function resolveStoryCharacterSnapshots<T extends { id: string }>(
  ids: readonly string[],
  existingSnapshots: readonly T[],
  ownedCharacters: readonly T[],
  status: string,
): T[] {
  const preferLatestOwned = status !== 'published';
  return ids
    .map((id) =>
      preferLatestOwned
        ? ownedCharacters.find((c) => c.id === id) || existingSnapshots.find((c) => c.id === id)
        : existingSnapshots.find((c) => c.id === id) || ownedCharacters.find((c) => c.id === id),
    )
    .filter((item): item is T => Boolean(item));
}

export type DraftCharacterUpdateResult = {
  story: Story | null;
  changed: boolean;
  autoPlacedOnStage: boolean;
  notice: string;
};

/**
 * Applies a newly created or edited character to the currently open draft without
 * mutating historical finished (`published`) works.
 */
export function applySavedCharacterToDraft(
  story: Story | null,
  saved: Character,
  options: { mode: 'create' | 'edit'; context: CharacterStudioContext },
): DraftCharacterUpdateResult {
  if (!story || story.status === 'published') {
    return {
      story,
      changed: false,
      autoPlacedOnStage: false,
      notice:
        options.mode === 'edit'
          ? `Saved changes to ${saved.name}.`
          : `${saved.name} was saved to your character library.`,
    };
  }

  if (options.mode === 'edit') {
    const inIds = story.characterIds.includes(saved.id);
    const previousSnapshot = story.characterSnapshots.find((c) => c.id === saved.id);
    if (!inIds && !previousSnapshot) {
      return {
        story,
        changed: false,
        autoPlacedOnStage: false,
        notice: `Saved changes to ${saved.name}.`,
      };
    }

    const updatedSnapshots = previousSnapshot
      ? story.characterSnapshots.map((c) => (c.id === saved.id ? saved : c))
      : [...story.characterSnapshots, saved];

    const nameChanged = previousSnapshot ? previousSnapshot.name !== saved.name : false;
    const updatedNodes = Array.isArray(story.canvas?.nodes)
      ? story.canvas.nodes.map((node) => {
          if (node.type !== 'character' || node.characterId !== saved.id) return node;
          return {
            ...node,
            imageUrl: saved.imageUrl,
            ...(nameChanged ? { label: saved.name } : {}),
          };
        })
      : [];

    const nextBase: Story = {
      ...story,
      characterSnapshots: updatedSnapshots,
      canvas: {
        ...story.canvas,
        nodes: updatedNodes,
      },
    };

    const nextStory =
      isDrama(nextBase) && nextBase.canvas.drama
        ? withDrama(nextBase, tableauProject(nextBase.canvas.drama))
        : nextBase;

    return {
      story: nextStory,
      changed: true,
      autoPlacedOnStage: false,
      notice: `Saved changes to ${saved.name}.`,
    };
  }

  // Create mode: Story flow
  if (options.context === 'story' || !isDrama(story) || !story.canvas.drama) {
    const nextIds = story.characterIds.includes(saved.id)
      ? story.characterIds
      : [...story.characterIds, saved.id];
    const nextSnapshots = [
      ...story.characterSnapshots.filter((c) => c.id !== saved.id),
      saved,
    ];
    return {
      story: {
        ...story,
        characterIds: nextIds,
        characterSnapshots: nextSnapshots,
      },
      changed: true,
      autoPlacedOnStage: false,
      notice: `${saved.name} is ready for your story!`,
    };
  }

  // Create mode: Drama flow
  const project = tableauProject(story.canvas.drama);
  const activeIndex = Math.max(0, Math.min(project.activeScene, project.scenes.length - 1));
  const activeScene = project.scenes[activeIndex];
  const nextIds = story.characterIds.includes(saved.id)
    ? story.characterIds
    : [...story.characterIds, saved.id];
  const nextSnapshots = [
    ...story.characterSnapshots.filter((c) => c.id !== saved.id),
    saved,
  ];
  const baseWithCast: Story = {
    ...story,
    characterIds: nextIds,
    characterSnapshots: nextSnapshots,
  };

  const hasBackground = Boolean(activeScene?.backgroundImageUrl?.trim());
  const alreadyOnStage = Boolean(activeScene?.actors.some((actor) => actor.characterId === saved.id));
  const hasRoom = Boolean(activeScene && activeScene.actors.length < MAX_DRAMA_STAGE_ACTORS);

  if (activeScene && hasBackground && (alreadyOnStage || hasRoom)) {
    const nextDrama = {
      ...project,
      scenes: project.scenes.map((scene, index) => {
        if (index !== activeIndex || scene.actors.some((actor) => actor.characterId === saved.id)) {
          return scene;
        }
        const actorCount = scene.actors.length;
        const x = actorCount === 0 ? 30 : actorCount === 1 ? 68 : 15 + ((actorCount * 19) % 72);
        return {
          ...scene,
          actors: [...scene.actors, { characterId: saved.id, x, y: 90, scale: 1, flipped: false }],
        };
      }),
    };
    return {
      story: withDrama(baseWithCast, nextDrama),
      changed: true,
      autoPlacedOnStage: true,
      notice: `${saved.name} was added to your drama stage!`,
    };
  }

  const notice = !hasBackground
    ? `${saved.name} was saved to your character library. Make a scene background first to place them on stage.`
    : `${saved.name} was saved to your character library. This scene already has ${MAX_DRAMA_STAGE_ACTORS} actors—open My Cast on another scene to add them.`;

  return {
    story: withDrama(baseWithCast, project),
    changed: true,
    autoPlacedOnStage: false,
    notice,
  };
}
