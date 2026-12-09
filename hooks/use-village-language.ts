'use client'

import { useSyncExternalStore } from 'react'

export type VillageLanguage = 'en' | 'zh-Hant'

const key = 'cwrite-village-language'
const changed = 'cwrite:village-language'
let fallback: VillageLanguage = 'en'

function read(): VillageLanguage {
  try {
    const saved = window.localStorage.getItem(key)
    return saved === 'en' || saved === 'zh-Hant' ? saved : fallback
  }
  catch { return fallback }
}

function subscribe(notify: () => void) {
  window.addEventListener('storage', notify)
  window.addEventListener(changed, notify)
  return () => {
    window.removeEventListener('storage', notify)
    window.removeEventListener(changed, notify)
  }
}

export function setVillageLanguage(language: VillageLanguage) {
  fallback = language
  try { window.localStorage.setItem(key, language) } catch {}
  window.dispatchEvent(new Event(changed))
}

export function useVillageLanguage() {
  return useSyncExternalStore(subscribe, read, (): VillageLanguage => 'en')
}
