import {backpackCards, backpackObjectImage, type BackpackCard} from './backpack-cards'

// Only cards with a registered object illustration are usable as props, including legacy finds.
export const storyItems = backpackCards.filter(card=>backpackObjectImage(card.id))
export const storyItemById = new Map<string,BackpackCard>(storyItems.map(card => [card.id,card]))

export function isStoryItem(card:BackpackCard) {
  return storyItemById.has(card.id)
}
