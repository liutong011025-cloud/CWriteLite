'use client'

import { useEffect, useRef, useState } from 'react'
import { Check, ChevronDown, Globe2, LogOut, MessageCircle, UserRound, Volume2, VolumeX } from 'lucide-react'
import { prepareIdeaPlaygroundSound } from '@/hooks/use-idea-playground-sound'
import { setVillageLanguage, useVillageLanguage, type VillageLanguage } from '@/hooks/use-village-language'
import { villageCopy } from '@/lib/village-copy'
import { ScrollVillage } from './scroll-village'
import './student-home.css'

type StudentHomeProps = {
  onGarden: () => void
  onWriting: () => void
  onLibrary: () => void
  onMailbox: () => void
  onPlayground: () => void
  onBackpack: () => void
  onLogout?: () => void | Promise<void>
  username?: string
}

const MUSIC = '/yoshiyuki_tatsuya-pixel-hearts-foreverwav-427383.mp3'

export default function StudentHome({ onGarden, onWriting, onLibrary, onMailbox, onPlayground, onBackpack, onLogout, username }: StudentHomeProps) {
  const audio = useRef<HTMLAudioElement | null>(null)
  const mutedRef = useRef(true)
  const [muted, setMuted] = useState(true)
  const [openMenu, setOpenMenu] = useState<'language' | 'account' | null>(null)
  const menus = useRef<HTMLDivElement>(null)
  const languageButton = useRef<HTMLButtonElement>(null)
  const accountButton = useRef<HTMLButtonElement>(null)
  const language = useVillageLanguage()
  const copy = villageCopy[language]
  useEffect(() => {
    if (!openMenu) return
    const closeOutside = (event: PointerEvent) => {
      if (event.target instanceof Node && !menus.current?.contains(event.target)) setOpenMenu(null)
    }
    document.addEventListener('pointerdown', closeOutside)
    return () => document.removeEventListener('pointerdown', closeOutside)
  }, [openMenu])

  const openPlayground = () => {
    prepareIdeaPlaygroundSound()
    onPlayground()
  }
  const destinations = {
    lab: openPlayground,
    camp: onBackpack,
    writing: onWriting,
    bookshelf: onLibrary,
    farm: onGarden,
  }

  useEffect(() => {
    const player = new Audio(MUSIC)
    player.loop = true
    player.volume = 0.3
    audio.current = player
    let savedMuted = false
    try { savedMuted = localStorage.getItem('cwrite-home-muted') === 'true' } catch {}
    mutedRef.current = savedMuted
    setMuted(savedMuted)
    const play = () => { if (!mutedRef.current) void player.play().catch(() => {}) }
    play()
    window.addEventListener('pointerdown', play, { once: true })
    window.addEventListener('keydown', play, { once: true })
    return () => {
      window.removeEventListener('pointerdown', play)
      window.removeEventListener('keydown', play)
      player.pause()
      audio.current = null
    }
  }, [])

  const toggleMusic = () => {
    const next = !mutedRef.current
    mutedRef.current = next
    setMuted(next)
    try { localStorage.setItem('cwrite-home-muted', String(next)) } catch {}
    if (next) audio.current?.pause()
    else void audio.current?.play().catch(() => {})
  }

  const musicLabel = muted ? copy.musicOn : copy.musicOff
  const languageChoices: readonly [VillageLanguage, string][] = [['en', 'English'], ['zh-Hant', '繁體中文']]
  const chooseLanguage = (choice: VillageLanguage) => {
    setVillageLanguage(choice)
    setOpenMenu(null)
    languageButton.current?.focus()
  }

  return <div className="student-home" lang={language}>
    <ScrollVillage onVisit={place => destinations[place]()} controls={
      <div className="student-home-tools" ref={menus} onKeyDown={event => {
        if (event.key !== 'Escape' || !openMenu) return
        event.stopPropagation()
        const toggle = openMenu === 'language' ? languageButton : accountButton
        toggle.current?.focus()
        setOpenMenu(null)
      }}>
        <button type="button" className="village-tool-button" onClick={() => { setOpenMenu(null); toggleMusic() }}
          aria-label={musicLabel} title={musicLabel}>
          {muted ? <VolumeX size={18} aria-hidden="true" /> : <Volume2 size={18} aria-hidden="true" />}
        </button>
        <div className="student-home-menu-anchor" onBlur={event => {
          if (!event.currentTarget.contains(event.relatedTarget)) setOpenMenu(current => current === 'language' ? null : current)
        }}>
          <button ref={languageButton} type="button" className="village-tool-button" aria-label={copy.language}
            title={copy.language} aria-expanded={openMenu === 'language'} aria-controls="village-language-options"
            onClick={() => setOpenMenu(current => current === 'language' ? null : 'language')}>
            <Globe2 size={18} aria-hidden="true" />
          </button>
          {openMenu === 'language' && <div className="student-home-menu student-home-language" id="village-language-options">
            {languageChoices.map(([choice, label]) => <button key={choice} type="button" lang={choice}
              aria-pressed={language === choice} onClick={() => chooseLanguage(choice)}>
              <span>{label}</span>{language === choice && <Check size={15} aria-hidden="true" />}
            </button>)}
          </div>}
        </div>
        <div className="student-home-menu-anchor" onBlur={event => {
          if (!event.currentTarget.contains(event.relatedTarget)) setOpenMenu(current => current === 'account' ? null : current)
          }}>
          <button ref={accountButton} type="button" className="village-tool-button village-account-toggle"
            onClick={() => setOpenMenu(current => current === 'account' ? null : 'account')}
            aria-label={copy.account} title={copy.account} aria-expanded={openMenu === 'account'} aria-controls="village-account-options">
            <UserRound size={18} aria-hidden="true" />
            {username && <span className="student-home-username">{username}</span>}
            <ChevronDown size={12} aria-hidden="true" />
          </button>
          {openMenu === 'account' && <div className="student-home-menu" id="village-account-options">
            <button type="button" onClick={() => { setOpenMenu(null); onMailbox() }}><MessageCircle size={16} aria-hidden="true" /> {copy.feedback}</button>
            {onLogout
              ? <button type="button" onClick={() => { setOpenMenu(null); void onLogout() }}><LogOut size={16} aria-hidden="true" /> {copy.signOut}</button>
              : <a href="/"><UserRound size={16} aria-hidden="true" /> {copy.openAccount}</a>}
          </div>}
        </div>
      </div>
    } />

  </div>
}
