/* eslint-disable @typescript-eslint/no-explicit-any */
import { Injectable, inject, PLATFORM_ID, signal } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { initializeApp, getApps, getApp } from 'firebase/app';
import { getFirestore, doc, getDoc, setDoc } from 'firebase/firestore';

export interface SubtitleChunk {
  text: string;
  timestamp: [number, number];
}

export interface CaptionLanguageOption {
  value: string;
  label: string;
  kind?: string;
}

export type CaptionStatus = 'idle' | 'loading' | 'loaded' | 'empty' | 'error';
export type CaptionSource = 'cache' | 'transcript' | 'timedtext' | 'uploaded' | 'none';

export interface CaptionFetchResult {
  languages: CaptionLanguageOption[];
  cues: SubtitleChunk[];
  source: CaptionSource;
  hasNativeTracks: boolean;
}

const FIREBASE_CONFIG = {
  projectId: 'gen-lang-client-0067105250',
  appId: '1:35706418:web:481ff8c94328eab1cc8e2b',
  apiKey: 'AIzaSyBKgDSCuLLD2ufZY8oimFb-AAfsUEpBSIE',
  authDomain: 'gen-lang-client-0067105250.firebaseapp.com',
  firestoreDatabaseId: 'ai-studio-dedd985e-31bc-4496-b13b-42816df13735',
  storageBucket: 'gen-lang-client-0067105250.firebasestorage.app',
  messagingSenderId: '35706418'
};

function isLegacyFakeChunks(chunks: SubtitleChunk[]): boolean {
  if (!Array.isArray(chunks) || chunks.length === 0) return false;
  const first = (chunks[0]?.text || '').trim();
  const second = (chunks[1]?.text || '').trim();
  if (first === '18,000?' && second === '1800.') return true;
  if (first.startsWith('...you as well. But of course, as always with games like this')) return true;
  return false;
}

@Injectable({
  providedIn: 'root'
})
export class SubtitleService {
  private platformId = inject(PLATFORM_ID);
  private isBrowser = isPlatformBrowser(this.platformId);

  // Signals for tracking real caption loading & playback state
  isLoadingModel = signal<boolean>(false);
  progressMessage = signal<string>('');
  subtitles = signal<SubtitleChunk[]>([]);
  availableLanguages = signal<CaptionLanguageOption[]>([]);
  captionStatus = signal<CaptionStatus>('idle');
  captionSource = signal<CaptionSource>('none');
  hasNativeTracks = signal<boolean>(false);

  // Kept for compatibility with watch template bindings
  liveSubtitleText = signal<string>('');
  isLiveListening = signal<boolean>(false);

  private db: any = null;
  private activeProcessingId: string | null = null;

  constructor() {
    if (this.isBrowser) {
      try {
        const app = getApps().length === 0 ? initializeApp(FIREBASE_CONFIG) : getApp();
        this.db = getFirestore(app, FIREBASE_CONFIG.firestoreDatabaseId);
      } catch (err) {
        console.warn('Firebase init in SubtitleService:', err);
      }
    }
  }

  /**
   * Checks local cache and Cloud Firestore for previously stored real subtitles.
   * Automatically ignores & clears legacy fabricated placeholder scripts.
   */
  async checkFirestoreSubtitles(videoId: string): Promise<SubtitleChunk[] | null> {
    if (!this.isBrowser || !videoId) return null;

    // 1. Instant localStorage check
    try {
      const local = localStorage.getItem(`voice_subs_${videoId}`);
      if (local) {
        const parsed = JSON.parse(local);
        if (Array.isArray(parsed) && parsed.length > 0) {
          if (isLegacyFakeChunks(parsed)) {
            localStorage.removeItem(`voice_subs_${videoId}`);
          } else {
            return parsed;
          }
        }
      }
    } catch {
      // ignore
    }

    // 2. Cloud Firestore check
    if (this.db) {
      try {
        const docRef = doc(this.db, 'subtitles', videoId);
        const docSnap = await getDoc(docRef);
        if (docSnap.exists()) {
          const data = docSnap.data();
          if (Array.isArray(data?.['chunks']) && data['chunks'].length > 0) {
            const chunks = data['chunks'] as SubtitleChunk[];
            if (isLegacyFakeChunks(chunks)) {
              return null;
            }
            try {
              localStorage.setItem(`voice_subs_${videoId}`, JSON.stringify(chunks));
            } catch {
              // ignore
            }
            return chunks;
          }
        }
      } catch (e) {
        console.warn('Firestore subtitle check note:', e);
      }
    }

    return null;
  }

  /**
   * Persists real subtitles (transcript, Vosk output, or uploaded SRT/VTT) to Firestore and localStorage.
   */
  async saveFirestoreSubtitles(videoId: string, chunks: SubtitleChunk[]): Promise<void> {
    if (!this.isBrowser || !videoId || chunks.length === 0) return;

    const clean = chunks.slice(0, 1500).filter(c => c.text && c.text.trim().length > 0);
    if (clean.length === 0) return;

    try {
      localStorage.setItem(`voice_subs_${videoId}`, JSON.stringify(clean));
    } catch {
      // ignore
    }

    if (this.db) {
      try {
        const docRef = doc(this.db, 'subtitles', videoId);
        await setDoc(
          docRef,
          {
            videoId,
            chunks: clean,
            createdAt: Date.now()
          },
          { merge: true }
        );
      } catch (e) {
        console.warn('Firestore subtitle save note:', e);
      }
    }
  }

