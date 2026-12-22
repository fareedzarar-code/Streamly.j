/* eslint-disable @typescript-eslint/no-explicit-any */
import { Component, effect, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { MatIconModule } from '@angular/material/icon';
import { YoutubeAuthService } from './youtube-auth.service';
import { formatDistanceToNow } from 'date-fns';

@Component({
  selector: 'app-your-videos',
  standalone: true,
  imports: [CommonModule, RouterLink, MatIconModule],
  template: `
    <div class="animate-page-in max-w-7xl mx-auto w-full p-4 md:p-8 pb-24 text-text-main flex flex-col gap-6">

      <!-- Header -->
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-border-color pb-5">
        <div>
          <h1 class="text-2xl md:text-3xl font-extrabold tracking-tight text-white flex items-center gap-2.5">
            <mat-icon class="!w-7 !h-7 !text-[28px] text-accent-red">video_library</mat-icon>
            <span>Your Videos</span>
          </h1>
          <p class="text-xs sm:text-sm text-text-muted mt-1">
            Only shows uploads from your connected YouTube channel.
          </p>
        </div>

        @if (ytAuth.isConnected()) {
          <div class="flex items-center gap-2.5">
            <button type="button"
                    (click)="loadVideos(true)"
                    [disabled]="loading()"
                    class="px-4 py-2 rounded-full bg-bg-secondary hover:bg-bg-tertiary border border-border-color text-xs font-semibold text-white cursor-pointer transition flex items-center gap-1.5 disabled:opacity-50">
              <mat-icon class="!w-4 !h-4 !text-[16px]" [class.animate-spin]="loading()">refresh</mat-icon>
              <span>Refresh</span>
            </button>
            <a routerLink="/upload"
               class="px-5 py-2 rounded-xl brand-gradient-bg hover:brightness-110 text-white text-xs font-semibold transition press-scale flex items-center gap-1.5 shadow-[0_6px_22px_rgba(37,99,235,0.28)]">
              <mat-icon class="!w-4 !h-4 !text-[16px]">upload</mat-icon>
              <span>Upload Video</span>
            </a>
          </div>
        }
      </div>

      <!-- STATE 1: Guest / Not Signed In -->
      @if (!ytAuth.isConnected() && !ytAuth.sessionPaused()) {
        <div class="bg-bg-secondary/70 border border-border-color rounded-3xl p-8 md:p-14 flex flex-col items-center text-center gap-4 max-w-xl mx-auto my-8">
          <div class="w-16 h-16 rounded-2xl bg-accent-red/15 border border-accent-red/30 flex items-center justify-center text-accent-red">
            <mat-icon class="!w-8 !h-8 !text-[32px]">account_circle</mat-icon>
          </div>
          <h2 class="text-xl font-bold text-white">Connect YouTube to see your videos</h2>
          <p class="text-sm text-text-muted leading-relaxed">
            You're currently browsing as a Guest. Your watch history stays local on this device, and Your Videos only unlocks when you connect your Google / YouTube account.
          </p>
          <button type="button"
                  (click)="signIn()"
                  [disabled]="ytAuth.isSigningIn()"
                  class="mt-2 h-11 px-6 rounded-full bg-white hover:bg-zinc-100 disabled:opacity-60 text-[#1f1f1f] font-semibold text-sm flex items-center gap-3 shadow-md cursor-pointer transition active:scale-[0.98]">
            @if (ytAuth.isSigningIn()) {
              <mat-icon class="!w-4 !h-4 !text-[18px] animate-spin">sync</mat-icon>
              <span>Connecting...</span>
            } @else {
              <svg viewBox="0 0 48 48" class="w-5 h-5 shrink-0" aria-hidden="true">
                <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"></path>
                <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"></path>
                <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"></path>
                <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"></path>
              </svg>
              <span>Sign in with Google</span>
            }
          </button>
          @if (ytAuth.authError()) {
            <p class="text-xs text-red-400 mt-1">{{ ytAuth.authError() }}</p>
          }
        </div>
      }

      <!-- STATE 2: Session Paused (remembered account after reload) -->
      @else if (ytAuth.sessionPaused()) {
        <div class="bg-bg-secondary/70 border border-amber-500/30 rounded-3xl p-8 md:p-12 flex flex-col items-center text-center gap-4 max-w-xl mx-auto my-8">
          <div class="w-16 h-16 rounded-2xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-400">
            <mat-icon class="!w-8 !h-8 !text-[32px]">lock_clock</mat-icon>
          </div>
          <h2 class="text-xl font-bold text-white">Resume your YouTube session</h2>
          <p class="text-sm text-text-muted leading-relaxed">
            Signed in as <strong class="text-white">{{ ytAuth.user()?.email }}</strong>. Refresh your session in one click to view your YouTube channel videos (public, unlisted, and private).
          </p>
          <div class="flex items-center gap-3 flex-wrap justify-center mt-2">
            <button type="button"
                    (click)="resumeSession()"
                    [disabled]="ytAuth.isSigningIn()"
                    class="h-11 px-6 rounded-full bg-white hover:bg-zinc-100 disabled:opacity-60 text-[#1f1f1f] font-semibold text-sm flex items-center gap-2.5 shadow-md cursor-pointer transition">
              @if (ytAuth.isSigningIn()) {
                <mat-icon class="!w-4 !h-4 !text-[18px] animate-spin">sync</mat-icon>
                <span>Resuming...</span>
              } @else {
                <mat-icon class="!w-5 !h-5 !text-[20px]">refresh</mat-icon>
                <span>Resume Session</span>
              }
            </button>
            <button type="button"
                    (click)="switchAccount()"
                    class="h-11 px-5 rounded-full bg-bg-tertiary hover:bg-white/15 border border-border-color text-xs font-semibold text-text-main cursor-pointer transition">
              Switch account
            </button>
          </div>
          @if (ytAuth.authError()) {
            <p class="text-xs text-red-400 mt-1">{{ ytAuth.authError() }}</p>
          }
        </div>
      }

      <!-- STATE 3: Connected YouTube Channel -->
      @else {
        <!-- Channel Summary Banner -->
        @if (channelInfo()) {
          <div class="bg-bg-secondary border border-border-color rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row items-center gap-4">
            <div class="w-16 h-16 rounded-full overflow-hidden bg-bg-tertiary ring-2 ring-white/10 shrink-0 flex items-center justify-center">
              @if (channelInfo()!.avatar) {
                <img [src]="channelInfo()!.avatar" [alt]="channelInfo()!.title" referrerPolicy="no-referrer" class="w-full h-full object-cover">
              } @else {
                <span class="text-xl font-bold text-white">{{ getInitials(channelInfo()!.title) }}</span>
              }
            </div>
            <div class="flex-1 min-w-0 text-center sm:text-left">
              <div class="flex items-center justify-center sm:justify-start gap-2">
                <h2 class="text-lg font-bold text-white truncate">{{ channelInfo()!.title }}</h2>
                <span class="text-[11px] font-semibold text-emerald-400 flex items-center gap-1 shrink-0">
                  <span class="w-2 h-2 rounded-full bg-emerald-400"></span>
                  Connected
                </span>
              </div>
              <div class="text-xs text-text-muted mt-1 flex items-center justify-center sm:justify-start flex-wrap gap-x-2 gap-y-0.5 tabular-nums">
                @if (channelInfo()!.handle) {
                  <span>{{ channelInfo()!.handle }}</span>
                  <span>&middot;</span>
                }
                <span>{{ formatCompact(channelInfo()!.subscriberCount || 0) }} subscribers</span>
                <span>&middot;</span>
                <span>{{ formatCompact(channelInfo()!.videoCount || 0) }} videos</span>
                @if (channelInfo()!.viewCount) {
                  <span>&middot;</span>
                  <span>{{ formatCompact(channelInfo()!.viewCount || 0) }} views</span>
                }
              </div>
            </div>
            <div class="flex items-center gap-2 shrink-0">
              <a [routerLink]="['/channel', channelInfo()!.id]"
                 class="px-4 py-2 rounded-full bg-bg-tertiary hover:bg-white/15 border border-border-color text-xs font-semibold text-white transition">
                View Channel
              </a>
              <a [href]="'https://studio.youtube.com/channel/' + channelInfo()!.id"
                 target="_blank"
                 rel="noopener noreferrer"
                 class="px-4 py-2 rounded-full bg-bg-primary hover:bg-bg-tertiary border border-border-color text-xs font-semibold text-text-muted hover:text-white transition flex items-center gap-1">
                <span>YT Studio</span>
                <mat-icon class="!w-3.5 !h-3.5 !text-[14px]">open_in_new</mat-icon>
              </a>
            </div>
          </div>
        }

        @if (errorMsg()) {
          <div class="bg-red-950/40 border border-red-500/40 text-red-200 rounded-xl px-4 py-3 text-xs sm:text-sm flex items-center gap-2">
            <mat-icon class="!w-5 !h-5 !text-[20px] shrink-0">error_outline</mat-icon>
            <span>{{ errorMsg() }}</span>
          </div>
        }

        @if (loading() && videos().length === 0) {
          <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5 animate-pulse">
            @for (i of [1,2,3,4,5,6,7,8]; track i) {
              <div class="flex flex-col gap-2">
                <div class="w-full aspect-video rounded-xl bg-bg-secondary"></div>
                <div class="h-4 bg-bg-secondary rounded w-5/6"></div>
                <div class="h-3 bg-bg-secondary rounded w-1/2"></div>
              </div>
            }
          </div>
        } @else if (videos().length === 0) {
          <div class="bg-bg-secondary/50 border border-border-color rounded-2xl py-16 px-6 flex flex-col items-center text-center gap-3">
            <mat-icon class="!w-14 !h-14 !text-[56px] opacity-25">video_call</mat-icon>
            <h3 class="text-lg font-bold text-white">No uploads on this YouTube channel yet</h3>
            <p class="text-sm text-text-muted max-w-md">Upload a video directly from Streamly and it will appear right here and on YouTube.</p>
            <a routerLink="/upload"
               class="mt-2 px-6 py-2.5 rounded-full bg-accent-red hover:bg-accent-red-hover text-white text-sm font-semibold transition">
              Upload your first video
            </a>
          </div>
        } @else {
          <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-x-4 gap-y-7">
            @for (video of videos(); track video.id) {
              <div class="group flex flex-col bg-bg-secondary/60 hover:bg-bg-secondary border border-border-color rounded-2xl overflow-hidden transition">
                <a [routerLink]="['/watch', video.id]" class="relative aspect-video bg-bg-tertiary overflow-hidden block">
                  <img [src]="video.thumbnailUrl || ('https://i.ytimg.com/vi/' + video.id + '/hqdefault.jpg')"
                       [alt]="video.title"
                       referrerPolicy="no-referrer"
                       class="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300">
                  @if (video.duration) {
                    <span class="absolute bottom-2 right-2 bg-black/85 font-mono tabular-nums text-white px-1.5 py-0.5 rounded text-[11px] font-semibold">
                      {{ formatDuration(video.duration) }}
                    </span>
                  }
                  <span class="absolute top-2 left-2 px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider flex items-center gap-1 backdrop-blur-md"
                        [ngClass]="privacyBadgeClass(video.privacyStatus)">
                    <mat-icon class="!w-3 !h-3 !text-[12px]">{{ privacyIcon(video.privacyStatus) }}</mat-icon>
                    <span>{{ video.privacyStatus || 'public' }}</span>
                  </span>
                </a>
                <div class="p-3.5 flex flex-col gap-2 flex-1">
                  <a [routerLink]="['/watch', video.id]"
                     class="font-semibold text-sm text-white group-hover:text-accent-red line-clamp-2 leading-snug transition-colors">
                    {{ video.title }}
                  </a>
                  <div class="text-[11px] text-text-muted flex items-center flex-wrap gap-x-2 gap-y-0.5 tabular-nums mt-auto">
                    <span>{{ formatCompact(video.views || 0) }} views</span>
                    <span>&middot;</span>
                    <span>{{ formatCompact(video.likes || 0) }} likes</span>
                    <span>&middot;</span>
                    <span>{{ formatCompact(video.commentCount || 0) }} comments</span>
                  </div>
                  <div class="text-[11px] text-text-muted/75 flex items-center justify-between pt-2 border-t border-border-color/60">
                    <span>{{ timeAgo(video.createdAt) }}</span>
                    <a [href]="'https://youtu.be/' + video.id"
                       target="_blank"
                       rel="noopener noreferrer"
                       class="text-text-muted hover:text-white flex items-center gap-1 transition">
                      <span>YouTube</span>
                      <mat-icon class="!w-3.5 !h-3.5 !text-[13px]">open_in_new</mat-icon>
                    </a>
                  </div>
                </div>
              </div>
            }
          </div>

          @if (nextPageToken()) {
            <div class="flex justify-center pt-4">
              <button type="button"
                      (click)="loadMore()"
                      [disabled]="loadingMore()"
                      class="px-6 py-2.5 rounded-full bg-bg-secondary hover:bg-bg-tertiary border border-border-color text-sm font-semibold text-white cursor-pointer transition flex items-center gap-2 disabled:opacity-60">
                @if (loadingMore()) {
                  <mat-icon class="!w-4 !h-4 !text-[16px] animate-spin">sync</mat-icon>
                  <span>Loading...</span>
                } @else {
                  <span>Load more videos</span>
                }
              </button>
            </div>
          }
        }
      }
    </div>
  `,
})
export class YourVideosComponent {
  ytAuth = inject(YoutubeAuthService);

  videos = signal<any[]>([]);
  channelInfo = signal<any | null>(null);
  nextPageToken = signal('');
  loading = signal(false);
  loadingMore = signal(false);
  errorMsg = signal<string | null>(null);
  private loadedForConnected = false;

  constructor() {
    effect(() => {
      const connected = this.ytAuth.isConnected();
      if (connected && !this.loadedForConnected) {
        this.loadedForConnected = true;
        this.loadVideos(true);
      } else if (!connected) {
        this.loadedForConnected = false;
        this.videos.set([]);
        this.nextPageToken.set('');
      }
    });
  }

  async loadVideos(reset = false) {
    if (!this.ytAuth.isConnected()) return;
    if (reset) {
      this.loading.set(true);
      this.errorMsg.set(null);
    }
    try {
      const res = await this.ytAuth.getMyYouTubeVideos(reset ? '' : this.nextPageToken());
      if (res.error) {
        this.errorMsg.set(res.error);
      }
      if (res.channel) {
        this.channelInfo.set(res.channel);
      } else if (this.ytAuth.ytChannel()) {
        this.channelInfo.set(this.ytAuth.ytChannel());
      }
      if (reset) {
        this.videos.set(res.videos);
      } else {
        const seen = new Set(this.videos().map((v) => v.id));
        this.videos.update((prev) => [...prev, ...res.videos.filter((v) => !seen.has(v.id))]);
      }
      this.nextPageToken.set(res.nextPageToken || '');
    } finally {
      this.loading.set(false);
    }
  }

  async loadMore() {
    if (!this.nextPageToken() || this.loadingMore()) return;
    this.loadingMore.set(true);
    try {
      await this.loadVideos(false);
    } finally {
      this.loadingMore.set(false);
    }
  }

  async signIn() {
    await this.ytAuth.signInWithGoogle();
  }

  async resumeSession() {
    await this.ytAuth.signInWithGoogle();
  }

  async switchAccount() {
    await this.ytAuth.signInWithGoogle({ switchAccount: true });
  }

  privacyBadgeClass(status?: string): string {
    if (status === 'private') return 'bg-red-950/85 text-red-200 border border-red-500/40';
    if (status === 'unlisted') return 'bg-amber-950/85 text-amber-200 border border-amber-500/40';
    return 'bg-black/75 text-emerald-300 border border-emerald-500/30';
  }

  privacyIcon(status?: string): string {
    if (status === 'private') return 'lock';
    if (status === 'unlisted') return 'link';
    return 'public';
  }

  getInitials(name?: string): string {
    if (!name) return 'Y';
    const parts = name.trim().split(/\s+/);
    if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
    return name.slice(0, 2).toUpperCase();
  }

  formatCompact(num: number): string {
    if (!num) return '0';
    if (num >= 1_000_000) return (num / 1_000_000).toFixed(1) + 'M';
    if (num >= 1_000) return (num / 1_000).toFixed(1) + 'K';
    return String(num);
  }

  formatDuration(seconds: number): string {
    if (!seconds) return '';
    const h = Math.floor(seconds / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    const s = Math.floor(seconds % 60);
    if (h > 0) return `${h}:${m < 10 ? '0' : ''}${m}:${s < 10 ? '0' : ''}${s}`;
    return `${m}:${s < 10 ? '0' : ''}${s}`;
  }

  timeAgo(ts: number): string {
    if (!ts) return '';
    try {
      return formatDistanceToNow(ts, { addSuffix: true }).replace('about ', '');
    } catch {
      return '';
    }
  }
}
