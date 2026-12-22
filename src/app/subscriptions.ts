/* eslint-disable @typescript-eslint/no-explicit-any */
import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { MatIconModule } from '@angular/material/icon';
import { FirebaseService } from './firebase.service';
import { YoutubeService, YoutubeVideo } from './youtube.service';
import { YoutubeAuthService } from './youtube-auth.service';
import { formatDistanceToNow } from 'date-fns';

@Component({
  selector: 'app-subscriptions',
  standalone: true,
  imports: [CommonModule, RouterLink, MatIconModule],
  template: `
    <div class="animate-page-in p-4 md:p-8 max-w-7xl mx-auto pb-24 text-text-main">
      <div class="flex flex-col sm:flex-row sm:items-end justify-between gap-3 mb-6">
        <div>
          <h1 class="text-2xl md:text-3xl font-extrabold tracking-tight">Subscriptions</h1>
          <p class="text-xs text-text-muted mt-1">
            {{ subs().length }} {{ subs().length === 1 ? 'channel' : 'channels' }} followed locally on this device
          </p>
        </div>
      </div>

      @if (loading()) {
        <div class="flex gap-4 overflow-hidden mb-8 animate-pulse">
          @for (i of [1,2,3,4,5]; track i) {
            <div class="w-28 h-32 rounded-xl bg-bg-secondary shrink-0"></div>
          }
        </div>
      } @else if (subs().length === 0) {
        <div class="flex flex-col items-center justify-center py-24 text-text-muted gap-3 text-center">
          <mat-icon class="!w-16 !h-16 !text-[64px] opacity-25">subscriptions</mat-icon>
          <h2 class="text-xl font-semibold text-white">No subscriptions yet</h2>
          <p class="text-sm max-w-sm">Subscribe to your favorite creators while watching videos or Shorts to see their latest uploads here.</p>
          <a routerLink="/" class="mt-2 px-6 py-2.5 rounded-full bg-accent-red hover:bg-accent-red-hover text-white text-sm font-semibold transition">
            Explore videos
          </a>
        </div>
      } @else {
        <!-- Channel Strip -->
        <section class="mb-8">
          <div class="flex items-center gap-3 overflow-x-auto no-scrollbar pb-2">
            <button type="button"
                    (click)="selectedChannelId.set(null)"
                    class="px-4 py-2 rounded-full text-xs font-semibold border whitespace-nowrap shrink-0 cursor-pointer transition"
                    [ngClass]="!selectedChannelId() ? 'bg-white text-black border-transparent' : 'bg-bg-secondary text-text-main border-border-color hover:bg-bg-tertiary'">
              All channels
            </button>

            @for (sub of subs(); track sub.channelId) {
              <div class="flex items-center gap-2 pl-1.5 pr-2 py-1 rounded-full border shrink-0 transition"
                   [ngClass]="selectedChannelId() === sub.channelId ? 'bg-bg-tertiary border-accent-red/60' : 'bg-bg-secondary border-border-color hover:bg-bg-tertiary'">
                <button type="button"
                        (click)="selectChannel(sub.channelId)"
                        class="flex items-center gap-2 cursor-pointer text-left">
                  @if (sub.channelPhoto && !hasAvatarError(sub.channelId)) {
                    <img [src]="sub.channelPhoto"
                         (error)="markAvatarError(sub.channelId)"
                         referrerPolicy="no-referrer"
                         [alt]="sub.channelName"
                         class="w-7 h-7 rounded-full object-cover bg-bg-tertiary">
                  } @else {
                    <div class="w-7 h-7 rounded-full bg-bg-tertiary flex items-center justify-center text-[10px] font-bold text-white uppercase">
                      {{ getInitials(sub.channelName) }}
                    </div>
                  }
                  <span class="text-xs font-semibold text-white whitespace-nowrap max-w-[130px] truncate">{{ sub.channelName }}</span>
                </button>
                <a [routerLink]="['/channel', sub.channelId]"
                   title="Open channel"
                   class="w-6 h-6 rounded-full hover:bg-white/10 flex items-center justify-center text-text-muted hover:text-white transition">
                  <mat-icon class="!w-3.5 !h-3.5 !text-[14px]">open_in_new</mat-icon>
                </a>
                <button type="button"
                        (click)="unsubscribe(sub)"
                        title="Unsubscribe"
                        aria-label="Unsubscribe"
                        class="w-6 h-6 rounded-full hover:bg-red-950/70 flex items-center justify-center text-text-muted hover:text-red-400 cursor-pointer transition">
                  <mat-icon class="!w-3.5 !h-3.5 !text-[14px]">close</mat-icon>
                </button>
              </div>
            }
          </div>
        </section>

        <!-- Latest Uploads Feed -->
        <section>
          <div class="flex items-center justify-between mb-4">
            <h2 class="text-lg font-bold tracking-tight">Latest from your subscriptions</h2>
            <span class="text-xs text-text-muted tabular-nums">{{ visibleVideos().length }} videos</span>
          </div>

          @if (feedLoading()) {
            <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-x-4 gap-y-8 animate-pulse">
              @for (i of [1,2,3,4,5,6,7,8]; track i) {
                <div class="flex flex-col gap-2">
                  <div class="w-full aspect-video rounded-xl bg-bg-secondary"></div>
                  <div class="h-4 w-5/6 rounded bg-bg-secondary"></div>
                  <div class="h-3 w-1/2 rounded bg-bg-secondary"></div>
                </div>
              }
            </div>
          } @else if (visibleVideos().length === 0) {
            <div class="py-16 text-center text-text-muted text-sm border border-border-color rounded-2xl bg-bg-secondary/40">
              No recent uploads found for this selection.
            </div>
          } @else {
            <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-x-4 gap-y-8">
              @for (video of visibleVideos(); track video.id) {
                <a [routerLink]="['/watch', video.id]" class="flex flex-col gap-2.5 group cursor-pointer">
                  <div class="relative w-full aspect-video rounded-xl overflow-hidden bg-bg-secondary ring-1 ring-white/5">
                    <img [src]="video.thumbnailUrl"
                         [alt]="video.title"
                         referrerPolicy="no-referrer"
                         class="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300">
                    @if (video.duration) {
                      <div class="absolute bottom-2 right-2 bg-black/85 font-mono tabular-nums text-white px-1.5 py-0.5 rounded text-[11px] font-semibold">
                        {{ formatDuration(video.duration) }}
                      </div>
                    }
                  </div>
                  <div class="flex gap-3 items-start">
                    <a [routerLink]="['/channel', video.uploaderId]" (click)="$event.stopPropagation()" class="shrink-0">
                      @if (video.uploaderPhoto && !hasAvatarError(video.uploaderId || video.id)) {
                        <img [src]="video.uploaderPhoto"
                             (error)="markAvatarError(video.uploaderId || video.id)"
                             referrerPolicy="no-referrer"
                             [alt]="video.uploaderName"
                             class="w-9 h-9 rounded-full object-cover bg-bg-tertiary ring-1 ring-white/10">
                      } @else {
                        <div class="w-9 h-9 rounded-full bg-bg-tertiary ring-1 ring-white/10 flex items-center justify-center text-xs font-bold text-white uppercase">
                          {{ getInitials(video.uploaderName) }}
                        </div>
                      }
                    </a>
                    <div class="flex flex-col min-w-0">
                      <h3 class="font-semibold text-[14px] text-white group-hover:text-accent-red line-clamp-2 leading-snug transition-colors">
                        {{ video.title }}
                      </h3>
                      <span class="text-xs text-text-muted mt-1 truncate">{{ video.uploaderName }}</span>
                      <div class="flex items-center gap-1.5 text-[11px] text-text-muted/85 mt-0.5">
                        @if (video.views) {
                          <span class="tabular-nums">{{ formatViews(video.views) }} views</span>
                          <span>&middot;</span>
                        }
                        <span>{{ timeAgo(video.createdAt) }}</span>
                      </div>
                    </div>
                  </div>
                </a>
              }
            </div>
          }
        </section>
      }
    </div>
  `
})
export class SubscriptionsComponent implements OnInit {
  fb = inject(FirebaseService);
  ys = inject(YoutubeService);
  ytAuth = inject(YoutubeAuthService);

