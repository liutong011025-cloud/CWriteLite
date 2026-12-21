export type TemplateCategory = 'all' | 'popular' | 'kids' | 'animals' | 'fantasy';

export type CharacterTemplate = {
  id: string;
  name: string;
  species: string;
  categories: readonly Exclude<TemplateCategory, 'all'>[];
  imageUrl: string;
};

export const TEMPLATE_CATEGORIES: ReadonlyArray<{
  id: TemplateCategory;
  label: string;
}> = [
  { id: 'all', label: 'All' },
  { id: 'popular', label: 'Popular' },
  { id: 'kids', label: 'People' },
  { id: 'animals', label: 'Animals' },
  { id: 'fantasy', label: 'Fantasy & Sci-Fi' },
];

/**
 * 26 storybook character templates aligned with CWriteLite's adventure maps,
 * browsable via All (26), Popular (10), People (8), Animals (9), and Fantasy & Sci-Fi (9)
 * inside an inner-scrolling picker grid.
 */
export const CHARACTER_TEMPLATES: readonly CharacterTemplate[] = [
  {
    id: 'fox',
    name: 'Red-Scarf Fox',
    species: 'Fox',
    categories: ['popular', 'animals'],
    imageUrl: '/character-templates/fox.png',
  },
  {
    id: 'girl',
    name: 'Curious Girl',
    species: 'Girl',
    categories: ['popular', 'kids'],
    imageUrl: '/character-templates/girl.png',
  },
  {
    id: 'turtle',
    name: 'Sea Turtle',
    species: 'Turtle',
    categories: ['popular', 'animals'],
    imageUrl: '/character-templates/turtle.png',
  },
  {
    id: 'guide',
    name: 'Museum Guide',
    species: 'Guide',
    categories: ['popular', 'kids'],
    imageUrl: '/character-templates/guide.png',
  },
  {
    id: 'polarbear',
    name: 'Polar Bear',
    species: 'Bear',
    categories: ['popular', 'animals'],
    imageUrl: '/character-templates/polarbear.png',
  },
  {
    id: 'dragon',
    name: 'Little Dragon',
    species: 'Dragon',
    categories: ['popular', 'fantasy'],
    imageUrl: '/character-templates/dragon.png',
  },
  {
    id: 'robot',
    name: 'Smart Robot',
    species: 'Robot',
    categories: ['popular', 'fantasy'],
    imageUrl: '/character-templates/robot.png',
  },
  {
    id: 'panda',
    name: 'Bamboo Panda',
    species: 'Panda',
    categories: ['popular', 'animals'],
    imageUrl: '/character-templates/panda.png',
  },
  {
    id: 'wizard',
    name: 'Star Wizard',
    species: 'Wizard',
    categories: ['popular', 'fantasy'],
    imageUrl: '/character-templates/wizard.png',
  },
  {
    id: 'fairy',
    name: 'Forest Fairy',
    species: 'Fairy',
    categories: ['popular', 'fantasy'],
    imageUrl: '/character-templates/fairy.png',
  },
  {
    id: 'boy',
    name: 'Sporty Boy',
    species: 'Boy',
    categories: ['kids'],
    imageUrl: '/character-templates/boy.png',
  },
  {
    id: 'painter',
    name: 'Little Painter',
    species: 'Painter',
    categories: ['kids'],
    imageUrl: '/character-templates/painter.png',
  },
  {
    id: 'explorer',
    name: 'Jungle Explorer',
    species: 'Explorer',
    categories: ['kids'],
    imageUrl: '/character-templates/explorer.png',
  },
  {
    id: 'teacher',
    name: 'Kind Teacher',
    species: 'Teacher',
    categories: ['kids'],
    imageUrl: '/character-templates/teacher.png',
  },
  {
    id: 'chef',
    name: 'Little Chef',
    species: 'Chef',
    categories: ['kids'],
    imageUrl: '/character-templates/chef.png',
  },
  {
    id: 'firefighter',
    name: 'Kind Firefighter',
    species: 'Firefighter',
    categories: ['kids'],
    imageUrl: '/character-templates/firefighter.png',
  },
  {
    id: 'frog',
    name: 'Tree Frog',
    species: 'Frog',
    categories: ['animals'],
    imageUrl: '/character-templates/frog.png',
  },
  {
    id: 'rabbit',
    name: 'Garden Rabbit',
    species: 'Rabbit',
    categories: ['animals'],
    imageUrl: '/character-templates/rabbit.png',
  },
  {
    id: 'cat',
    name: 'Cozy Cat',
    species: 'Cat',
    categories: ['animals'],
    imageUrl: '/character-templates/cat.png',
  },
  {
    id: 'owl',
    name: 'Wise Owl',
    species: 'Owl',
    categories: ['animals'],
    imageUrl: '/character-templates/owl.png',
  },
  {
    id: 'penguin',
    name: 'Waddle Penguin',
    species: 'Penguin',
    categories: ['animals'],
    imageUrl: '/character-templates/penguin.png',
  },
  {
    id: 'knight',
    name: 'Brave Knight',
    species: 'Knight',
    categories: ['fantasy'],
    imageUrl: '/character-templates/knight.png',
  },
  {
    id: 'astronaut',
    name: 'Space Explorer',
    species: 'Astronaut',
    categories: ['fantasy'],
    imageUrl: '/character-templates/astronaut.png',
  },
  {
    id: 'snowman',
    name: 'Friendly Snowman',
    species: 'Snowman',
    categories: ['fantasy'],
    imageUrl: '/character-templates/snowman.png',
  },
  {
    id: 'pirate',
    name: 'Friendly Pirate',
    species: 'Pirate',
    categories: ['fantasy'],
    imageUrl: '/character-templates/pirate.png',
  },
  {
    id: 'spacedog',
    name: 'Astro Puppy',
    species: 'Space Dog',
    categories: ['fantasy'],
    imageUrl: '/character-templates/spacedog.png',
  },
];

