export type NarrationClip = { audio: AudioBuffer; seconds: number };

type VoiceReply =
  | { id: number; samples: Int16Array; sampleRate: number }
  | { id: number; error: string };

export function createLocalStoryVoice() {
  const context = new AudioContext();
  let worker: Worker | undefined;
  let sequence = 0;

  function play(
    text: string,
    clip: NarrationClip | undefined,
    onEnd: () => void,
    onError: (needsGesture: boolean) => void,
    voiceIndex: number,
  ) {
    let current = clip;
    let source: AudioBufferSourceNode | undefined;
    let startedAt = 0;
    let stopped = false;
    let cancelRequest = () => {};
    let timer = window.setTimeout(() => onError(context.state === 'suspended'), 2_500);
    const ready = context.state === 'running' ? Promise.resolve() : context.resume();

    function start(audio: AudioBuffer) {
      if (stopped) return;
      window.clearTimeout(timer);
      const seconds = current?.seconds ?? 0;
      if (seconds >= audio.duration) {
        onEnd();
        return;
      }
      current = { audio, seconds };
      source = context.createBufferSource();
      source.buffer = audio;
      source.playbackRate.value = [0.96, 1.09, 0.91, 1.04, 1][voiceIndex % 5];
      source.connect(context.destination);
      source.onended = onEnd;
      startedAt = context.currentTime;
      source.start(0, seconds);
    }

    function prepare() {
      if (stopped) return;
      window.clearTimeout(timer);
      timer = window.setTimeout(() => onError(false), 12_000);
      if (current) {
        start(current.audio);
        return;
      }

      const engine = worker ??= new Worker('/story-narration/voice-worker.mjs', { type: 'module' });
      const id = ++sequence;
      function handleMessage(event: MessageEvent<VoiceReply>) {
        if (stopped || event.data.id !== id) return;
        cancelRequest();
        if ('error' in event.data || !event.data.samples.length) {
          onError(false);
          return;
        }
        const { samples, sampleRate } = event.data;
        try {
          const audio = context.createBuffer(1, samples.length, sampleRate);
          const channel = audio.getChannelData(0);
          for (let i = 0; i < samples.length; i++) channel[i] = samples[i] / 32768;
          start(audio);
        } catch {
          onError(false);
        }
      }
      function handleError() {
        cancelRequest();
        engine.terminate();
        if (worker === engine) worker = undefined;
        onError(false);
      }
      engine.addEventListener('message', handleMessage);
      engine.addEventListener('error', handleError);
      cancelRequest = () => {
        engine.removeEventListener('message', handleMessage);
        engine.removeEventListener('error', handleError);
      };
      engine.postMessage({ id, text });
    }

    ready.then(prepare).catch(() => { if (!stopped) onError(context.state === 'suspended'); });

    return () => {
      stopped = true;
      window.clearTimeout(timer);
      cancelRequest();
      if (source && current) {
        source.onended = null;
        source.stop();
        source.disconnect();
        current.seconds = Math.min(current.audio.duration, current.seconds + (context.currentTime - startedAt) * source.playbackRate.value);
      }
      return current;
    };
  }

  return { play, close() {
    worker?.terminate();
    void context.close().catch(() => {});
  } };
}
