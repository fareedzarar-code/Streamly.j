/* eslint-disable @typescript-eslint/no-explicit-any */
import { Injectable, signal } from '@angular/core';

// Models
export interface GuestProfile {
  id: string;
  displayName: string;
  photoURL: string;
  createdAt: number;
}

export interface UserProfile {
  username: string;
  displayName: string;
  photoURL: string;
  createdAt: number;
  subscriberCount?: number;
  bio?: string;
}

export interface Video {
  id?: string;
  uploaderId: string;
  title: string;
  description?: string;
  videoUrl?: string;
  thumbnailUrl?: string;
  views: number;
  likes: number;
  dislikes: number;
  status: 'processing' | 'ready' | 'moderated';
  createdAt: number;
  uploaderName?: string;
  uploaderPhoto?: string;
  subscriberCount?: number;
  duration?: number;
}

export interface Comment {
  id?: string;
  threadId?: string;
  videoId: string;
  authorId: string;
  content: string;
  likes: number;
  createdAt: number;
  authorName?: string;
  authorPhoto?: string;
  publishedTimeText?: string;
  replyCount?: number;
  replies?: Comment[];
  syncedToYouTube?: boolean;
}

export interface Playlist {
  id: string;
  title: string;
  videoCount: number;
  videos: any[];
  createdAt: number;
  updatedAt?: number;
}

export interface LocalUser {
  uid: string;
  displayName: string;
  email?: string;
  photoURL: string;
}

/**
 * Privacy-first, Local-Only Service.
 * Completely independent of Firebase and Google services.
 * All history, playlists, likes, subscriptions and user profiles stay 100% on the user's device.
 */
@Injectable({
  providedIn: 'root'
})
export class FirebaseService {
  // Local profile & user state
  currentUser = signal<LocalUser | null>(null);
  userProfile = signal<UserProfile | null>(null);
  guestProfile = signal<GuestProfile>(this.initGuestProfile());
  isReady = signal(true);
  syncMessage = signal<string | null>(null);
  historyPaused = signal<boolean>(this.readHistoryPaused());

  private readHistoryPaused(): boolean {
    if (typeof window === 'undefined' || !window.localStorage) return false;
    try {
      return localStorage.getItem('local_history_paused') === 'true';
    } catch {
      return false;
    }
  }

  setHistoryPaused(paused: boolean) {
    this.historyPaused.set(paused);
    if (typeof window !== 'undefined' && window.localStorage) {
      try {
        localStorage.setItem('local_history_paused', paused ? 'true' : 'false');
      } catch { /* ignore */ }
    }
  }

  toggleHistoryPaused(): boolean {
    const next = !this.historyPaused();
    this.setHistoryPaused(next);
    return next;
  }

  constructor() {
    this.loadInitialProfile();
  }

  private initGuestProfile(): GuestProfile {
    if (typeof window !== 'undefined' && window.localStorage) {
      try {
        const stored = localStorage.getItem('local_user_profile');
        if (stored) {
          const parsed = JSON.parse(stored);
          return {
            id: parsed.username || 'local_user',
            displayName: parsed.displayName || 'You',
            photoURL: parsed.photoURL || 'https://api.dicebear.com/7.x/bottts/svg?seed=user_stream',
            createdAt: parsed.createdAt || Date.now()
          };
        }
      } catch { /* ignore */ }
    }
    const seed = 'user_' + Math.random().toString(36).substring(2, 7);
    return {
      id: seed,
      displayName: 'Personal Studio',
      photoURL: `https://api.dicebear.com/7.x/bottts/svg?seed=${seed}`,
      createdAt: Date.now()
    };
  }

