import { riverArt } from '@/lib/arcade-cards'
import { backpackCardImage, type BackpackCard } from '@/lib/backpack-cards'
import './wonder-card.css'

const cardThemes = {
  detail: 'Sensory details', dialogue: 'Dialogue', plot: 'Plot', pop: 'Openings & endings',
}

// The original river deck has its own illustrated faces. The new decks keep the
// words as HTML so that the cards in play and in the backpack share one source.
export function WonderCard({card, back = false}: {card: BackpackCard; back?: boolean}) {
  const prompt = 'prompt' in card ? card.prompt : card.example
  const label = card.term + '. ' + (back ? prompt : card.meaning)
  if ('prompt' in card && !('series' in card)) {
    return <img className="wonder-card" src={riverArt(card,back)} alt={label} draggable={false}/>
  }
  const item = card.kind === 'Story item'
  return <span className="wonder-card engraved" data-side={back ? 'back' : 'front'}
    data-theme={item ? 'item' : 'series' in card ? card.series : 'detail'} role="img" aria-label={label}>
    <span className="wonder-inlay">
      <span className="wonder-scene">
        <img src={backpackCardImage(card.id)} draggable={false} alt=""/>
      </span>
      <span className="wonder-ribbon">Wonder Lab</span>
      <span className="wonder-caption">
        <span className="wonder-kicker">{back ? 'Try it in your story' : item ? 'Story item' : 'series' in card ? cardThemes[card.series] : card.kind}</span>
        <span className="wonder-title">{card.term}</span>
        <span className="wonder-rule" aria-hidden="true">✦</span>
        <span className="wonder-words">{back ? prompt : card.meaning}</span>
      </span>
    </span>
    <span className="wonder-gems" aria-hidden="true"><i/><i/><i/><i/></span>
  </span>
}
