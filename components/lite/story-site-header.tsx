import type { ReactNode } from 'react'
import { useVillageLanguage } from '@/hooks/use-village-language'
import { villageCopy } from '@/lib/village-copy'
import { Home } from 'lucide-react'
import { Logo } from './common'
import './story-site-header.css'

type StorySiteHeaderProps = {
  onHome: () => void
  leading?: ReactNode
  children?: ReactNode
  actions: ReactNode
  className?: string
}

export function StorySiteHeader({ onHome, leading, children, actions, className }: StorySiteHeaderProps) {
  const language = useVillageLanguage()
  const copy = villageCopy[language]
  return <header className={className ? `story-header ${className}` : 'story-header'} aria-label={copy.header}>
    <div className="header-left">
      <button type="button" className="header-brand" onClick={onHome} lang={language} aria-label={copy.homeLabel}><Logo white /></button>
      {!className?.includes('village-home-header') && <button type="button" className="header-back-button village-home-link" aria-label={copy.home} onClick={onHome}><Home size={18}/><span>{copy.home}</span></button>}
      {leading}
    </div>
    {children}
    <div className="header-user">{actions}</div>
  </header>
}
