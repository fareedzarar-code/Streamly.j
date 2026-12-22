/* eslint-disable @typescript-eslint/no-explicit-any */
import { Injectable, inject, PLATFORM_ID, signal } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { initializeApp, getApps, getApp } from 'firebase/app';
import { getFirestore, doc, getDoc, setDoc } from 'firebase/firestore';

export interface SubtitleChunk {
  text: string;
  timestamp: [number, number];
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
export class VoskSubtitleService {
  private platformId = inject(PLATFORM_ID);
  private isBrowser = isPlatformBrowser(this.platformId);

  // Core Angular Signals
  isLoadingModel = signal<boolean>(false);
  streamingText = signal<string>('');
  finalSubtitlesArray = signal<SubtitleChunk[]>([]);
  progressMessage = signal<string>('');
  isListening = signal<boolean>(false);
  isTabCapturing = signal<boolean>(false);
  captureError = signal<string | null>(null);

  private db: any = null;
  private voskModel: any = null;
  private recognizer: any = null;
  private audioCtx: AudioContext | null = null;
  private scriptProcessor: ScriptProcessorNode | null = null;
  private displayStream: MediaStream | null = null;
  private displaySourceNode: MediaStreamAudioSourceNode | null = null;
  private activeVideoElement: HTMLVideoElement | null = null;
  private currentVideoId: string | null = null;
  private currentSampleRate = 16000;
  private sourceNodeMap = new WeakMap<HTMLVideoElement, MediaElementAudioSourceNode>();
  private lastChunkTime = 0;

  constructor() {
    if (this.isBrowser) {
      try {
        const app = getApps().length === 0 ? initializeApp(FIREBASE_CONFIG) : getApp();
        this.db = getFirestore(app, FIREBASE_CONFIG.firestoreDatabaseId);
      } catch (err) {
        console.warn('VoskSubtitleService: Firestore init note:', err);
      }
    }
  }

  /**
   * Parses .srt or .vtt subtitle files into timestamped SubtitleChunk entries.
   */
  parseSubtitleFile(content: string): SubtitleChunk[] {
    if (!content || !content.trim()) return [];
    const normalized = content.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
    const blocks = normalized.split(/\n{2,}/);
    const chunks: SubtitleChunk[] = [];

    const parseTime = (raw: string): number | null => {
      const clean = raw.trim().replace(',', '.');
      const parts = clean.split(':').map(Number);
      if (parts.some(n => Number.isNaN(n))) return null;
      if (parts.length === 3) {
        return parts[0] * 3600 + parts[1] * 60 + parts[2];
      }
      if (parts.length === 2) {
        return parts[0] * 60 + parts[1];
      }
      return null;
    };

    for (const block of blocks) {
      const lines = block.split('\n').map(l => l.trim()).filter(Boolean);
      if (lines.length === 0) continue;
      if (lines[0].toUpperCase().startsWith('WEBVTT') || lines[0].toUpperCase().startsWith('NOTE')) {
        continue;
      }

      const timeLineIdx = lines.findIndex(l => l.includes('-->'));
      if (timeLineIdx === -1) continue;

      const timeLine = lines[timeLineIdx];
      const [rawStart, rawEndPart] = timeLine.split('-->');
      if (!rawStart || !rawEndPart) continue;

      const rawEnd = rawEndPart.trim().split(/\s+/)[0];
      const start = parseTime(rawStart);
      const end = parseTime(rawEnd);
      if (start === null || end === null || end <= start) continue;

      const textLines = lines.slice(timeLineIdx + 1);
      const text = textLines
        .join(' ')
        .replace(/<[^>]+>/g, '')
        .replace(/\s+/g, ' ')
        .trim();

      if (text) {
        chunks.push({
          text,
          timestamp: [+start.toFixed(2), +end.toFixed(2)]
        });
      }
    }

    return chunks.sort((a, b) => a.timestamp[0] - b.timestamp[0]);
  }