  private loadInitialProfile() {
    if (typeof window === 'undefined' || !window.localStorage) {
      return;
    }
    try {
      const stored = localStorage.getItem('local_user_profile');
      let profile: UserProfile;
      if (stored) {
        profile = JSON.parse(stored);
      } else {
        const seed = 'user_' + Math.random().toString(36).substring(2, 6);
        profile = {
          username: seed,
          displayName: 'Local User',
          photoURL: `https://api.dicebear.com/7.x/bottts/svg?seed=${seed}`,
          createdAt: Date.now(),
          subscriberCount: 0,
          bio: 'Private viewing without tracking or external sync.'
        };
        localStorage.setItem('local_user_profile', JSON.stringify(profile));
      }

      this.userProfile.set(profile);
      this.currentUser.set({
        uid: profile.username,
        displayName: profile.displayName,
        photoURL: profile.photoURL
      });
      this.guestProfile.set({
        id: profile.username,
        displayName: profile.displayName,
        photoURL: profile.photoURL,
        createdAt: profile.createdAt
      });
    } catch (e) {
      console.warn("Failed loading local profile:", e);
    }
  }

  updateProfile(displayName: string, photoURL?: string, username?: string, bio?: string) {
    const current = this.userProfile();
    const updated: UserProfile = {
      username: username || current?.username || 'user',
      displayName: displayName || current?.displayName || 'User',
      photoURL: photoURL || current?.photoURL || 'https://api.dicebear.com/7.x/bottts/svg?seed=user',
      createdAt: current?.createdAt || Date.now(),
      subscriberCount: current?.subscriberCount || 0,
      bio: bio ?? current?.bio
    };

    this.userProfile.set(updated);
    this.currentUser.set({
      uid: updated.username,
      displayName: updated.displayName,
      photoURL: updated.photoURL
    });
    this.guestProfile.set({
      id: updated.username,
      displayName: updated.displayName,
      photoURL: updated.photoURL,
      createdAt: updated.createdAt
    });

    if (typeof window !== 'undefined' && window.localStorage) {
      localStorage.setItem('local_user_profile', JSON.stringify(updated));
    }
  }

  // Compatibility methods
  async signIn() {
    // Local profile is always active; no Firebase auth popup required
    this.loadInitialProfile();
  }

  async signOut() {
    // Reset local profile with new random seed if desired
    const seed = 'user_' + Math.random().toString(36).substring(2, 7);
    this.updateProfile('Private Viewer', `https://api.dicebear.com/7.x/bottts/svg?seed=${seed}`, seed);
  }

  async getUserProfile(uid: string): Promise<UserProfile | null> {
    const current = this.userProfile();
    if (current && current.username === uid) {
      return current;
    }
    return {
      username: uid,
      displayName: uid.startsWith('user_') ? 'Creator' : uid,
      photoURL: `https://api.dicebear.com/7.x/bottts/svg?seed=${uid}`,
      createdAt: Date.now(),
      subscriberCount: 120
    };
  }

  // --- Subscriptions (Local) ---
  async checkSubscription(channelId: string): Promise<boolean> {
    if (typeof window === 'undefined' || !window.localStorage) return false;
    try {
      const subs = JSON.parse(localStorage.getItem('local_subscriptions') || '[]');
      return subs.some((s: any) => s.channelId === channelId);
    } catch {
      return false;
    }
  }

  async toggleSubscription(channelId: string, channelName?: string, channelPhoto?: string): Promise<boolean> {
    if (typeof window === 'undefined' || !window.localStorage) return false;
    try {
      const subs: any[] = JSON.parse(localStorage.getItem('local_subscriptions') || '[]');
      const index = subs.findIndex(s => s.channelId === channelId);
      if (index >= 0) {
        subs.splice(index, 1);
        localStorage.setItem('local_subscriptions', JSON.stringify(subs));
        return false;
      } else {
        subs.unshift({
          channelId,
          channelName: channelName || 'Channel',
          channelPhoto: channelPhoto || '',
          subscribedAt: Date.now()
        });
        localStorage.setItem('local_subscriptions', JSON.stringify(subs));
        return true;
      }
    } catch {
      return false;
    }
  }

  async getSubscriptions(): Promise<any[]> {
    if (typeof window === 'undefined' || !window.localStorage) return [];
    try {
      return JSON.parse(localStorage.getItem('local_subscriptions') || '[]');
    } catch {
      return [];
    }
  }

  // --- Video Feed & Uploads (Local) ---
  async getFeedVideos(limitCount = 20): Promise<Video[]> {
    if (typeof window === 'undefined' || !window.localStorage) return [];
    try {
      const uploads: Video[] = JSON.parse(localStorage.getItem('local_uploaded_videos') || '[]');
      return uploads.slice(0, limitCount);
    } catch {
      return [];
    }
  }

