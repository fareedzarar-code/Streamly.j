/* eslint-disable @typescript-eslint/no-explicit-any */
import { Injectable, inject, signal, computed } from '@angular/core';
import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getAuth,
  getRedirectResult,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  signOut as firebaseSignOut,
  User,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';
import { FirebaseService } from './firebase.service';

export const YOUTUBE_SCOPES = [
  'https://www.googleapis.com/auth/youtube.upload',
  'https://www.googleapis.com/auth/youtube.force-ssl',
];

const ENTRY_MODE_KEY = 'streamly_entry_mode';

export type EntryMode = 'pending' | 'google' | 'guest';

export interface ConnectedYouTubeChannel {
  id: string;
  title: string;
  handle: string;
  avatar: string;
  subscriberCount: number;
  videoCount: number;
  viewCount?: number;
}

export interface YouTubeUploadParams {
  file: File;
  title: string;
  description: string;
  tags?: string[];
  privacyStatus: 'public' | 'unlisted' | 'private';
  categoryId?: string;
  madeForKids?: boolean;
  thumbnailFile?: File | null;
}

export interface SignInOptions {
  forceConsent?: boolean;
  switchAccount?: boolean;
}

@Injectable({ providedIn: 'root' })
export class YoutubeAuthService {
  private fb = inject(FirebaseService);

  // In-memory OAuth access token ONLY (never stored in localStorage/sessionStorage)
  private cachedAccessToken: string | null = null;
  private isSigningInFlag = false;
  private auth: ReturnType<typeof getAuth> | null = null;

  isCheckingAuth = signal(true);
  isConnected = signal(false);
  isVerifyingChannel = signal(false);
  isSigningIn = signal(false);
  authError = signal<string | null>(null);
  connectionWarning = signal<string | null>(null);
  hasUploadPermission = signal<boolean>(true);
  hasManagePermission = signal<boolean>(true);
  user = signal<User | null>(null);
  ytChannel = signal<ConnectedYouTubeChannel | null>(null);

  // Entry gate state: first popup lets user pick Sign in with Google or Continue as Guest
  entryMode = signal<EntryMode>(this.readSavedEntryMode());
  showAuthGate = signal(false);

  // True when Firebase remembers the signed-in Google account after reload, waiting for 1-click token refresh
  sessionPaused = computed(() => !this.isConnected() && !!this.user());
  isGuest = computed(() => !this.isConnected() && this.entryMode() === 'guest');

  constructor() {
    if (typeof window !== 'undefined') {
      // Decide whether to show welcome auth gate right on first load
      if (this.entryMode() === 'pending') {
        this.showAuthGate.set(true);
      }
      this.initAuth();
    } else {
      this.isCheckingAuth.set(false);
    }
  }

  private readSavedEntryMode(): EntryMode {
    if (typeof window === 'undefined' || !window.localStorage) return 'pending';
    try {
      const val = localStorage.getItem(ENTRY_MODE_KEY);
      if (val === 'google' || val === 'guest') return val;
    } catch { /* ignore */ }
    return 'pending';
  }

  private saveEntryMode(mode: EntryMode) {
    this.entryMode.set(mode);
    if (typeof window !== 'undefined' && window.localStorage) {
      try {
        if (mode === 'pending') localStorage.removeItem(ENTRY_MODE_KEY);
        else localStorage.setItem(ENTRY_MODE_KEY, mode);
      } catch { /* ignore */ }
    }
  }

  private buildProvider(options?: SignInOptions): GoogleAuthProvider {
    const provider = new GoogleAuthProvider();
    for (const scope of YOUTUBE_SCOPES) {
      provider.addScope(scope);
    }
    const params: Record<string, string> = {
      include_granted_scopes: 'true',
    };
    const knownEmail = this.user()?.email || '';
    if (options?.switchAccount) {
      params['prompt'] = 'select_account';
    } else if (options?.forceConsent) {
      params['prompt'] = 'consent';
      if (knownEmail) params['login_hint'] = knownEmail;
    } else if (knownEmail) {
      // Reuse known Google account without forcing email picker again!
      params['login_hint'] = knownEmail;
    } else {
      params['prompt'] = 'select_account';
    }
    provider.setCustomParameters(params);
    return provider;
  }

