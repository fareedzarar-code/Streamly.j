/* eslint-disable @typescript-eslint/no-explicit-any */
import { Component, ElementRef, inject, OnDestroy, OnInit, signal, ViewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { MatIconModule } from '@angular/material/icon';
import { FirebaseService } from './firebase.service';
import { YoutubeService } from './youtube.service';
import { formatDistanceToNow } from 'date-fns';

@Component({
  selector: 'app-home',
  standalone: true,
  imports: [CommonModule, RouterLink, MatIconModule],
  template: `
    <div class="animate-page-in p-4 md:p-6 pb-24 text-text-main">

      <!-- Filter Chips -->
      <div class="flex gap-2 mb-6 overflow-x-auto no-scrollbar pb-2 items-center min-h-[42px]">
        @for (tag of tags(); track tag) {
          <button type="button"
                  (click)="selectTag(tag)"
                  class="px-4 py-1.5 rounded-full text-[13px] font-semibold whitespace-nowrap shrink-0 transition-all press-scale cursor-pointer border"
                  [ngClass]="activeTag() === tag
                    ? 'bg-[#f3f5f8] text-[#0b0d10] border-transparent shadow-[0_4px_14px_rgba(255,255,255,0.1)]'
                    : 'bg-[#13161b] border-white/[0.08] text-text-main/85 hover:bg-[#1b1f27] hover:border-white/[0.16] hover:text-white'">
             {{tag}}
          </button>
        }
      </div>

      <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-x-4 gap-y-6">

        @if(loading()) {
            @for(i of [1,2,3,4,5,6,7,8,9,10,11,12]; track i) {
                <div class="flex flex-col gap-2 animate-pulse">
                    <div class="w-full aspect-video bg-bg-secondary rounded-xl"></div>
                    <div class="flex gap-3 mt-2">
                        <div class="w-9 h-9 rounded-full bg-bg-secondary shrink-0"></div>
                        <div class="flex flex-col gap-2 w-full">
                            <div class="h-4 bg-bg-secondary rounded w-5/6"></div>
                            <div class="h-3 bg-bg-secondary rounded w-1/2"></div>
                        </div>
                    </div>
                </div>
            }
        } @else if(feedVideos().length === 0) {
            <div class="col-span-full flex flex-col items-center justify-center py-20 text-text-muted gap-4">
                <mat-icon class="!w-14 !h-14 !text-[56px] opacity-30">video_library</mat-icon>
                <h2 class="text-xl font-semibold text-text-main">No videos yet</h2>
                <p class="text-sm">Try another topic or upload a video to Streamly.</p>
                <a routerLink="/upload" class="bg-accent-red text-white font-semibold text-sm px-6 py-2.5 rounded-full hover:bg-accent-red-hover transition mt-2">Upload Video</a>
            </div>
        } @else {
            @for (video of feedVideos(); track video.id || $index) {
                <a [routerLink]="['/watch', video.id]"
                   [style.animation-delay.ms]="($index % 12) * 32"
                   class="animate-card-in flex flex-col gap-2.5 group cursor-pointer text-text-main p-2 -m-2 rounded-2xl border border-transparent hover:bg-[#13161b]/90 hover:border-white/[0.07] hover:shadow-[0_14px_36px_rgba(0,0,0,0.45)] transition-all">
                    <div class="relative w-full aspect-video rounded-2xl overflow-hidden bg-gradient-to-br from-bg-secondary to-bg-tertiary ring-1 ring-white/[0.07] group-hover:ring-blue-400/45 transition-all">
                      <img alt="Thumbnail"
                           [src]="video.thumbnailUrl"
                           referrerPolicy="no-referrer"
                           class="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.04]">
                      @if (video.durationString === 'LIVE' || video.isLive) {
                        <div class="absolute bottom-2 right-2 bg-rose-600/95 backdrop-blur-sm font-mono font-bold text-white px-2 py-0.5 rounded-md text-[10px] tracking-wider uppercase leading-tight flex items-center gap-1 shadow-lg">
                          <span class="w-1.5 h-1.5 rounded-full bg-white animate-pulse"></span>
                          LIVE
                        </div>
                      } @else if (video.duration) {
                        <div class="absolute bottom-2 right-2 bg-[#0b0d10]/86 backdrop-blur-md border border-white/10 font-mono tabular-nums font-semibold text-white px-2 py-0.5 rounded-md text-[11px] leading-tight">
                            {{formatDuration(video.duration || 0)}}
                        </div>
                      }
                    </div>

                    <div class="flex gap-3 mt-0.5 px-0.5 items-start">
                        <a [routerLink]="['/channel', video.uploaderId]" (click)="$event.stopPropagation()" class="shrink-0">
                           @if (video.uploaderPhoto && !hasAvatarError(video.uploaderId || video.id)) {
                             <img [alt]="video.uploaderName || 'Creator'"
                                  [src]="video.uploaderPhoto"
                                  (error)="markAvatarError(video.uploaderId || video.id)"
                                  referrerPolicy="no-referrer"
                                  class="w-9 h-9 rounded-full object-cover bg-bg-tertiary ring-1 ring-white/12 group-hover:ring-blue-400/45 transition-all">
                           } @else {
                             <div class="w-9 h-9 rounded-full bg-bg-tertiary ring-1 ring-white/12 flex items-center justify-center text-xs font-bold text-blue-200 uppercase">
                               {{ getInitials(video.uploaderName) }}
                             </div>
                           }
                        </a>
                        <div class="flex flex-col overflow-hidden min-w-0">
                            <h3 class="font-semibold text-text-main leading-snug line-clamp-2 text-[14px] md:text-[15px] group-hover:text-white transition-colors">
                                {{video.title}}
                            </h3>
                            <div class="text-text-muted text-xs mt-1 flex flex-col gap-0.5">
                                <a [routerLink]="['/channel', video.uploaderId]" (click)="$event.stopPropagation()" class="hover:text-blue-300 transition-colors truncate">{{video.uploaderName || 'Unknown Creator'}}</a>
                                <div class="flex items-center flex-wrap gap-x-1.5 gap-y-0.5 text-[11px] text-text-muted/85">
                                    @if (video.views) {
                                      <span class="tabular-nums">{{formatViews(video.views)}} views</span>
                                      <span>&middot;</span>
                                    }
                                    <span>{{timeAgo(video.createdAt)}}</span>
                                    @if (video.recommendationReason && activeTag() === 'All') {
                                      <span>&middot;</span>
                                      <span class="text-text-muted/70 truncate">{{ video.recommendationReason }}</span>
                                    }
                                </div>
                            </div>
                        </div>
                    </div>
                </a>
            }
        }
      </div>

      <!-- Infinite Scroll Sentinel & Loading State -->
      @if (!loading() && feedVideos().length > 0 && activeTag() !== 'Subscriptions') {
        <div #loadMoreSentinel class="mt-10 flex flex-col items-center justify-center gap-3 min-h-[60px]">
          @if (loadingMore()) {
            <div class="flex items-center gap-2 text-xs font-semibold text-text-muted">
              <mat-icon class="!w-5 !h-5 !text-[20px] animate-spin text-accent-red">sync</mat-icon>
              <span>Loading more videos...</span>
            </div>
          } @else {
            <button type="button"
                    (click)="loadMoreFeed()"
                    class="px-6 py-2.5 rounded-full bg-bg-secondary hover:bg-bg-tertiary border border-border-color text-xs font-semibold text-white cursor-pointer transition flex items-center gap-2">
              <mat-icon class="!w-4 !h-4 !text-[16px]">expand_more</mat-icon>
              <span>Load more videos</span>
            </button>
          }
        </div>
      }
    </div>
  `
})
export class HomeComponent implements OnInit, OnDestroy {
  fb = inject(FirebaseService);
  ys = inject(YoutubeService);

  @ViewChild('loadMoreSentinel') set sentinelRef(el: ElementRef<HTMLElement> | undefined) {
    this.observeSentinel(el?.nativeElement);
  }

  loading = signal(true);
  loadingMore = signal(false);
  feedVideos = signal<any[]>([]);
  failedAvatars = new Set<string>();

  tags = signal<string[]>(['All', 'Music', 'Gaming', 'News', 'Coding', 'Podcasts', 'Comedy', 'AI', 'Recent', 'Live']);
  activeTag = signal<string>('All');

  private seedCounter = Math.floor(Math.random() * 100);
  private observer: IntersectionObserver | null = null;
  private currentSentinel?: HTMLElement;

  async ngOnInit() {
    this.seedCounter = Math.floor(Math.random() * 100);
    await this.loadFeed();
  }

  ngOnDestroy() {
    if (this.observer) {
      this.observer.disconnect();
      this.observer = null;
    }
  }

  private observeSentinel(el?: HTMLElement) {
    if (typeof window === 'undefined' || typeof IntersectionObserver === 'undefined') return;
    if (this.currentSentinel === el) return;
    if (this.observer) {
      this.observer.disconnect();
      this.observer = null;
    }
    this.currentSentinel = el;
    if (!el) return;

    this.observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting) && !this.loading() && !this.loadingMore()) {
          this.loadMoreFeed();
        }
      },
      { rootMargin: '320px' }
    );
    this.observer.observe(el);
  }

  hasAvatarError(id: string): boolean {
    return !!id && this.failedAvatars.has(id);
  }

  markAvatarError(id: string) {
    if (id) this.failedAvatars.add(id);
  }

  getInitials(name?: string): string {
    if (!name) return 'C';
    const parts = name.trim().split(/\s+/);
    if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
    return name.slice(0, 2).toUpperCase();
  }

  async selectTag(tag: string) {
    if (this.activeTag() === tag) return;
    this.activeTag.set(tag);
    this.loading.set(true);
    this.seedCounter = Math.floor(Math.random() * 100);

    try {
      if (tag === 'All') {
        await this.loadFeed();
      } else if (tag === 'Subscriptions') {
        const subs = await this.fb.getSubscriptions();
        if (subs.length === 0) {
          this.feedVideos.set([]);
        } else {
          const batches = await Promise.all(
            subs.slice(0, 6).map((s: any) => this.ys.searchVideos(s.channelName, 6).catch(() => []))
          );
          const merged = batches.flat().sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
          this.feedVideos.set(await this.ys.hydrateAvatars(merged));
        }
      } else {
        let catVideos = await this.ys.getVideosByCategory(tag, 28);
        if (!catVideos || catVideos.length === 0) {
          catVideos = await this.ys.searchVideos(tag, 24);
        }
        if (!catVideos || catVideos.length === 0) {
          catVideos = await this.ys.getHomeVideos(24);
        }
        this.feedVideos.set(await this.ys.hydrateAvatars(catVideos));
      }
    } catch (e) {
      console.error('Failed to load category videos', e);
    } finally {
      this.loading.set(false);
    }
  }

  async loadFeed() {
    this.loading.set(true);
    try {
      const paused = this.fb.historyPaused();
      const [rawHistory, liked, subscriptions] = await Promise.all([
        paused ? Promise.resolve([]) : this.fb.getWatchHistory(),
        this.fb.getLikedVideos(),
        this.fb.getSubscriptions(),
      ]);
      const history = paused ? [] : rawHistory;
      const searchQueries = paused ? [] : this.fb.getRecentSearchQueries(8);

      // Build dynamic personalized filter chips
      const topCreators = Array.from(
        new Set([
          ...subscriptions.map((s: any) => s.channelName),
          ...history.map((h: any) => h.uploaderName),
        ].filter(Boolean))
      ) as string[];

      const chipList = ['All'];
      if (subscriptions.length > 0) chipList.push('Subscriptions');
      for (const c of topCreators.slice(0, 3)) {
        if (!chipList.includes(c)) chipList.push(c);
      }
      for (const cat of ['Music', 'Gaming', 'News', 'Coding', 'Podcasts', 'Comedy', 'AI', 'Recent', 'Live']) {
        if (!chipList.includes(cat)) chipList.push(cat);
      }
      this.tags.set(chipList);

      const feed = await this.ys.getPersonalizedRecommendations(
        { history, liked, subscriptions, searchQueries },
        28
      );

      if (feed && feed.length > 0) {
        this.feedVideos.set(feed);
      } else {
        throw new Error('No YouTube recommendations returned');
      }
    } catch (e) {
      console.warn('Falling back to local uploads:', e);
      try {
        const fbFeed = await this.fb.getFeedVideos(30);
        this.feedVideos.set(fbFeed);
      } catch (dbErr) {
        console.error(dbErr);
      }
    } finally {
      this.loading.set(false);
    }
  }

  async loadMoreFeed() {
    if (this.loadingMore() || this.activeTag() === 'Subscriptions') return;
    this.loadingMore.set(true);
    try {
      const current = this.feedVideos();
      const exclude = new Set<string>(current.map((v) => v.id).filter(Boolean));
      this.seedCounter += 1;
      const tag = this.activeTag();
      const batch = await this.ys.getDiscoveryBatch(
        exclude,
        this.seedCounter,
        16,
        tag !== 'All' ? `${tag} videos` : undefined
      );
      if (batch.length > 0) {
        this.feedVideos.update((prev) => [...prev, ...batch]);
      } else {
        // Rotate to a broader fresh discovery topic so feed keeps going smoothly
        this.seedCounter += 3;
        const wider = await this.ys.getDiscoveryBatch(exclude, this.seedCounter, 16);
        if (wider.length > 0) {
          this.feedVideos.update((prev) => [...prev, ...wider]);
        }
      }
    } catch (e) {
      console.warn('loadMoreFeed error:', e);
    } finally {
      this.loadingMore.set(false);
    }
  }

  formatViews(views: number): string {
    if (!views) return '0';
    if (views >= 1_000_000) return (views / 1_000_000).toFixed(1) + 'M';
    if (views >= 1_000) return (views / 1_000).toFixed(1) + 'K';
    return views.toString();
  }

  formatDuration(seconds: number): string {
    if (!seconds) return '';
    const h = Math.floor(seconds / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    const s = Math.floor(seconds % 60);
    if (h > 0) return `${h}:${m < 10 ? '0' : ''}${m}:${s < 10 ? '0' : ''}${s}`;
    return `${m}:${s < 10 ? '0' : ''}${s}`;
  }

  timeAgo(timestamp: number): string {
    if (!timestamp) return '';
    try {
      return formatDistanceToNow(timestamp, { addSuffix: true }).replace('about ', '');
    } catch {
      return 'recently';
    }
  }
}