  async getUserVideos(userId: string): Promise<Video[]> {
    if (typeof window === 'undefined' || !window.localStorage) return [];
    try {
      const uploads: Video[] = JSON.parse(localStorage.getItem('local_uploaded_videos') || '[]');
      return uploads.filter(v => v.uploaderId === userId);
    } catch {
      return [];
    }
  }

  async searchVideos(searchQuery: string): Promise<Video[]> {
    if (typeof window === 'undefined' || !window.localStorage) return [];
    try {
      const uploads: Video[] = JSON.parse(localStorage.getItem('local_uploaded_videos') || '[]');
      const q = searchQuery.toLowerCase();
      return uploads.filter(v => 
        v.title?.toLowerCase().includes(q) || 
        v.description?.toLowerCase().includes(q)
      );
    } catch {
      return [];
    }
  }

  async getVideo(id: string): Promise<Video | null> {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    try {
      const uploads: Video[] = JSON.parse(localStorage.getItem('local_uploaded_videos') || '[]');
      return uploads.find(v => v.id === id) || null;
    } catch {
      return null;
    }
  }

  async createVideo(title: string, description: string, videoUrl: string, thumbnailUrl: string, duration = 0): Promise<string> {
    const user = this.currentUser();
    const id = 'local_vid_' + Date.now();
    const v: Video = {
      id,
      uploaderId: user?.uid || 'local_user',
      uploaderName: user?.displayName || 'Local User',
      uploaderPhoto: user?.photoURL,
      title,
      description,
      videoUrl,
      thumbnailUrl,
      duration,
      views: 1,
      likes: 0,
      dislikes: 0,
      status: 'ready',
      createdAt: Date.now()
    };

    if (typeof window !== 'undefined' && window.localStorage) {
      try {
        const stored: Video[] = JSON.parse(localStorage.getItem('local_uploaded_videos') || '[]');
        stored.unshift(v);
        localStorage.setItem('local_uploaded_videos', JSON.stringify(stored));
      } catch (e) {
        console.warn('Local save video failed', e);
      }
    }
    return id;
  }

  async uploadFile(file: File, _path: string, onProgress?: (progress: number) => void): Promise<string> {
    return new Promise((resolve) => {
      let current = 0;
      const interval = setInterval(() => {
        current += 25;
        if (onProgress) onProgress(current);
        if (current >= 100) {
          clearInterval(interval);
          const url = URL.createObjectURL(file);
          resolve(url);
        }
      }, 100);
    });
  }

  async incrementView() {
    // View counted locally
  }

  async interact() {
    // Local interaction record
  }

  private getCleanVideoId(video: any): string {
    const idField = (typeof video === 'string') ? video : (video.id || video.videoId);
    if (!idField) return 'unknown';
    if (typeof idField !== 'string') return idField?.videoId || 'unknown';
    const match = idField.match(/(?:v=|embed\/|watch\?v=|youtu\.be\/)([a-zA-Z0-9_-]{11})/);
    return match ? match[1] : idField;
  }

  // --- Watch History (100% Local with Resume Position & Pause Support) ---
  async addToWatchHistory(video: any) {
    if (this.historyPaused()) return;
    const videoId = this.getCleanVideoId(video);
    if (!videoId || videoId === 'unknown') return;

    if (typeof window !== 'undefined' && window.localStorage) {
      try {
        const stored = JSON.parse(localStorage.getItem('local_watch_history') || '[]');
        const existing = stored.find((item: any) => item.id === videoId);
        const duration = video.duration || existing?.duration || 0;
        const progressSeconds = existing?.progressSeconds || 0;
        const percentComplete = duration > 0 ? Math.min(100, Math.round((progressSeconds / duration) * 100)) : 0;

        const historyData = {
          id: videoId,
          title: video.title || existing?.title || 'Untitled',
          thumbnailUrl: video.thumbnailUrl || existing?.thumbnailUrl || '',
          uploaderName: video.uploaderName || existing?.uploaderName || '',
          uploaderId: video.uploaderId || existing?.uploaderId || '',
          duration,
          views: video.views || existing?.views || 0,
          description: video.description || existing?.description || '',
          watchedAt: Date.now(),
          progressSeconds,
          percentComplete,
        };

        const filtered = stored.filter((item: any) => item.id !== videoId);
        filtered.unshift(historyData);
        localStorage.setItem('local_watch_history', JSON.stringify(filtered.slice(0, 150)));
      } catch (err) {
        console.warn('Could not save to local history', err);
      }
    }
  }