  private initAuth() {
    try {
      const app = getApps().length === 0 ? initializeApp(firebaseConfig) : getApp();
      this.auth = getAuth(app);

      // Capture token if user returned from a signInWithRedirect fallback
      getRedirectResult(this.auth)
        .then(async (result) => {
          if (result) {
            const credential = GoogleAuthProvider.credentialFromResult(result);
            const token = credential?.accessToken;
            if (token) {
              this.cachedAccessToken = token;
              this.user.set(result.user);
              this.isConnected.set(true);
              this.authError.set(null);
              this.saveEntryMode('google');
              this.showAuthGate.set(false);
              const ch = await this.fetchMyYouTubeChannel();
              this.fb.updateProfile(
                ch?.title || result.user.displayName || 'YouTube Creator',
                ch?.avatar || result.user.photoURL || undefined
              );
            }
          }
        })
        .catch((err: any) => {
          if (err?.code && err.code !== 'auth/no-auth-event') {
            this.authError.set(this.formatAuthError(err));
          }
        });

      onAuthStateChanged(this.auth, async (fbUser) => {
        if (fbUser) {
          this.user.set(fbUser);
          // Dismiss initial gate cleanly if user already chose Google earlier
          if (this.entryMode() === 'pending') {
            this.saveEntryMode('google');
            this.showAuthGate.set(false);
          }
          if (this.cachedAccessToken) {
            this.isConnected.set(true);
            await this.fetchMyYouTubeChannel();
          } else if (!this.isSigningInFlag) {
            // Browser reloaded: keep fbUser email for 1-click reconnect without asking for email again
            this.isConnected.set(false);
          }
        } else {
          if (!this.isSigningInFlag) {
            this.cachedAccessToken = null;
            this.user.set(null);
            this.ytChannel.set(null);
            this.isConnected.set(false);
            this.connectionWarning.set(null);
            this.hasUploadPermission.set(true);
            this.hasManagePermission.set(true);
            if (this.entryMode() !== 'guest') {
              this.saveEntryMode('pending');
              this.showAuthGate.set(true);
            }
          }
        }
        this.isCheckingAuth.set(false);
      });
    } catch (e) {
      console.warn('YouTube Auth init failed:', e);
      this.isCheckingAuth.set(false);
    }
  }

  continueAsGuest() {
    this.saveEntryMode('guest');
    this.showAuthGate.set(false);
    this.authError.set(null);
  }

  openAuthGate() {
    this.showAuthGate.set(true);
  }

  getAccessToken(): string | null {
    return this.cachedAccessToken;
  }

  private formatAuthError(err: any): string {
    const code = err?.code || '';
    if (code === 'auth/popup-closed-by-user') {
      return 'Sign-in popup was closed before finishing.';
    }
    if (code === 'auth/popup-blocked') {
      return 'Popup was blocked by your browser. Redirecting to Google sign-in...';
    }
    if (code === 'auth/unauthorized-domain') {
      return 'This domain is not authorized in Firebase Authentication settings yet.';
    }
    if (code === 'auth/access-denied' || String(err?.message || '').includes('access_denied')) {
      return 'Access denied by Google. Make sure the OAuth consent screen is published to Production.';
    }
    if (code === 'auth/network-request-failed') {
      return 'Network error while contacting Google. Please check your connection and try again.';
    }
    return err?.message || 'Could not sign in with Google.';
  }

