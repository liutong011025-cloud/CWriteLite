const assert = require('node:assert/strict')
const fs = require('node:fs')
const ts = require('typescript')
require.extensions['.ts'] = (module,path) => module._compile(ts.transpileModule(fs.readFileSync(path,'utf8'),{
  compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}
}).outputText,path)

const {addStageProp,blankDramaScene,stageProp,normalizeDrama,MAX_DRAMA_PROPS} = require('../lib/drama.ts')
const {storyItems,storyItemById} = require('../lib/story-items.ts')
const {backpackObjectImage,backpackCards,backpackCardImage,mazeCardPacks} = require('../lib/backpack-cards.ts')
const {arcadeCardPacks,arcadePhraseCards,riverArt} = require('../lib/arcade-cards.ts')
const {dramaComicSource,comicSourceHash} = require('../lib/drama-comic-source.ts')
const {renderDramaComic} = require('../lib/drama-comic-render.ts')

async function check() {
  assert.equal(new Set(backpackCards.map(card=>card.id)).size,backpackCards.length,'Duplicate collection ID')
  for (const card of backpackCards) {
    const art=backpackCardImage(card.id)
    assert.ok(fs.existsSync('public'+art),art)
    if ('prompt' in card && !('series' in card)) assert.ok(fs.existsSync('public'+riverArt(card,true)))
  }
  const levels=[arcadePhraseCards,...mazeCardPacks.map(pack=>pack.cards),...Object.values(arcadeCardPacks).flatMap(game=>game.levels)]
  for (const level of levels) {
    assert.ok(level.some(card=>card.kind==='Writing move'))
    assert.equal(level[1].kind,'Story item','The prop must match its in-game marker')
    for (const card of level) assert.ok(card.prompt && card.example && card.meaning,card.id)
  }
  assert.equal(storyItemById.size,storyItems.length)
  for(const card of storyItems){
    const path = backpackObjectImage(card.id)
    assert.ok(fs.existsSync('public'+path),path)
    assert.match(path,/\.(png|webp|jpe?g)$/i)
  }
  for(const legacyId of ['maze-lantern','maze-telescope','river-echo-shell','river-paper-boat']){
    assert.ok(storyItemById.has(legacyId),legacyId)
  }
  const scene = {...blankDramaScene('one'),backgroundImageUrl:'/adventure/world.webp'}
  const added = addStageProp(scene,'river-echo-shell')
  assert.equal(added.props.length,1)
  assert.equal(addStageProp(added,'river-echo-shell'),added)
  assert.equal(scene.props,undefined)
  const crowded = storyItems.reduce((s,card)=>addStageProp(s,card.id),scene)
  assert.equal(crowded.props.length,Math.min(MAX_DRAMA_PROPS,storyItems.length))
  const incoming = {...added,props:[
    ...added.props,added.props[0],stageProp('unknown',25,25),stageProp('../../image.png',20,20),
    {cardId:'river-paper-boat',x:NaN,y:-20,size:53},
  ]}
  const saved = normalizeDrama({scenes:[incoming],activeScene:0,mode:'tableau'},[],storyItemById).scenes[0]
  assert.equal(saved.props.length,2)
  assert.deepEqual(saved.props[1],{cardId:'river-paper-boat',size:38,y:19,x:50})
  const source = scene=>dramaComicSource({title:'The Magic River',canvas:{drama:{scenes:[scene]}},characterSnapshots:[]})
  assert.notEqual(comicSourceHash(source(scene)),comicSourceHash(source(saved)))
  assert.equal(comicSourceHash(source(scene)),comicSourceHash(source({...scene,props:[]})))
  const [plain,withProps] = await Promise.all([renderDramaComic(source(scene)),renderDramaComic(source(saved))])
  assert.ok(!plain.equals(withProps))
  console.log('Passed: '+storyItems.length+' backpack items, legacy IDs, stage limits, save validation and comic export.')
}
check().catch(error=>{console.error(error);process.exitCode=1})