  updateWatchProgress(videoId: string, currentTime: number, duration: number) {
    if (this.historyPaused()) return;
    const cleanId = this.getCleanVideoId(videoId);
    if (!cleanId || cleanId === 'unknown' || currentTime < 2) return;
    if (typeof window === 'undefined' || !window.localStorage) return;
    try {
      const stored = JSON.parse(localStorage.getItem('local_watch_history') || '[]');
      const idx = stored.findIndex((item: any) => item.id === cleanId);
      if (idx === -1) return;
      const item = stored[idx];
      const safeDur = duration > 0 ? Math.floor(duration) : (item.duration || 0);
      const sec = Math.max(0, Math.floor(currentTime));
      const pct = safeDur > 0 ? Math.min(100, Math.round((sec / safeDur) * 100)) : 0;
      item.progressSeconds = sec;
      item.duration = safeDur;
      item.percentComplete = pct;
      item.watchedAt = Date.now();
      stored[idx] = item;
      localStorage.setItem('local_watch_history', JSON.stringify(stored));
    } catch { /* ignore */ }
  }

  getWatchProgress(videoId: string): number {
    const cleanId = this.getCleanVideoId(videoId);
    if (!cleanId || cleanId === 'unknown') return 0;
    if (typeof window === 'undefined' || !window.localStorage) return 0;
    try {
      const stored = JSON.parse(localStorage.getItem('local_watch_history') || '[]');
      const item = stored.find((i: any) => i.id === cleanId);
      if (!item) return 0;
      const sec = Math.floor(item.progressSeconds || 0);
      const dur = Math.floor(item.duration || 0);
      // Skip resuming if barely started or basically finished
      if (sec < 5) return 0;
      if (dur > 0 && sec / dur > 0.95) return 0;
      return sec;
    } catch {
      return 0;
    }
  }

  async getWatchHistory(): Promise<any[]> {
    if (typeof window !== 'undefined' && window.localStorage) {
      try {
        return JSON.parse(localStorage.getItem('local_watch_history') || '[]');
      } catch {
        return [];
      }
    }
    return [];
  }

  async clearWatchHistory() {
    if (typeof window !== 'undefined' && window.localStorage) {
      localStorage.removeItem('local_watch_history');
    }
  }

  async removeFromWatchHistory(videoId: string) {
    if (typeof window !== 'undefined' && window.localStorage) {
      try {
        const stored = JSON.parse(localStorage.getItem('local_watch_history') || '[]');
        const filtered = stored.filter((item: any) => item.id !== videoId);
        localStorage.setItem('local_watch_history', JSON.stringify(filtered));
      } catch { /* ignore */ }
    }
  }

  // --- Comments (100% Local per Video) ---
  subscribeToComments(videoId: string, callback: (comments: Comment[]) => void) {
    const load = () => {
      if (typeof window !== 'undefined' && window.localStorage) {
        try {
          const list: Comment[] = JSON.parse(localStorage.getItem(`local_comments_${videoId}`) || '[]');
          callback(list.sort((a, b) => b.createdAt - a.createdAt));
        } catch {
          callback([]);
        }
      } else {
        callback([]);
      }
    };
    load();
    return () => {
      // noop cleanup
    };
  }

  async getComments(videoId: string): Promise<Comment[]> {
    if (typeof window !== 'undefined' && window.localStorage) {
      try {
        return JSON.parse(localStorage.getItem(`local_comments_${videoId}`) || '[]');
      } catch {
        return [];
      }
    }
    return [];
  }