  async signInWithGoogle(options?: SignInOptions): Promise<boolean> {
    if (!this.auth) {
      this.authError.set('Sign-in is unavailable in this environment.');
      return false;
    }

    this.isSigningIn.set(true);
    this.isSigningInFlag = true;
    this.authError.set(null);
    this.connectionWarning.set(null);
    const provider = this.buildProvider(options);

    try {
      const result = await signInWithPopup(this.auth, provider);
      const credential = GoogleAuthProvider.credentialFromResult(result);
      const token = credential?.accessToken;
      if (!token) {
        throw new Error('Google did not return a YouTube access token. Please try again and allow YouTube access.');
      }

      this.cachedAccessToken = token;
      this.user.set(result.user);
      this.isConnected.set(true);
      this.saveEntryMode('google');
      this.showAuthGate.set(false);

      // Sync display profile locally (watch history remains untouched & strictly local)
      const ch = await this.fetchMyYouTubeChannel();
      this.fb.updateProfile(
        ch?.title || result.user.displayName || 'YouTube Creator',
        ch?.avatar || result.user.photoURL || undefined
      );
      return true;
    } catch (err: any) {
      const code = err?.code || '';
      if (code === 'auth/popup-blocked') {
        this.authError.set('Popup was blocked by your browser. Redirecting to Google sign-in...');
        try {
          await signInWithRedirect(this.auth, provider);
          return false;
        } catch (redirectErr: any) {
          this.authError.set(this.formatAuthError(redirectErr));
        }
      } else {
        this.authError.set(this.formatAuthError(err));
      }
      if (!this.cachedAccessToken) {
        this.isConnected.set(false);
      }
      return false;
    } finally {
      this.isSigningIn.set(false);
      this.isSigningInFlag = false;
    }
  }

  async disconnect(): Promise<void> {
    this.cachedAccessToken = null;
    this.isConnected.set(false);
    this.ytChannel.set(null);
    this.user.set(null);
    this.authError.set(null);
    this.connectionWarning.set(null);
    this.hasUploadPermission.set(true);
    this.hasManagePermission.set(true);
    this.saveEntryMode('guest');
    if (this.auth) {
      try {
        await firebaseSignOut(this.auth);
      } catch {
        // ignore
      }
    }
  }

  private handleUnauthorized(status: number, customMsg?: string) {
    if (status === 401) {
      this.cachedAccessToken = null;
      this.isConnected.set(false);
      this.authError.set(customMsg || 'Your YouTube session paused. Click Resume Session to continue syncing.');
    }
  }

  private ensureValidYoutubeId(id: string): boolean {
    return /^[A-Za-z0-9_-]{11}$/.test(id);
  }

  async fetchMyYouTubeChannel(): Promise<ConnectedYouTubeChannel | null> {
    if (!this.cachedAccessToken) return null;
    this.isVerifyingChannel.set(true);
    try {
      const res = await fetch('/api/youtube/me', {
        headers: { Authorization: `Bearer ${this.cachedAccessToken}` },
      });
      const data = await res.json().catch(() => null);

      if (typeof data?.hasUploadScope === 'boolean') {
        this.hasUploadPermission.set(data.hasUploadScope);
      }
      if (typeof data?.hasManageScope === 'boolean') {
        this.hasManagePermission.set(data.hasManageScope);
      }

      if (!res.ok) {
        const msg = data?.error || `Could not verify YouTube channel (HTTP ${res.status}).`;
        this.handleUnauthorized(res.status, msg);
        if (res.status !== 401) {
          this.connectionWarning.set(msg);
        }
        return null;
      }

      this.connectionWarning.set(data?.warning || null);

      const ch = data?.channel as ConnectedYouTubeChannel | null;
      this.ytChannel.set(ch || null);
      return ch || null;
    } catch {
      return null;
    } finally {
      this.isVerifyingChannel.set(false);
    }
  }