  /**
   * Checks Firestore for pre-existing real subtitles for a given video ID.
   */
  async checkFirestoreSubtitles(videoId: string): Promise<SubtitleChunk[] | null> {
    if (!this.isBrowser || !this.db || !videoId) return null;

    try {
      const docRef = doc(this.db, 'subtitles', videoId);
      const snap = await getDoc(docRef);
      if (snap.exists()) {
        const data = snap.data();
        if (Array.isArray(data?.['chunks']) && data['chunks'].length > 0) {
          const loaded: SubtitleChunk[] = data['chunks']
            .map((c: any) => ({
              text: String(c.text || '').trim(),
              timestamp: [
                typeof c.timestamp?.[0] === 'number' ? c.timestamp[0] : 0,
                typeof c.timestamp?.[1] === 'number' ? c.timestamp[1] : 3
              ] as [number, number]
            }))
            .filter((c: SubtitleChunk) => c.text.length > 0);
          if (loaded.length > 0 && !isLegacyFakeChunks(loaded)) {
            return loaded;
          }
        }
      }
    } catch (e) {
      console.warn('Firestore subtitle check note:', e);
    }
    return null;
  }

  /**
   * Saves compiled real subtitle timestamp array to Firestore and localStorage.
   */
  async saveFirestoreSubtitles(videoId: string, chunks: SubtitleChunk[]): Promise<void> {
    if (!this.isBrowser || !videoId || chunks.length === 0) return;

    const sanitized = chunks
      .slice(0, 1500)
      .filter(c => c.text && c.text.trim().length > 0);
    if (sanitized.length === 0) return;

    try {
      localStorage.setItem(`voice_subs_${videoId}`, JSON.stringify(sanitized));
    } catch {
      // ignore storage quota
    }

    if (!this.db) return;
    try {
      const docRef = doc(this.db, 'subtitles', videoId);
      await setDoc(
        docRef,
        {
          videoId,
          chunks: sanitized,
          createdAt: Date.now()
        },
        { merge: true }
      );
    } catch (e) {
      console.warn('Firestore subtitle save note:', e);
    }
  }

  /**
   * Initializes or reuses the Vosk WebAssembly / WebWorker model inside browser cache.
   */
  async getOrInitVoskModel(): Promise<any> {
    if (!this.isBrowser) return null;
    if (this.voskModel) return this.voskModel;

    this.isLoadingModel.set(true);
    this.progressMessage.set('Loading speech recognition model (~40 MB, cached after first use)...');
    this.captureError.set(null);

    try {
      const { createModel } = await import('vosk-browser');
      const modelUrl = '/api/vosk-model';
      this.voskModel = await createModel(modelUrl);
      this.progressMessage.set('Live speech model ready');
      return this.voskModel;
    } catch (err) {
      console.warn('Failed to load Vosk model from /api/vosk-model, trying direct fallback:', err);
      try {
        const { createModel } = await import('vosk-browser');
        const fallbackUrl = 'https://alphacephei.com/vosk/models/vosk-model-small-en-us-0.15.tar.gz';
        this.voskModel = await createModel(fallbackUrl);
        return this.voskModel;
      } catch (fallbackErr) {
        console.warn('Vosk direct model load failed:', fallbackErr);
        this.captureError.set('Speech model could not be downloaded in this browser.');
        return null;
      }
    } finally {
      this.isLoadingModel.set(false);
      this.progressMessage.set('');
    }
  }

  /**
   * Starts real-time tab-audio capture via getDisplayMedia and streams PCM audio into Vosk.
   * Works for cross-origin YouTube embeds when the viewer shares the browser tab with audio enabled.
   */
  async startTabAudioTranscription(
    videoId: string,
    getCurrentTime?: () => number
  ): Promise<boolean> {
    if (!this.isBrowser) return false;
    this.captureError.set(null);

    if (!navigator.mediaDevices?.getDisplayMedia) {
      this.captureError.set('Tab audio capture is not supported in this browser. Try Chrome or Edge, or upload an .srt/.vtt file.');
      return false;
    }

    this.stopTabAudioTranscription(false);
    this.currentVideoId = videoId;
    this.streamingText.set('');

    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getDisplayMedia({
        video: true,
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false
        } as any
      });
    } catch (err: any) {
      if (err?.name === 'NotAllowedError') {
        this.captureError.set('Tab audio sharing was canceled.');
      } else {
        this.captureError.set('Could not start tab audio capture.');
      }
      return false;
    }