export const RANDOM_CHARACTER_NAMES: readonly string[] = [
  'Maya',
  'Pip',
  'Toby',
  'Zara',
  'Milo',
  'Nora',
  'Finn',
  'Kiki',
  'Coral',
  'Dash',
  'Sunny',
  'Leo',
  'Luna',
  'Kai',
  'Ruby',
  'Bramble',
];

export function templatesForCategory(category: TemplateCategory): CharacterTemplate[] {
  if (category === 'all') return [...CHARACTER_TEMPLATES];
  return CHARACTER_TEMPLATES.filter((template) => template.categories.includes(category));
}

export function findTemplateByImageUrl(imageUrl: string | undefined | null): CharacterTemplate | undefined {
  if (!imageUrl) return undefined;
  return CHARACTER_TEMPLATES.find((template) => template.imageUrl === imageUrl);
}

export function isTemplateImageUrl(imageUrl: string | undefined | null): boolean {
  return Boolean(imageUrl && /^\/character-templates\/[a-z0-9_-]+\.(?:png|webp|svg)$/i.test(imageUrl));
}

export function isAllowedCharacterImageUrl(imageUrl: string): boolean {
  if (!imageUrl) return true;
  if (imageUrl.length > 3_000_000) return false;
  if (/^https:\/\//.test(imageUrl)) return true;
  if (/^\/dramacharacter\//.test(imageUrl) && !imageUrl.includes('..')) return true;
  if (isTemplateImageUrl(imageUrl)) return true;
  if (/^data:image\/png;base64,/.test(imageUrl)) return true;
  return false;
}

export function hasDuplicateCharacterName(name: string, existingNames: readonly string[]): boolean {
  const normalized = name.trim().toLowerCase();
  if (!normalized) return false;
  return existingNames.some((existing) => existing.trim().toLowerCase() === normalized);
}

export function pickRandomCharacterName(
  existingNames: readonly string[],
  currentName = '',
  rng: () => number = Math.random,
): string {
  const taken = new Set(existingNames.map((n) => n.trim().toLowerCase()).filter(Boolean));
  const current = currentName.trim().toLowerCase();
  const available = RANDOM_CHARACTER_NAMES.filter((candidate) => {
    const lower = candidate.toLowerCase();
    return !taken.has(lower) && lower !== current;
  });
  if (available.length > 0) {
    const index = Math.min(available.length - 1, Math.floor(rng() * available.length));
    return available[index];
  }
  const notInCast = RANDOM_CHARACTER_NAMES.filter((candidate) => !taken.has(candidate.toLowerCase()));
  if (notInCast.length > 0) {
    return notInCast[0];
  }
  for (let suffix = 2; suffix < 100; suffix += 1) {
    const fallback = `Pip ${suffix}`;
    if (!taken.has(fallback.toLowerCase()) && fallback.toLowerCase() !== current) {
      return fallback;
    }
  }
  return 'Pip';
}