  async addComment(videoId: string, content: string) {
    const user = this.currentUser();
    const cleanId = this.getCleanVideoId(videoId);
    const newComment: Comment = {
      id: 'c_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6),
      videoId: cleanId,
      authorId: user?.uid || 'you',
      authorName: user?.displayName || 'You',
      authorPhoto: user?.photoURL || 'https://api.dicebear.com/7.x/bottts/svg?seed=you',
      content,
      likes: 0,
      createdAt: Date.now()
    };

    if (typeof window !== 'undefined' && window.localStorage) {
      try {
        const stored: Comment[] = JSON.parse(localStorage.getItem(`local_comments_${cleanId}`) || '[]');
        stored.unshift(newComment);
        localStorage.setItem(`local_comments_${cleanId}`, JSON.stringify(stored));
      } catch (e) {
        console.warn('Save comment failed', e);
      }
    }
  }

  async deleteComment(commentId: string, videoId: string) {
    const cleanId = this.getCleanVideoId(videoId);
    if (typeof window !== 'undefined' && window.localStorage) {
      try {
        const stored: Comment[] = JSON.parse(localStorage.getItem(`local_comments_${cleanId}`) || '[]');
        const filtered = stored.filter(c => c.id !== commentId);
        localStorage.setItem(`local_comments_${cleanId}`, JSON.stringify(filtered));
      } catch { /* ignore */ }
    }
  }

  // --- Liked Videos (100% Local) ---
  async getLikedVideos(): Promise<any[]> {
    if (typeof window !== 'undefined' && window.localStorage) {
      try {
        return JSON.parse(localStorage.getItem('local_liked_videos') || '[]');
      } catch {
        return [];
      }
    }
    return [];
  }

  async isVideoLiked(videoId: string): Promise<boolean> {
    const cleanId = this.getCleanVideoId(videoId);
    if (typeof window !== 'undefined' && window.localStorage) {
      try {
        const list = JSON.parse(localStorage.getItem('local_liked_videos') || '[]');
        return list.some((item: any) => item.id === cleanId);
      } catch {
        return false;
      }
    }
    return false;
  }

  async toggleLikeVideo(video: any): Promise<boolean> {
    const cleanId = this.getCleanVideoId(video);
    if (!cleanId || cleanId === 'unknown') return false;

    const videoObj = {
      id: cleanId,
      title: video.title || 'Untitled',
      thumbnailUrl: video.thumbnailUrl || '',
      uploaderName: video.uploaderName || '',
      uploaderId: video.uploaderId || '',
      duration: video.duration || 0,
      views: video.views || 0,
      likedAt: Date.now()
    };

    let isNowLiked = false;
    if (typeof window !== 'undefined' && window.localStorage) {
      try {
        const stored = JSON.parse(localStorage.getItem('local_liked_videos') || '[]');
        const exists = stored.some((item: any) => item.id === cleanId);
        if (exists) {
          const filtered = stored.filter((item: any) => item.id !== cleanId);
          localStorage.setItem('local_liked_videos', JSON.stringify(filtered));
          isNowLiked = false;
        } else {
          stored.unshift(videoObj);
          localStorage.setItem('local_liked_videos', JSON.stringify(stored));
          isNowLiked = true;
        }
      } catch (e) {
        console.warn('LocalStorage error on like video', e);
      }
    }
    return isNowLiked;
  }

  async removeFromLikedVideos(videoId: string) {
    const cleanId = this.getCleanVideoId(videoId);
    if (typeof window !== 'undefined' && window.localStorage) {
      try {
        const stored = JSON.parse(localStorage.getItem('local_liked_videos') || '[]');
        const filtered = stored.filter((item: any) => item.id !== cleanId);
        localStorage.setItem('local_liked_videos', JSON.stringify(filtered));
      } catch { /* ignore */ }
    }
  }

  // --- Watch Later (100% Local) ---
  async getWatchLater(): Promise<any[]> {
    if (typeof window !== 'undefined' && window.localStorage) {
      try {
        return JSON.parse(localStorage.getItem('local_watch_later') || '[]');
      } catch {
        return [];
      }
    }
    return [];
  }