    // Stop the video track immediately — we only need the audio track
    stream.getVideoTracks().forEach(t => {
      try { t.stop(); } catch { /* ignore */ }
    });

    const audioTracks = stream.getAudioTracks();
    if (audioTracks.length === 0) {
      stream.getTracks().forEach(t => t.stop());
      this.captureError.set('No audio track shared. Select this tab and check "Share tab audio".');
      return false;
    }

    this.displayStream = stream;

    audioTracks[0].addEventListener('ended', () => {
      this.stopTabAudioTranscription(true);
    });

    const model = await this.getOrInitVoskModel();
    if (!model) {
      this.stopTabAudioTranscription(false);
      return false;
    }

    try {
      const AudioCtxClass = window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioCtxClass) {
        this.captureError.set('Web Audio API is not supported in this browser.');
        this.stopTabAudioTranscription(false);
        return false;
      }

      if (!this.audioCtx || this.audioCtx.state === 'closed') {
        this.audioCtx = new AudioCtxClass();
      }
      if (this.audioCtx.state === 'suspended') {
        await this.audioCtx.resume();
      }

      this.currentSampleRate = this.audioCtx.sampleRate || 16000;
      this.setupRecognizer(model, () => getCurrentTime ? getCurrentTime() : this.lastChunkTime + 2.5);

      this.displaySourceNode = this.audioCtx.createMediaStreamSource(stream);
      this.scriptProcessor = this.audioCtx.createScriptProcessor(4096, 1, 1);

      this.scriptProcessor.onaudioprocess = (event: AudioProcessingEvent) => {
        if (!this.recognizer || !this.isTabCapturing()) return;
        const input = event.inputBuffer.getChannelData(0);
        try {
          this.recognizer.acceptWaveformFloat(input, this.currentSampleRate);
        } catch {
          // ignore transient buffer errors
        }
      };

      // Route to a silent gain node so we don't double-play the tab audio back to speakers
      const muteGain = this.audioCtx.createGain();
      muteGain.gain.value = 0;

      this.displaySourceNode.connect(this.scriptProcessor);
      this.scriptProcessor.connect(muteGain);
      muteGain.connect(this.audioCtx.destination);

