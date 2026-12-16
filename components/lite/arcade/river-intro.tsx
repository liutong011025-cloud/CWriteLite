import {ArrowLeft, ArrowRight, ArrowUp, ArrowDown, Hand, Play} from 'lucide-react'

export function RiverIntro({play,back,started}: {play: () => void; back: () => void; started: boolean}) {
  return <section className="river-intro">
    <div className="scenery" aria-hidden="true">
      <img className="jump" src="/idea-playground/river/cover.webp" fetchPriority="high" alt="" draggable="false"/>
      <div className="motes">{[[8,26],[38,21],[46,35],[50,68],[17,75],[58,16],[95,57],[32,83],[13,49],[90,25]].map(([x,y],i)=>
        <i key={i} style={{left:x+'%',top:y+'%',animationDelay:-i*.87+'s',animationDuration:5+i%4+'s'}}/>)}</div>
    </div>
    <button className="river-dark back-lab" aria-label="Back to Wonder Lab" onClick={back}><ArrowLeft strokeWidth={3}/>Wonder Lab</button>
    <section className="mission">
      <h1><img draggable="false" src="/idea-playground/river/wordmark.webp" fetchPriority="high" alt="What If? River Crossing"/></h1>
      <p>Help Cagent hop from log to log.<br/>Collect <strong>3 cards</strong> to open the gate!</p>
      <div className="keys"><span className="key-set" aria-label="Arrow keys">
        {[ArrowLeft,ArrowUp,ArrowDown,ArrowRight].map((Icon,i)=><kbd key={i}><Icon strokeWidth={3}/></kbd>)}</span>
        <span>Use the arrow keys to move</span>
      </div>
      <div className="swipe"><span aria-hidden="true"><Hand/><ArrowUp/></span>Swipe in the direction you want to go</div>
      <button className="gold begin" onClick={play}><Play size={28} strokeWidth={2.5} fill="currentColor"/>{started?'Resume':'Start'}</button>
    </section>
  </section>
}