  async isInWatchLater(videoId: string): Promise<boolean> {
    const cleanId = this.getCleanVideoId(videoId);
    if (typeof window !== 'undefined' && window.localStorage) {
      try {
        const list = JSON.parse(localStorage.getItem('local_watch_later') || '[]');
        return list.some((item: any) => item.id === cleanId);
      } catch {
        return false;
      }
    }
    return false;
  }

  async toggleWatchLater(video: any): Promise<boolean> {
    const cleanId = this.getCleanVideoId(video);
    if (!cleanId || cleanId === 'unknown') return false;

    const videoObj = {
      id: cleanId,
      title: video.title || 'Untitled',
      thumbnailUrl: video.thumbnailUrl || '',
      uploaderName: video.uploaderName || '',
      uploaderId: video.uploaderId || '',
      duration: video.duration || 0,
      views: video.views || 0,
      savedAt: Date.now()
    };

    let isSaved = false;
    if (typeof window !== 'undefined' && window.localStorage) {
      try {
        const stored = JSON.parse(localStorage.getItem('local_watch_later') || '[]');
        const exists = stored.some((item: any) => item.id === cleanId);
        if (exists) {
          const filtered = stored.filter((item: any) => item.id !== cleanId);
          localStorage.setItem('local_watch_later', JSON.stringify(filtered));
          isSaved = false;
        } else {
          stored.unshift(videoObj);
          localStorage.setItem('local_watch_later', JSON.stringify(stored));
          isSaved = true;
        }
      } catch (e) {
        console.warn("LocalStorage error on watch later", e);
      }
    }
    return isSaved;
  }

  async removeFromWatchLater(videoId: string) {
    const cleanId = this.getCleanVideoId(videoId);
    if (typeof window !== 'undefined' && window.localStorage) {
      try {
        const stored = JSON.parse(localStorage.getItem('local_watch_later') || '[]');
        const filtered = stored.filter((item: any) => item.id !== cleanId);
        localStorage.setItem('local_watch_later', JSON.stringify(filtered));
      } catch { /* ignore */ }
    }
  }

  // --- Playlists (100% Local) ---
  async getPlaylists(): Promise<Playlist[]> {
    if (typeof window !== 'undefined' && window.localStorage) {
      try {
        return JSON.parse(localStorage.getItem('local_playlists') || '[]');
      } catch {
        return [];
      }
    }
    return [];
  }

  async createPlaylist(title: string, initialVideo?: any): Promise<Playlist> {
    const plId = 'pl_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6);
    const videos = initialVideo ? [{
      id: this.getCleanVideoId(initialVideo),
      title: initialVideo.title,
      thumbnailUrl: initialVideo.thumbnailUrl,
      uploaderName: initialVideo.uploaderName,
      duration: initialVideo.duration || 0,
      addedAt: Date.now()
    }] : [];

    const newPl: Playlist = {
      id: plId,
      title: title.trim() || 'My Playlist',
      videoCount: videos.length,
      videos,
      createdAt: Date.now()
    };

    if (typeof window !== 'undefined' && window.localStorage) {
      try {
        const stored = JSON.parse(localStorage.getItem('local_playlists') || '[]');
        stored.unshift(newPl);
        localStorage.setItem('local_playlists', JSON.stringify(stored));
      } catch (e) {
        console.warn("LocalStorage playlist save failed", e);
      }
    }
    return newPl;
  }

  async addVideoToPlaylist(playlistId: string, video: any) {
    const cleanId = this.getCleanVideoId(video);
    const videoData = {
      id: cleanId,
      title: video.title || 'Untitled',
      thumbnailUrl: video.thumbnailUrl || '',
      uploaderName: video.uploaderName || '',
      duration: video.duration || 0,
      addedAt: Date.now()
    };

    if (typeof window !== 'undefined' && window.localStorage) {
      try {
        const stored: Playlist[] = JSON.parse(localStorage.getItem('local_playlists') || '[]');
        const pl = stored.find(p => p.id === playlistId);
        if (pl) {
          if (!pl.videos.some(v => v.id === cleanId)) {
            pl.videos.unshift(videoData);
            pl.videoCount = pl.videos.length;
            localStorage.setItem('local_playlists', JSON.stringify(stored));
          }
        }
      } catch (e) {
        console.warn(e);
      }
    }
  }

