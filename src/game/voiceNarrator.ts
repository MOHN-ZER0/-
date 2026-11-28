import type { AudioSettings, Language } from './types';

export interface VoiceNarratorState {
  supported: boolean;
  speaking: boolean;
  paused: boolean;
  activePageId: string | null;
}

export class ArabicNotebookNarrator {
  private speaking = false;
  private paused = false;
  private activePageId: string | null = null;
  private listeners = new Set<(state: VoiceNarratorState) => void>();

  public isSupported(): boolean {
    return (
      typeof window !== 'undefined' &&
      'speechSynthesis' in window &&
      typeof SpeechSynthesisUtterance !== 'undefined'
    );
  }

  public getState(): VoiceNarratorState {
    return {
      supported: this.isSupported(),
      speaking: this.speaking,
      paused: this.paused,
      activePageId: this.activePageId,
    };
  }

  public subscribe(fn: (state: VoiceNarratorState) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private emit(): void {
    const snap = this.getState();
    for (const fn of this.listeners) fn(snap);
  }

  private pickVoice(lang: Language): SpeechSynthesisVoice | null {
    if (!this.isSupported()) return null;
    try {
      const voices = window.speechSynthesis.getVoices();
      if (!voices.length) return null;
      if (lang === 'ar') {
        const arabicVoices = voices.filter((v) =>
          /^ar([-_]|$)/i.test(v.lang),
        );
        if (arabicVoices.length > 0) {
          const maleHint = arabicVoices.find((v) =>
            /male|naayf|tarik|maged|hamed|shakir|hamdan|basel|omar|zaid|majed/i.test(
              v.name,
            ),
          );
          return maleHint ?? arabicVoices[0];
        }
      }
      const enVoices = voices.filter((v) => /^en([-_]|$)/i.test(v.lang));
      const enMale = enVoices.find((v) =>
        /male|daniel|david|george|arthur|alex|ryan/i.test(v.name),
      );
      return enMale ?? enVoices[0] ?? voices[0] ?? null;
    } catch {
      return null;
    }
  }

  public speak(
    pageId: string,
    text: string,
    lang: Language,
    audio: AudioSettings,
  ): void {
    this.stop();
    if (!audio.notebookVoiceEnabled || audio.muted) return;
    if (!this.isSupported() || !text.trim()) return;

    try {
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = lang === 'ar' ? 'ar-SA' : 'en-US';
      const chosenVoice = this.pickVoice(lang);
      if (chosenVoice) {
        utter.voice = chosenVoice;
      }
      // Calm, slightly deeper masculine cadence
      utter.pitch = 0.86;
      utter.rate = Math.max(0.7, Math.min(1.4, audio.notebookVoiceSpeed || 0.95));
      utter.volume = Math.max(
        0,
        Math.min(1, audio.notebookVoiceVolume * audio.masterVolume),
      );

      this.activePageId = pageId;
      this.speaking = true;
      this.paused = false;
      this.emit();

      utter.onend = () => {
        if (this.activePageId === pageId) {
          this.speaking = false;
          this.paused = false;
          this.activePageId = null;
          this.emit();
        }
      };
      utter.onerror = () => {
        this.speaking = false;
        this.paused = false;
        this.activePageId = null;
        this.emit();
      };

      window.speechSynthesis.speak(utter);
    } catch {
      this.speaking = false;
      this.paused = false;
      this.activePageId = null;
      this.emit();
    }
  }

  public pauseOrResume(): void {
    if (!this.isSupported() || !this.speaking) return;
    try {
      if (this.paused) {
        window.speechSynthesis.resume();
        this.paused = false;
      } else {
        window.speechSynthesis.pause();
        this.paused = true;
      }
      this.emit();
    } catch {
      // ignore
    }
  }

  public stop(): void {
    if (this.isSupported()) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore
      }
    }
    const changed = this.speaking || this.paused || this.activePageId !== null;
    this.speaking = false;
    this.paused = false;
    this.activePageId = null;
    if (changed) this.emit();
  }
}
