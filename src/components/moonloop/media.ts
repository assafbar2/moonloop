import { useEffect, useRef, useState } from 'react';

type Listener = {
  lang: string;
  interimResults: boolean;
  start(): void;
  abort(): void;
  onresult: (event: { results: ArrayLike<{ isFinal: boolean; [index: number]: { transcript: string } }> }) => void;
  onerror: (event: { error: string }) => void;
  onend: () => void;
};
type SpeechWindow = Window & {
  SpeechRecognition?: new () => Listener;
  webkitSpeechRecognition?: new () => Listener;
};

export function useVoice(onCommand: (text: string) => void, report: (message: string) => void) {
  const active = useRef<Listener | null>(null);
  const [heard, setHeard] = useState<string | null>(null);
  const command = useRef(onCommand);
  useEffect(() => { command.current = onCommand; });
  useEffect(() => () => {
    const listener = active.current;
    active.current = null;
    listener?.abort();
  }, []);

  function cancel() {
    const listener = active.current;
    active.current = null;
    listener?.abort();
    setHeard(null);
  }

  function toggle() {
    if (active.current) return cancel();
    const browser = window as SpeechWindow;
    const Recognition = browser.SpeechRecognition ?? browser.webkitSpeechRecognition;
    if (!Recognition || !window.isSecureContext) {
      report('Voice input isn’t available here. Try keyboard dictation or type a rule.');
      return;
    }
    report('');
    try {
      const listener = new Recognition();
      active.current = listener;
      listener.lang = 'en-US';
      listener.interimResults = true;
      listener.onresult = event => {
        if (active.current !== listener) return;
        const results = Array.from(event.results);
        const text = results.map(result => result[0].transcript).join(' ').trim();
        setHeard(text);
        if (text && results.every(result => result.isFinal)) {
          cancel();
          command.current(text);
        }
      };
      listener.onerror = event => {
        if (active.current !== listener) return;
        cancel();
        report(event.error === 'not-allowed' || event.error === 'service-not-allowed'
          ? 'Microphone blocked. Allow voice access in your browser, or type instead.'
          : 'I couldn’t hear that. Try the mic again or type a rule.');
      };
      listener.onend = () => {
        if (active.current !== listener) return;
        active.current = null;
        setHeard(null);
        report('No words received. Tap the mic to try again.');
      };
      setHeard('');
      listener.start();
    } catch {
      cancel();
      report('Voice couldn’t start. Check your microphone or type instead.');
    }
  }
  return { heard, toggle, cancel };
}

export function useNarrator(phrase: string) {
  const [available, setAvailable] = useState(false);
  const [enabled, setEnabled] = useState(false);
  useEffect(() => {
    setAvailable('speechSynthesis' in window && 'SpeechSynthesisUtterance' in window);
  }, []);
  useEffect(() => {
    if (!enabled || !phrase) return;
    const utterance = new SpeechSynthesisUtterance(phrase);
    utterance.lang = 'en-US';
    window.speechSynthesis.speak(utterance);
    return () => window.speechSynthesis.cancel();
  }, [enabled, phrase]);
  return { available, enabled, setEnabled };
}

export function useChimes() {
  const audio = useRef<AudioContext | null>(null);
  const [sound, setSound] = useState(true);
  useEffect(() => () => { void audio.current?.close(); }, []);

  function unlock() {
    if (!window.AudioContext) return;
    try {
      const context = audio.current ??= new AudioContext();
      if (context.state !== 'running') void context.resume().catch(() => {
        if (audio.current === context) setSound(false);
      });
    } catch {
      setSound(false);
    }
  }

  useEffect(() => {
    if (!sound) return;
    if (!window.AudioContext) {
      setSound(false);
      return;
    }
    document.addEventListener('click', unlock, true);
    document.addEventListener('keydown', unlock, true);
    return () => {
      document.removeEventListener('click', unlock, true);
      document.removeEventListener('keydown', unlock, true);
    };
  }, [sound]);

  function play(notes: number[], length = .5, volume = .04) {
    const context = audio.current;
    if (!context || context.state === 'closed') return;
    notes.forEach((pitch, index) => {
      const tone = context.createOscillator();
      const gain = context.createGain();
      const at = context.currentTime + index * .12;
      tone.frequency.value = pitch;
      gain.gain.setValueAtTime(.0001, at);
      gain.gain.exponentialRampToValueAtTime(volume, at + .017);
      gain.gain.exponentialRampToValueAtTime(.0001, at + length);
      tone.connect(gain).connect(context.destination);
      tone.start(at);
      tone.stop(at + length);
    });
  }

  function toggle() {
    if (sound) {
      void audio.current?.close();
      audio.current = null;
      setSound(false);
    } else if (window.AudioContext) {
      setSound(true);
      unlock();
      play([440, 659, 880]);
    }
  }

  return { sound, toggle, play };
}
