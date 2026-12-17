'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { createLocalStoryVoice, type NarrationClip } from './local-story-voice';

type NarrationPhase = 'reading' | 'complete' | 'unavailable' | 'needs-play';
type NarrationState = { key: string; phase: NarrationPhase };
type NarrationPosition = NarrationState & { offset: number; clip?: NarrationClip };
type SpeechAttempt = { cancel: () => void };

function narrationLanguage(text: string) {
  const han = text.match(/\p{Script=Han}/gu)?.length ?? 0;
  const latin = text.match(/\p{Script=Latin}/gu)?.length ?? 0;
  return han > latin ? 'zh' : 'en';
}

function chooseLocalVoice(voices: SpeechSynthesisVoice[], language: 'zh' | 'en'): SpeechSynthesisVoice | undefined {
  const preferred = language === 'en' ? 'en-gb' : 'zh-hk';
  // Keep student text on the device. Voices listed by the browser may use a remote service.
  const matching = voices.filter(voice => voice.localService && voice.lang.toLowerCase().split(/[-_]/)[0] === language);
  return matching.find(voice => voice.lang.toLowerCase().replace('_', '-') === preferred)
    ?? matching.find(voice => voice.default) ?? matching[0];
}

export function useStoryNarration(cloud?: (key:string)=>Promise<HTMLAudioElement | null>) {
  const [state, setState] = useState<NarrationState | null>(null);
  const position = useRef<NarrationPosition | null>(null);
  const active = useRef<SpeechAttempt | null>(null);
  const local = useRef<ReturnType<typeof createLocalStoryVoice> | null>(null);

  const pause = useCallback(() => {
    const attempt = active.current;
    if (!attempt) return;
    active.current = null;
    attempt.cancel();
  }, []);

  const reset = useCallback(() => {
    pause();
    position.current = null;
    setState(null);
  }, [pause]);

  const read = useCallback((key: string, text: string, userStarted = false, voiceIndex = 0) => {
    const previous = position.current;
    if (previous?.key === key) {
      if (active.current || previous.phase === 'complete') return;
      if ((previous.phase === 'unavailable' || previous.phase === 'needs-play') && !userStarted) return;
    }
    pause();

    // Resume at the last word boundary when supported. If a browser omits boundary
    // events, resume by rereading the current caption rather than skipping text.
    const saved = previous?.key === key ? previous : null;
    const offset = saved?.offset ?? 0;
    const current: NarrationPosition = { key, offset, clip: saved?.clip, phase: 'reading' };
    position.current = current;
    const language = narrationLanguage(text);
    const update = (phase: NarrationPhase) => {
      current.phase = phase;
      setState({ key, phase });
    };

    function useEnglishFallback() {
      pause();
      if (language !== 'en') {
        update('unavailable');
        return;
      }
      try {
        const voice = local.current ??= createLocalStoryVoice();
        let stop: (() => NarrationClip | undefined) | undefined;
        const fallback: SpeechAttempt = { cancel: () => { current.clip = stop?.(); } };
        active.current = fallback;
        function finish(phase: NarrationPhase) {
          if (active.current !== fallback) return;
          pause();
          update(phase);
        }
        stop = voice.play(text.slice(current.offset), current.clip,
          () => finish('complete'),
          needsGesture => finish(needsGesture && !userStarted ? 'needs-play' : 'unavailable'),
          voiceIndex,
        );
      } catch {
        active.current = null;
        update('unavailable');
      }
    }

    update('reading');
    if(cloud){
      let audio: HTMLAudioElement | null = null;
      const job = {cancel(){if(audio){audio.onended=null;audio.onerror=null;audio.pause();}}};
      active.current=job;
      function fallback(){
        if(active.current!==job) return;
        pause();
        device();
      }
      cloud(key).then(clip=>{
        if(active.current!==job) return;
        if(!clip) return fallback();
        audio=clip;
        if(!saved || audio.ended) audio.currentTime=0;
        audio.onended=()=>{if(active.current===job){pause();update('complete');}};
        audio.onerror=fallback;
        audio.play().catch(fallback);
      }).catch(fallback);
      return;
    }
    device();
    function device(){
    const synth = window.speechSynthesis;
    if (!synth || !window.SpeechSynthesisUtterance || current.clip) {
      useEnglishFallback();
      return;
    }

    let timer: number | undefined;
    let utterance: SpeechSynthesisUtterance | undefined;
    const attempt: SpeechAttempt = { cancel() {
      cleanup();
      if (utterance) synth.cancel();
    } };
    active.current = attempt;

    function cleanup() {
      window.clearTimeout(timer);
      synth.removeEventListener('voiceschanged', voicesChanged);
    }

    function finish(phase: NarrationPhase) {
      if (active.current !== attempt) return;
      if (phase === 'complete') utterance = undefined;
      pause();
      update(phase);
    }

    function fallbackIfCurrent() {
      if (active.current === attempt) useEnglishFallback();
    }

    function speak(voice: SpeechSynthesisVoice) {
      cleanup();
      utterance = new SpeechSynthesisUtterance(text.slice(offset));
      utterance.voice = voice;
      utterance.lang = voice.lang;
      utterance.rate = voiceIndex ? 0.96 : 0.9;
      utterance.pitch = [1, 1.18, 0.88, 1.08, 0.95][voiceIndex % 5];
      utterance.onstart = () => {
        if (active.current !== attempt) return;
        window.clearTimeout(timer);
        timer = window.setTimeout(fallbackIfCurrent, Math.max(35_000, text.length * 340 + 5_000));
      };
      utterance.onboundary = event => {
        if (active.current === attempt && event.charIndex >= 0 && offset + event.charIndex < text.length) {
          current.offset = offset + event.charIndex;
        }
      };
      utterance.onend = () => finish('complete');
      utterance.onerror = event => {
        if (event.error === 'not-allowed' && !userStarted) finish('needs-play');
        else fallbackIfCurrent();
      };
      timer = window.setTimeout(fallbackIfCurrent, 4_000);
      try {
        synth.speak(utterance);
      } catch {
        fallbackIfCurrent();
      }
    }

    function voicesChanged() {
      if (active.current !== attempt || utterance) return;
      const voices = synth.getVoices();
      const matching = voices.filter(v => v.localService && v.lang.toLowerCase().startsWith(language));
      const voice = voiceIndex && matching.length ? matching[voiceIndex % matching.length] : chooseLocalVoice(voices, language);
      if (voice) speak(voice);
      else if (voices.length) useEnglishFallback();
    }

    voicesChanged();
    if (active.current === attempt && !utterance) {
      synth.addEventListener('voiceschanged', voicesChanged);
      timer = window.setTimeout(fallbackIfCurrent, 900);
    }
    }
  }, [pause, cloud]);

  useEffect(() => {
    window.speechSynthesis?.getVoices();
    return () => {
      pause();
      local.current?.close();
      local.current = null;
    };
  }, [pause]);

  return { state, read, pause, reset };
}