  subs = signal<any[]>([]);
  feedVideos = signal<YoutubeVideo[]>([]);
  selectedChannelId = signal<string | null>(null);
  loading = signal(true);
  feedLoading = signal(false);
  failedAvatars = new Set<string>();

  visibleVideos = computed(() => {
    const ch = this.selectedChannelId();
    if (!ch) return this.feedVideos();
    return this.feedVideos().filter((v) => v.uploaderId === ch);
  });

  async ngOnInit() {
    this.loading.set(true);
    try {
      const list = await this.fb.getSubscriptions();
      this.subs.set(list);
      if (list.length > 0) {
        await this.loadLatestFeed(list);
      }
    } finally {
      this.loading.set(false);
    }
  }

  private async loadLatestFeed(list: any[]) {
    this.feedLoading.set(true);
    try {
      const batches = await Promise.all(
        list.slice(0, 8).map((s) =>
          s.channelId?.startsWith('UC')
            ? this.ys.getChannelVideos(s.channelId, 5).catch(() => [])
            : this.ys.searchVideos(s.channelName || '', 5).catch(() => [])
        )
      );
      const seen = new Set<string>();
      const merged: YoutubeVideo[] = [];
      for (const batch of batches) {
        for (const v of batch) {
          if (v?.id && !seen.has(v.id)) {
            seen.add(v.id);
            merged.push(v);
          }
        }
      }
      merged.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
      this.feedVideos.set(await this.ys.hydrateAvatars(merged));

      // Also refresh missing avatars on the subscription pills
      const avatarLookup = new Map<string, string>();
      for (const v of this.feedVideos()) {
        if (v.uploaderId && v.uploaderPhoto) avatarLookup.set(v.uploaderId, v.uploaderPhoto);
      }
      this.subs.update((curr) =>
        curr.map((s) => ({
          ...s,
          channelPhoto: s.channelPhoto || avatarLookup.get(s.channelId) || '',
        }))
      );
    } finally {
      this.feedLoading.set(false);
    }
  }

