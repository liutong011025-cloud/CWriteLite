import { dialogueCards, plotLevels, popLevels } from './wonder-cards'

// These IDs are already stored in student backpacks. Keep their original text and artwork.
export const earlierRiverLevels = [
  [
    {
      id: "river-backwards",
      term: "What if the river flowed backwards?",
      meaning: "Imagine how a change in the setting could change what your characters do.",
      example: "What if the river flowed backwards and carried our raft home?",
      kind: "Story idea",
    },
    {
      id: "river-glowing-bank",
      term: "What if a light appeared on the empty riverbank?",
      meaning: "Give a familiar place one surprising detail. Decide what your main character does when they notice it.",
      example: "A light flashed where there had never been a house. Mina followed it.",
      kind: "Story idea",
      art: "river-misty-bank",
    },
    {
      id: "river-two-voices",
      term: "What if the river could answer one question?",
      meaning: "Give the setting a voice. Choose one question that matters to your character.",
      example: "The river offered one answer. Bo wanted to know where his brother had gone.",
      kind: "Story idea",
      art: "river-rushing-water",
    },
  ],
  [
    {
      id: "river-hopping-stones",
      term: "What if the stepping stones moved?",
      meaning: "Ask what would happen if an everyday object behaved in an unexpected way.",
      example: "What if the stepping stones moved every time we looked away?",
      kind: "Story idea",
    },
    {
      id: "river-lost-bridge",
      term: "What if the only bridge vanished at sunset?",
      meaning: "Add a limit so the character has to choose or act.",
      example: "The bridge would vanish at sunset. Lina had to decide whether to wait for her friend.",
      kind: "Story idea",
      art: "river-slippery-log",
    },
    {
      id: "river-new-friend",
      term: "What if the raft belonged to a creature afraid of water?",
      meaning: "Put two ideas together that seem unlikely and give the character a problem to solve.",
      example: "A river dragon had built a raft, but it was too frightened to push off.",
      kind: "Story idea",
      art: "river-under-foot",
    },
  ],
] as const

export const riverCards = [
  [
    {
      id: 'river-what-if', term: 'What If?', art: 'what-if', kind: 'Writing move',
      meaning: 'Ask “What if …?” about a place you know. Change one rule and show what happens next.',
      example: 'Every time Mina told a lie, the river rose. “I’m not scared,” she said. Water filled her boots.',
      prompt: 'Think of a rule in your world. What if it suddenly changed? What would happen next?',
    },
    {
      id: 'river-echo-shell', term: 'The Echo Shell', art: 'echo-shell', kind: 'Story item',
      meaning: 'Let the shell play back a sound it heard earlier. Show how that sound changes a decision.',
      example: 'Mina was about to go home. Then the shell whispered in Ben’s voice, “I’m under the bridge.” She ran back.',
      prompt: 'Whose voice do you hear? Why does it matter now?',
    },
    {
      id: 'river-connect', term: 'Connect Two Things', art: 'connect', kind: 'Writing move',
      meaning: 'Pick two things that seem unrelated. Make one of them change whenever the other does.',
      example: 'Each time a leaf fell, Grandpa’s watch ticked. When the last leaf fell, the watch stopped.',
      prompt: 'Pick something from your story. Link it to something unexpected. What changes when they meet?',
    },
  ],
  [
    {
      id: 'river-turn-around', term: 'Turn It Around', art: 'turn-around', kind: 'Writing move',
      meaning: 'Think of a character who usually needs help. Give them a chance to help someone else.',
      example: 'Frog always carried Bear across the river. Today Frog hurt his leg. “Hop on,” said Bear.',
      prompt: 'Pick two characters. Let them swap jobs for a day. Who needs help now?',
    },
    {
      id: 'river-paper-boat', term: 'The Paper Boat', art: 'paper-boat', kind: 'Story item',
      meaning: 'Send the boat down the river. Let its journey reveal who your character really misses.',
      example: '“I don’t miss my brother,” I said. My paper boat sailed straight to his side of the river.',
      prompt: 'Who will find your boat? What will you send them?',
    },
  ],
] as const

export type RiverCard = (typeof riverCards)[number][number]
export function riverArt(card: RiverCard, back = false) {
  return '/idea-playground/river/' + card.art + (back ? '-back' : '') + '.webp'
}