      this.isTabCapturing.set(true);
      this.isListening.set(true);
      return true;
    } catch (err) {
      console.warn('Tab audio Vosk pipeline error:', err);
      this.captureError.set('Failed to attach live speech recognizer.');
      this.stopTabAudioTranscription(false);
      return false;
    }
  }

  /**
   * Stops live tab-audio capture and optionally saves captured real captions to Firestore.
   */
  stopTabAudioTranscription(saveToCache = true): void {
    const hadChunks = this.finalSubtitlesArray().length > 0;
    const vid = this.currentVideoId;

    this.isTabCapturing.set(false);
    this.isListening.set(false);
    this.streamingText.set('');

    if (this.scriptProcessor) {
      try {
        this.scriptProcessor.onaudioprocess = null;
        this.scriptProcessor.disconnect();
      } catch { /* ignore */ }
      this.scriptProcessor = null;
    }

    if (this.displaySourceNode) {
      try { this.displaySourceNode.disconnect(); } catch { /* ignore */ }
      this.displaySourceNode = null;
    }

    if (this.displayStream) {
      this.displayStream.getTracks().forEach(t => {
        try { t.stop(); } catch { /* ignore */ }
      });
      this.displayStream = null;
    }

    if (this.recognizer) {
      try { this.recognizer.remove(); } catch { /* ignore */ }
      this.recognizer = null;
    }

    if (saveToCache && vid && hadChunks) {
      this.saveFirestoreSubtitles(vid, this.finalSubtitlesArray());
    }
  }

  /**
   * Connects an HTML5 <video> element directly to Vosk for uploaded / same-origin videos.
   */
  async connectVideoElement(videoEl: HTMLVideoElement, videoId: string): Promise<void> {
    if (!this.isBrowser || !videoEl) return;

    this.currentVideoId = videoId;
    this.activeVideoElement = videoEl;
    this.captureError.set(null);

    const cached = await this.checkFirestoreSubtitles(videoId);
    if (cached && cached.length > 0) {
      this.finalSubtitlesArray.set(cached);
      this.streamingText.set('');
      return;
    }

    const model = await this.getOrInitVoskModel();
    if (!model) return;

    try {
      const AudioCtxClass = window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioCtxClass) return;

      if (!this.audioCtx || this.audioCtx.state === 'closed') {
        this.audioCtx = new AudioCtxClass();
      }
      if (this.audioCtx.state === 'suspended') {
        await this.audioCtx.resume();
      }

      this.currentSampleRate = this.audioCtx.sampleRate || 16000;
      this.setupRecognizer(model, () => this.activeVideoElement?.currentTime || this.lastChunkTime + 2.5);

      let sourceNode = this.sourceNodeMap.get(videoEl);
      if (!sourceNode) {
        sourceNode = this.audioCtx.createMediaElementSource(videoEl);
        this.sourceNodeMap.set(videoEl, sourceNode);
      }

      sourceNode.connect(this.audioCtx.destination);

      if (this.scriptProcessor) {
        try { this.scriptProcessor.disconnect(); } catch { /* ignore */ }
      }

      this.scriptProcessor = this.audioCtx.createScriptProcessor(4096, 1, 1);
      this.scriptProcessor.onaudioprocess = (event: AudioProcessingEvent) => {
        if (!this.recognizer || !this.activeVideoElement || this.activeVideoElement.paused) return;
        const input = event.inputBuffer.getChannelData(0);
        try {
          this.recognizer.acceptWaveformFloat(input, this.currentSampleRate);
        } catch {
          // ignore
        }
      };

      const muteGain = this.audioCtx.createGain();
      muteGain.gain.value = 0;

      sourceNode.connect(this.scriptProcessor);
      this.scriptProcessor.connect(muteGain);
      muteGain.connect(this.audioCtx.destination);

      this.isListening.set(true);

      videoEl.onended = () => {
        const chunks = this.finalSubtitlesArray();
        if (this.currentVideoId && chunks.length > 0) {
          this.saveFirestoreSubtitles(this.currentVideoId, chunks);
        }
      };
    } catch (err) {
      console.warn('Vosk HTML5 video audio stream setup note:', err);
    }
  }

  private setupRecognizer(model: any, getCurrentTime: () => number): void {
    if (this.recognizer) {
      try { this.recognizer.remove(); } catch { /* ignore */ }
      this.recognizer = null;
    }

    this.recognizer = new model.KaldiRecognizer(this.currentSampleRate);
    if (this.recognizer.setWords) {
      this.recognizer.setWords(true);
    }

    this.recognizer.on('partialresult', (message: any) => {
      const partial = message?.result?.partial?.trim();
      if (partial) {
        this.streamingText.set(partial);
      }
    });

    this.recognizer.on('result', (message: any) => {
      const text = message?.result?.text?.trim();
      if (!text) return;
      this.streamingText.set('');
      const curTime = getCurrentTime();
      const wordCount = text.split(/\s+/).length;
      const estimatedDuration = Math.max(1.4, Math.min(5.5, wordCount * 0.38));
      const startTime = Math.max(0, +(curTime - estimatedDuration).toFixed(2));
      const endTime = +curTime.toFixed(2);
      this.finalSubtitlesArray.update(arr => [...arr, { text, timestamp: [startTime, endTime] }]);
      this.lastChunkTime = endTime;
    });
  }

  /**
   * Safely disconnects all active audio streams and releases resources.
   */
  disconnectAudioStream(): void {
    this.stopTabAudioTranscription(false);
    this.activeVideoElement = null;
  }
}