  selectChannel(channelId: string) {
    this.selectedChannelId.update((cur) => (cur === channelId ? null : channelId));
  }

  async unsubscribe(sub: any) {
    await this.fb.toggleSubscription(sub.channelId, sub.channelName, sub.channelPhoto);
    this.subs.update((list) => list.filter((s) => s.channelId !== sub.channelId));
    this.feedVideos.update((list) => list.filter((v) => v.uploaderId !== sub.channelId));
    if (this.selectedChannelId() === sub.channelId) {
      this.selectedChannelId.set(null);
    }
    if (this.ytAuth.isConnected() && sub.channelId?.startsWith('UC')) {
      await this.ytAuth.syncSubscription(sub.channelId, false);
    }
  }

  hasAvatarError(id: string): boolean { return !!id && this.failedAvatars.has(id); }
  markAvatarError(id: string) { if (id) this.failedAvatars.add(id); }

  getInitials(name?: string): string {
    if (!name) return 'C';
    const parts = name.trim().split(/\s+/);
    if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
    return name.slice(0, 2).toUpperCase();
  }

  formatDuration(seconds: number): string {
    if (!seconds) return '';
    const h = Math.floor(seconds / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    const s = Math.floor(seconds % 60);
    if (h > 0) return `${h}:${m < 10 ? '0' : ''}${m}:${s < 10 ? '0' : ''}${s}`;
    return `${m}:${s < 10 ? '0' : ''}${s}`;
  }

  formatViews(views: number): string {
    if (!views) return '0';
    if (views >= 1_000_000) return (views / 1_000_000).toFixed(1) + 'M';
    if (views >= 1_000) return (views / 1_000).toFixed(1) + 'K';
    return String(views);
  }

  timeAgo(ts: number): string {
    if (!ts) return '';
    try {
      return formatDistanceToNow(ts, { addSuffix: true }).replace('about ', '');
    } catch {
      return 'recently';
    }
  }
}