  async removeVideoFromPlaylist(playlistId: string, videoId: string) {
    if (typeof window !== 'undefined' && window.localStorage) {
      try {
        const stored: Playlist[] = JSON.parse(localStorage.getItem('local_playlists') || '[]');
        const pl = stored.find(p => p.id === playlistId);
        if (pl) {
          pl.videos = pl.videos.filter(v => v.id !== videoId);
          pl.videoCount = pl.videos.length;
          localStorage.setItem('local_playlists', JSON.stringify(stored));
        }
      } catch (e) {
        console.warn(e);
      }
    }
  }

  async deletePlaylist(playlistId: string) {
    if (typeof window !== 'undefined' && window.localStorage) {
      try {
        const stored: Playlist[] = JSON.parse(localStorage.getItem('local_playlists') || '[]');
        const filtered = stored.filter(p => p.id !== playlistId);
        localStorage.setItem('local_playlists', JSON.stringify(filtered));
      } catch (e) {
        console.warn(e);
      }
    }
  }

  async renamePlaylist(playlistId: string, newTitle: string) {
    const clean = newTitle.trim();
    if (!clean) return;
    if (typeof window !== 'undefined' && window.localStorage) {
      try {
        const stored: Playlist[] = JSON.parse(localStorage.getItem('local_playlists') || '[]');
        const pl = stored.find(p => p.id === playlistId);
        if (pl) {
          pl.title = clean;
          pl.updatedAt = Date.now();
          localStorage.setItem('local_playlists', JSON.stringify(stored));
        }
      } catch (e) {
        console.warn(e);
      }
    }
  }

  // --- Search History Signals (100% Local) ---
  recordSearchQuery(query: string) {
    if (this.historyPaused()) return;
    const clean = (query || '').trim();
    if (clean.length < 2) return;
    if (typeof window !== 'undefined' && window.localStorage) {
      try {
        const stored: string[] = JSON.parse(localStorage.getItem('local_search_queries') || '[]');
        const filtered = stored.filter(q => q.toLowerCase() !== clean.toLowerCase());
        filtered.unshift(clean);
        localStorage.setItem('local_search_queries', JSON.stringify(filtered.slice(0, 25)));
      } catch { /* ignore */ }
    }
  }

  getRecentSearchQueries(limit = 10): string[] {
    if (typeof window !== 'undefined' && window.localStorage) {
      try {
        const stored: string[] = JSON.parse(localStorage.getItem('local_search_queries') || '[]');
        return stored.slice(0, limit);
      } catch {
        return [];
      }
    }
    return [];
  }

  // --- Comment Likes (100% Local) ---
  async toggleLikeComment(commentId: string, videoId: string): Promise<boolean> {
    let isLiked = false;
    if (typeof window !== 'undefined' && window.localStorage) {
      try {
        const stored = JSON.parse(localStorage.getItem('local_liked_comments') || '{}');
        if (stored[commentId]) {
          delete stored[commentId];
          isLiked = false;
        } else {
          stored[commentId] = true;
          isLiked = true;
        }
        localStorage.setItem('local_liked_comments', JSON.stringify(stored));

        // Update comment counter
        const cleanVideoId = this.getCleanVideoId(videoId);
        const comments: Comment[] = JSON.parse(localStorage.getItem(`local_comments_${cleanVideoId}`) || '[]');
        const comment = comments.find(c => c.id === commentId);
        if (comment) {
          comment.likes = Math.max(0, (comment.likes || 0) + (isLiked ? 1 : -1));
          localStorage.setItem(`local_comments_${cleanVideoId}`, JSON.stringify(comments));
        }
      } catch (e) {
        console.warn(e);
      }
    }
    return isLiked;
  }

  isCommentLiked(commentId: string): boolean {
    if (typeof window !== 'undefined' && window.localStorage) {
      try {
        const stored = JSON.parse(localStorage.getItem('local_liked_comments') || '{}');
        return !!stored[commentId];
      } catch {
        return false;
      }
    }
    return false;
  }
}