export const earlierArcadePacks = {
  "river-crossing": {
    title: "What If? River Crossing",
    topic: "Story Ideas",
    levels: riverCards,
  },
  "star-rescue": {
    title: "Tense Stack",
    topic: "Verb Tenses",
    levels: [
      [
        {
          id: "tense-star-present",
          term: "Simple present",
          meaning: "Use the base verb for regular actions. With he, she or it, usually add -s or -es.",
          example: "Every day, Tia checks the air lock before breakfast.",
          kind: "Verb tense",
          art: "star-all-right",
        },
        {
          id: "tense-star-past",
          term: "Simple past",
          meaning: "Use the past form to tell about a finished action. Some verbs take -ed. Others change in different ways.",
          example: "Yesterday, I dodged a rolling toolbox and found the key.",
          kind: "Verb tense",
          art: "star-dodge",
        },
        {
          id: "tense-star-future",
          term: "Future with will",
          meaning: "Use will and the base verb to say what you expect or decide will happen later.",
          example: "I will open the gate when the rescue team arrives.",
          kind: "Verb tense",
          art: "star-hold-on",
        },
      ],
      [
        {
          id: "tense-star-now",
          term: "Present continuous",
          meaning: "Use am, is or are with an -ing verb to describe something in progress now.",
          example: "Look! Maya is climbing towards the escape hatch.",
          kind: "Verb tense",
          art: "star-another-way",
        },
        {
          id: "tense-star-past-continued",
          term: "Past continuous",
          meaning: "Use was or were with an -ing verb to show an action already in progress in the past.",
          example: "The lights were flickering when the last crate slid open.",
          kind: "Verb tense",
          art: "star-flickered",
        },
        {
          id: "tense-star-perfect",
          term: "Present perfect",
          meaning: "Use has or have with a past participle to show a past action with a result now.",
          example: "We have reached the gate, so we can call the rescue team.",
          kind: "Verb tense",
          art: "star-thanks-waiting",
        },
      ],
    ],
  },
  "bubble-pop": {
    title: "Proverb Pop",
    topic: "Proverbs",
    levels: [
      [
        {
          id: "bubble-actions",
          term: "Actions speak louder than words.",
          meaning: "What someone does can tell you more than what they say.",
          example: "I knew Bo cared when he stopped to tie my broken shoe.",
          kind: "Proverb",
        },
        {
          id: "proverb-noisy",
          term: "Empty vessels make the most noise.",
          meaning: "People who know very little sometimes boast the loudest.",
          example: "One pupil kept boasting about his map skills, but the quiet guide was the one who found the trail.",
          kind: "Proverb",
        },
        {
          id: "bubble-look-leap",
          term: "Look before you leap.",
          meaning: "Think about what might happen before you make a decision.",
          example: "I checked how deep the puddle was before jumping. Look before you leap!",
          kind: "Proverb",
        },
      ],
      [
        {
          id: "bubble-stitch-time",
          term: "A stitch in time saves nine.",
          meaning: "Fix a small problem early before it becomes much harder to solve.",
          example: "I repaired the tiny tear in my bag before it grew bigger.",
          kind: "Proverb",
        },
        {
          id: "proverb-silver-lining",
          term: "Every cloud has a silver lining.",
          meaning: "Even a bad or disappointing situation can have something good in it.",
          example: "The trip was cancelled, but the class used the afternoon to finish a play together.",
          kind: "Proverb",
        },
        {
          id: "proverb-never-late",
          term: "Better late than never.",
          meaning: "Doing something late is better than never doing it at all.",
          example: "It took ages to write the letter, but Mei was glad she sent it.",
          kind: "Proverb",
        },
      ],
    ],
  },
} as const

export const earlierPhrases = [
  {
    id: "phrase-when",
    term: "When …",
    meaning: "Show when something happened.",
    example: "When the tide went out, a silver shell appeared.",
    kind: "Sentence pattern",
  },
  {
    id: "phrase-while",
    term: "While …",
    meaning: "Show two things happening at the same time.",
    example: "While I crossed the bridge, a crab hid under the rocks.",
    kind: "Sentence pattern",
  },
  {
    id: "phrase-if",
    term: "If …",
    meaning: "Show what might happen if something is true.",
    example: "If we follow the footprints, we might find the lost key.",
    kind: "Sentence pattern",
  },
] as const

export const arcadeCardPacks = {
  'river-crossing': earlierArcadePacks['river-crossing'],
  'star-rescue': {title: 'Plot Stack', topic: 'Choices & Consequences', levels: plotLevels},
  'bubble-pop': {title: 'Opening & Ending Pop', topic: 'Story Beginnings & Endings', levels: popLevels},
} as const
export const arcadePhraseCards = dialogueCards