  async getMyYouTubeVideos(pageToken = ''): Promise<{ channel: ConnectedYouTubeChannel | null; videos: any[]; nextPageToken: string; error?: string }> {
    if (!this.cachedAccessToken) {
      return { channel: null, videos: [], nextPageToken: '', error: 'Not connected to YouTube.' };
    }
    try {
      const pt = pageToken ? `?pageToken=${encodeURIComponent(pageToken)}` : '';
      const res = await fetch(`/api/youtube/my-videos${pt}`, {
        headers: { Authorization: `Bearer ${this.cachedAccessToken}` },
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        this.handleUnauthorized(res.status, data?.error);
        return { channel: null, videos: [], nextPageToken: '', error: data?.error || `Failed (${res.status})` };
      }
      if (data?.channel) {
        this.ytChannel.set(data.channel);
      }
      return {
        channel: data?.channel || null,
        videos: Array.isArray(data?.videos) ? data.videos : [],
        nextPageToken: data?.nextPageToken || '',
      };
    } catch (e: any) {
      return { channel: null, videos: [], nextPageToken: '', error: e?.message || 'Network error' };
    }
  }

  async rateVideo(
    videoId: string,
    rating: 'like' | 'dislike' | 'none'
  ): Promise<{ ok: boolean; error?: string }> {
    if (!this.cachedAccessToken) return { ok: false, error: 'Not signed in' };
    if (!this.ensureValidYoutubeId(videoId)) return { ok: false, error: 'Local video' };

    try {
      const res = await fetch('/api/youtube/rate', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.cachedAccessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ videoId, rating }),
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.ok) {
        return { ok: true };
      }
      this.handleUnauthorized(res.status, data?.error);
      return {
        ok: false,
        error: data?.error || `YouTube rejected rating (${res.status})`,
      };
    } catch (e: any) {
      return { ok: false, error: e?.message || 'Network error' };
    }
  }

  async postComment(
    videoId: string,
    text: string
  ): Promise<{ ok: boolean; comment?: any; error?: string }> {
    if (!this.cachedAccessToken) return { ok: false, error: 'Not signed in' };
    if (!this.ensureValidYoutubeId(videoId)) return { ok: false, error: 'Local video' };

    try {
      const res = await fetch('/api/youtube/comment', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.cachedAccessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ videoId, text }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok) {
        this.handleUnauthorized(res.status, data?.error);
        return {
          ok: false,
          error: data?.error || `Could not post comment (${res.status})`,
        };
      }
      return { ok: true, comment: data.comment };
    } catch (e: any) {
      return { ok: false, error: e?.message || 'Network error' };
    }
  }

  async postReply(
    parentId: string,
    text: string
  ): Promise<{ ok: boolean; reply?: any; error?: string }> {
    if (!this.cachedAccessToken) return { ok: false, error: 'Not signed in' };
    if (!parentId || !text.trim()) return { ok: false, error: 'Invalid reply' };

    try {
      const res = await fetch('/api/youtube/reply', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.cachedAccessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ parentId, text: text.trim() }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok) {
        this.handleUnauthorized(res.status, data?.error);
        return {
          ok: false,
          error: data?.error || `Could not post reply (${res.status})`,
        };
      }
      return { ok: true, reply: data.reply };
    } catch (e: any) {
      return { ok: false, error: e?.message || 'Network error' };
    }
  }

  async syncSubscription(
    channelId: string,
    subscribe: boolean
  ): Promise<{ ok: boolean; error?: string }> {
    if (!this.cachedAccessToken) return { ok: false, error: 'Not signed in' };
    if (!channelId || !channelId.startsWith('UC')) return { ok: false, error: 'Not a YouTube channel' };

    try {
      const res = await fetch('/api/youtube/subscribe', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.cachedAccessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ channelId, subscribe }),
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.ok) {
        return { ok: true };
      }
      this.handleUnauthorized(res.status, data?.error);
      return {
        ok: false,
        error: data?.error || `Subscription sync failed (${res.status})`,
      };
    } catch (e: any) {
      return { ok: false, error: e?.message || 'Network error' };
    }
  }

  private putFileWithXhr(
    url: string,
    file: File,
    headers: Record<string, string>,
    onProgress?: (percent: number, loadedBytes: number, totalBytes: number) => void
  ): Promise<{ videoId: string; status: number }> {
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('PUT', url, true);
      for (const [k, v] of Object.entries(headers)) {
        xhr.setRequestHeader(k, v);
      }

      xhr.upload.onprogress = (ev) => {
        if (ev.lengthComputable && onProgress) {
          const pct = Math.min(95, (ev.loaded / ev.total) * 95);
          onProgress(pct, ev.loaded, ev.total);
        }
      };

      xhr.onload = () => {
        if (xhr.status >= 200 && xhr.status < 300) {
          try {
            const response = JSON.parse(xhr.responseText);
            if (response?.id) {
              resolve({ videoId: response.id, status: xhr.status });
            } else {
              reject(new Error('Upload finished, but YouTube did not return a video ID.'));
            }
          } catch {
            reject(new Error('Could not parse YouTube upload response.'));
          }
        } else {
          let errMsg = `YouTube video upload failed (HTTP ${xhr.status}).`;
          try {
            const parsed = JSON.parse(xhr.responseText);
            if (parsed?.error) {
              errMsg = typeof parsed.error === 'string' ? parsed.error : (parsed.error.message || errMsg);
            }
          } catch { /* ignore */ }
          this.handleUnauthorized(xhr.status, errMsg);
          reject(new Error(errMsg));
        }
      };

      xhr.onerror = () => {
        const corsErr: any = new Error('Direct upload blocked by browser network/CORS policy.');
        corsErr.isNetworkOrCors = true;
        reject(corsErr);
      };
      xhr.send(file);
    });
  }

  async uploadVideoToYouTube(
    params: YouTubeUploadParams,
    onProgress?: (percent: number, loadedBytes: number, totalBytes: number) => void
  ): Promise<{ videoId: string; url: string; thumbnailWarning?: string }> {
    const token = this.cachedAccessToken;
    if (!token) {
      throw new Error('Your YouTube session paused. Click "Resume YouTube Session" above to upload.');
    }

    const mimeType = params.file.type || 'video/mp4';

    const initRes = await fetch('/api/youtube/upload-session', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        title: params.title.trim().slice(0, 100),
        description: params.description.trim().slice(0, 5000),
        tags: (params.tags || []).slice(0, 20),
        privacyStatus: params.privacyStatus,
        categoryId: params.categoryId || '22',
        madeForKids: !!params.madeForKids,
        fileSize: params.file.size,
        mimeType,
      }),
    });

    const initData = await initRes.json().catch(() => null);
    if (!initRes.ok || !initData?.uploadUrl) {
      const msg = initData?.error || `YouTube upload failed to start (HTTP ${initRes.status}).`;
      this.handleUnauthorized(initRes.status, msg);
      throw new Error(msg);
    }

    const uploadUrl: string = initData.uploadUrl;

    let videoId = '';
    try {
      const direct = await this.putFileWithXhr(
        uploadUrl,
        params.file,
        { 'Content-Type': mimeType },
        onProgress
      );
      videoId = direct.videoId;
    } catch (err: any) {
      if (err?.isNetworkOrCors) {
        const proxied = await this.putFileWithXhr(
          `/api/youtube/upload-proxy?target=${encodeURIComponent(uploadUrl)}`,
          params.file,
          {
            Authorization: `Bearer ${token}`,
            'Content-Type': mimeType,
          },
          onProgress
        );
        videoId = proxied.videoId;
      } else {
        throw err;
      }
    }

    let thumbnailWarning: string | undefined;
    if (params.thumbnailFile) {
      try {
        const thumbRes = await fetch(
          `/api/youtube/thumbnail-proxy?videoId=${encodeURIComponent(videoId)}`,
          {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${token}`,
              'Content-Type': params.thumbnailFile.type || 'image/jpeg',
            },
            body: params.thumbnailFile,
          }
        );
        if (!thumbRes.ok) {
          const tData = await thumbRes.json().catch(() => null);
          thumbnailWarning =
            tData?.error || 'Video uploaded! Custom thumbnails require a verified YouTube channel.';
        }
      } catch {
        thumbnailWarning = 'Video uploaded, though the custom thumbnail could not be applied.';
      }
    }

    if (onProgress) onProgress(100, params.file.size, params.file.size);

    return {
      videoId,
      url: `https://youtu.be/${videoId}`,
      thumbnailWarning,
    };
  }
}