  /**
   * Applies user-uploaded .srt/.vtt subtitles immediately and optionally caches them.
   */
  async setUploadedSubtitles(videoId: string, chunks: SubtitleChunk[], persist = true): Promise<void> {
    this.subtitles.set(chunks);
    this.captionStatus.set(chunks.length > 0 ? 'loaded' : 'empty');
    this.captionSource.set(chunks.length > 0 ? 'uploaded' : 'none');
    if (persist && videoId && chunks.length > 0) {
      await this.saveFirestoreSubtitles(videoId, chunks);
    }
  }

  /**
   * Fetches real captions only (never generates fabricated fallback dialogue):
   * 1. Local cache / Firestore (filtering out any legacy fake entries)
   * 2. Backend /api/youtube/captions (youtube-transcript + YouTube timedtext)
   */
  async loadRealSubtitles(videoId: string, lang = 'en', skipCache = false): Promise<CaptionFetchResult> {
    const empty: CaptionFetchResult = {
      languages: [],
      cues: [],
      source: 'none',
      hasNativeTracks: false
    };
    if (!this.isBrowser || !videoId) return empty;

    this.activeProcessingId = videoId;
    this.captionStatus.set('loading');
    this.isLoadingModel.set(true);
    this.progressMessage.set('Checking for captions...');

    try {
      // Step 1: Check cache first unless explicitly refreshing a different language
      if (!skipCache) {
        const cached = await this.checkFirestoreSubtitles(videoId);
        if (cached && cached.length > 0 && this.activeProcessingId === videoId) {
          this.subtitles.set(cached);
          this.captionStatus.set('loaded');
          this.captionSource.set('cache');
          // Fetch language metadata silently in background
          this.fetchLanguageMetadataInBackground(videoId, lang);
          return {
            languages: this.availableLanguages(),
            cues: cached,
            source: 'cache',
            hasNativeTracks: this.hasNativeTracks()
          };
        }
      }

      // Step 2: Fetch real server captions (youtube-transcript + timedtext XML/JSON3)
      const transRes = await fetch(`/api/youtube/captions?id=${encodeURIComponent(videoId)}&lang=${encodeURIComponent(lang)}`);
      if (!transRes.ok) {
        if (this.activeProcessingId === videoId) {
          this.subtitles.set([]);
          this.captionStatus.set('error');
          this.captionSource.set('none');
        }
        return empty;
      }

      const data = await transRes.json();
      if (this.activeProcessingId !== videoId) return empty;

      const langs: CaptionLanguageOption[] = Array.isArray(data?.languages) ? data.languages : [];
      this.availableLanguages.set(langs);
      this.hasNativeTracks.set(Boolean(data?.hasNativeTracks) || langs.length > 0);

      const cues: SubtitleChunk[] = Array.isArray(data?.cues)
        ? data.cues
            .filter((c: any) => c?.text && typeof c.start === 'number')
            .map((c: any) => ({
              text: String(c.text).trim(),
              timestamp: [c.start, typeof c.end === 'number' ? c.end : c.start + 2.8] as [number, number]
            }))
            .filter((c: SubtitleChunk) => c.text.length > 0)
        : [];

      if (cues.length > 0) {
        const src: CaptionSource = data?.source === 'timedtext' ? 'timedtext' : 'transcript';
        this.subtitles.set(cues);
        this.captionStatus.set('loaded');
        this.captionSource.set(src);
        await this.saveFirestoreSubtitles(videoId, cues);
        return {
          languages: langs,
          cues,
          source: src,
          hasNativeTracks: this.hasNativeTracks()
        };
      }

      this.subtitles.set([]);
      this.captionStatus.set('empty');
      this.captionSource.set('none');
      return {
        languages: langs,
        cues: [],
        source: 'none',
        hasNativeTracks: this.hasNativeTracks()
      };
    } catch (err) {
      console.warn('Real subtitle fetch error:', err);
      if (this.activeProcessingId === videoId) {
        this.subtitles.set([]);
        this.captionStatus.set('error');
        this.captionSource.set('none');
      }
      return empty;
    } finally {
      if (this.activeProcessingId === videoId) {
        this.isLoadingModel.set(false);
        this.progressMessage.set('');
      }
    }
  }

  private async fetchLanguageMetadataInBackground(videoId: string, lang: string): Promise<void> {
    try {
      const res = await fetch(`/api/youtube/captions?id=${encodeURIComponent(videoId)}&lang=${encodeURIComponent(lang)}`);
      if (!res.ok || this.activeProcessingId !== videoId) return;
      const data = await res.json();
      const langs: CaptionLanguageOption[] = Array.isArray(data?.languages) ? data.languages : [];
      if (langs.length > 0) {
        this.availableLanguages.set(langs);
        this.hasNativeTracks.set(true);
      }
    } catch {
      // silent background check
    }
  }

  clearSubtitles(): void {
    this.activeProcessingId = null;
    this.subtitles.set([]);
    this.availableLanguages.set([]);
    this.captionStatus.set('idle');
    this.captionSource.set('none');
    this.hasNativeTracks.set(false);
    this.liveSubtitleText.set('');
    this.isLiveListening.set(false);
    this.isLoadingModel.set(false);
    this.progressMessage.set('');
  }

  disconnectAudioStream(): void {
    this.isLiveListening.set(false);
    this.liveSubtitleText.set('');
  }
}