// Preserve existing collections and the artwork they originally unlocked.
export const archivedArcadeCards = [
  ...earlierPhrases,
  ...earlierArcadePacks['star-rescue'].levels.flat(),
  ...earlierArcadePacks['bubble-pop'].levels.flat(),
  ...earlierRiverLevels.flat(),
  {
    id: "river-misty-bank",
    term: "a misty riverbank",
    meaning: "A river’s edge with thin clouds hanging close to the ground.",
    example: "We could only see a little lantern on the misty riverbank.",
    kind: "Place",
  },
  {
    id: "river-rushing-water",
    term: "rushing water",
    meaning: "Water moving fast enough to make a loud sound.",
    example: "The rushing water drowned out our footsteps.",
    kind: "Senses",
  },
  {
    id: "river-slippery-log",
    term: "a slippery log",
    meaning: "A piece of wood that is hard to stand on because its surface is wet or smooth.",
    example: "I bent my knees to balance on the slippery log.",
    kind: "Place",
  },
  {
    id: "river-under-foot",
    term: "beneath my feet",
    meaning: "Describe something directly below where a character is standing.",
    example: "Beneath my feet, the wooden raft rocked from side to side.",
    kind: "Place",
  },
  {
    id: "star-all-right",
    term: "Are you all right?",
    meaning: "Ask someone if they are safe or need help.",
    example: "“Are you all right?” asked Tia, reaching for her friend’s hand.",
    kind: "Dialogue",
  },
  {
    id: "star-dodge",
    term: "dodge",
    meaning: "Move quickly to one side to avoid something.",
    example: "I dodged a rolling toolbox and reached the control panel.",
    kind: "Action",
  },
  {
    id: "star-hold-on",
    term: "Hold on!",
    meaning: "Tell someone to wait or to keep holding something tightly.",
    example: "“Hold on!” said Jun. “I’m pulling you back to the platform.”",
    kind: "Dialogue",
  },
  {
    id: "star-another-way",
    term: "We should look for another way.",
    meaning: "Suggest trying a different route or plan.",
    example: "“We should look for another way,” Maya said when the door jammed.",
    kind: "Dialogue",
  },
  {
    id: "star-flickered",
    term: "flickered",
    meaning: "Shone unsteadily, fading and brightening again very quickly.",
    example: "The lights flickered as the last crate slid open.",
    kind: "Senses",
  },
  {
    id: "star-thanks-waiting",
    term: "Thank you for waiting.",
    meaning: "Tell someone you are grateful they stayed until you were ready.",
    example: "“Thank you for waiting,” I said as we reached the rescue gate.",
    kind: "Dialogue",
  },
  {
    id: "bubble-quiet-mouse",
    term: "as quiet as a mouse",
    meaning: "Describe someone or something making very little sound.",
    example: "Nia was as quiet as a mouse as she slipped past the sleeping cat.",
    kind: "Description",
  },
  {
    id: "bubble-soft-whisper",
    term: "soft as a whisper",
    meaning: "Describe something with a very gentle touch or sound.",
    example: "The first snowflake landed on my sleeve, soft as a whisper.",
    kind: "Description",
  },
  {
    id: "bubble-drifted-away",
    term: "drifted away",
    meaning: "Moved away gently and slowly without being pushed or steered.",
    example: "The last bubble drifted away on the evening breeze.",
    kind: "Action",
  },
] as const

export type ArcadeGameId = keyof typeof arcadeCardPacks
type ActiveCard = (typeof arcadeCardPacks)[ArcadeGameId]['levels'][number][number] | (typeof arcadePhraseCards)[number]
export type ArcadeCard = ActiveCard | (typeof archivedArcadeCards)[number]
export type ArcadeCardId = ArcadeCard['id']

export const arcadeProgressVersion = {
  'river-crossing': 1,
  'star-rescue': 2,
  'bubble-pop': 2,
} as const satisfies Record<ArcadeGameId, number>

export const arcadeCards: readonly ArcadeCard[] = [
  ...arcadePhraseCards,
  ...Object.values(arcadeCardPacks).flatMap<ActiveCard>(pack => pack.levels.flat()),
  ...archivedArcadeCards,
]

export function arcadeCardImage(id: ArcadeCardId) {
  const card = arcadeCards.find(item => item.id === id)
  if (card && 'series' in card) return '/idea-playground/wonder/' + card.art + '.webp'
  if (card && 'prompt' in card) return riverArt(card)
  return `/idea-playground/cards/${card && 'art' in card ? card.art : id}.webp`
}
