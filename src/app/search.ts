/* eslint-disable @typescript-eslint/no-explicit-any */
import { Component, ElementRef, inject, OnDestroy, OnInit, signal, ViewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { MatIconModule } from '@angular/material/icon';
import { FirebaseService } from './firebase.service';
import { ChannelSearchResult, YoutubeService } from './youtube.service';
import { YoutubeAuthService } from './youtube-auth.service';
import { formatDistanceToNow } from 'date-fns';

type SearchTypeFilter = 'all' | 'video' | 'shorts' | 'channel';
type SearchSortOrder = 'relevance' | 'date' | 'viewCount' | 'rating';

@Component({
  selector: 'app-search',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, MatIconModule],
  template: `
    <div class="animate-page-in max-w-[1140px] mx-auto w-full p-4 md:p-6 pb-24 text-text-main flex flex-col gap-5">

      <!-- Query Summary & Filter Bar -->
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-border-color">
        <div class="flex items-center gap-2 overflow-x-auto no-scrollbar">
          @for (chip of typeChips; track chip.id) {
            <button type="button"
                    (click)="setTypeFilter(chip.id)"
                    class="px-3.5 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer border transition-colors"
                    [ngClass]="typeFilter() === chip.id ? 'bg-white text-black border-transparent' : 'bg-bg-secondary text-text-main border-border-color hover:bg-bg-tertiary'">
              {{ chip.label }}
            </button>
          }
        </div>

        <div class="flex items-center gap-2 shrink-0">
          <mat-icon class="!w-[18px] !h-[18px] !text-[18px] text-text-muted">sort</mat-icon>
          <select [ngModel]="sortOrder()"
                  (ngModelChange)="setSortOrder($event)"
                  aria-label="Sort search results"
                  class="bg-bg-secondary text-text-main text-xs font-semibold px-3 py-1.5 rounded-lg border border-border-color outline-none cursor-pointer">
            <option value="relevance">Relevance</option>
            <option value="date">Upload date</option>
            <option value="viewCount">View count</option>
            <option value="rating">Rating</option>
          </select>
        </div>
      </div>

      @if (query()) {
        <p class="text-xs text-text-muted -mt-2">
          Showing results for <strong class="text-white">"{{ query() }}"</strong>
        </p>
      }

      @if (loading()) {
        <div class="flex flex-col gap-5">
          @for (i of [1,2,3,4,5]; track i) {
            <div class="flex flex-col sm:flex-row gap-4 animate-pulse">
              <div class="w-full sm:w-[340px] aspect-video bg-bg-secondary rounded-xl shrink-0"></div>
              <div class="flex flex-col gap-2 w-full mt-1">
                <div class="h-5 bg-bg-secondary w-3/4 rounded"></div>
                <div class="h-3.5 bg-bg-secondary w-1/4 rounded mt-1"></div>
                <div class="flex items-center gap-2 mt-2">
                  <div class="w-6 h-6 rounded-full bg-bg-secondary"></div>
                  <div class="h-3 bg-bg-secondary w-32 rounded"></div>
                </div>
                <div class="h-3 bg-bg-secondary w-full rounded mt-2"></div>
              </div>
            </div>
          }
        </div>
      } @else if (channels().length === 0 && results().length === 0) {
        <div class="flex flex-col items-center justify-center py-20 text-text-muted text-center gap-3">
          <mat-icon class="!w-14 !h-14 !text-[56px] opacity-30">search_off</mat-icon>
          <h2 class="text-xl font-bold text-white">No exact matches found</h2>
          <p class="text-sm max-w-sm">Try checking your spelling, using fewer keywords, or switching filters back to All.</p>
          @if (typeFilter() !== 'all') {
            <button type="button"
                    (click)="setTypeFilter('all')"
                    class="mt-2 px-5 py-2 rounded-full bg-white text-black text-xs font-bold cursor-pointer hover:bg-zinc-200 transition">
              Show all results
            </button>
          }
        </div>
      } @else {

        <!-- Matching Creator Channel Cards -->
        @if (channels().length > 0 && (typeFilter() === 'all' || typeFilter() === 'channel')) {
          <section class="flex flex-col gap-3">
            @for (ch of channels(); track ch.id) {
              <div class="flex flex-col sm:flex-row items-center gap-4 sm:gap-6 p-4 sm:p-5 bg-bg-secondary/60 hover:bg-bg-secondary border border-border-color rounded-2xl transition">
                <a [routerLink]="['/channel', ch.id]" class="w-20 h-20 sm:w-24 sm:h-24 rounded-full overflow-hidden bg-bg-tertiary ring-2 ring-white/10 shrink-0 flex items-center justify-center">
                  @if (ch.avatar && !hasAvatarError(ch.id)) {
                    <img [src]="ch.avatar"
                         [alt]="ch.title"
                         (error)="markAvatarError(ch.id)"
                         referrerPolicy="no-referrer"
                         class="w-full h-full object-cover">
                  } @else {
                    <span class="text-2xl font-extrabold text-white/90 uppercase">{{ getInitials(ch.title) }}</span>
                  }
                </a>
                <a [routerLink]="['/channel', ch.id]" class="flex-1 min-w-0 text-center sm:text-left">
                  <h3 class="text-lg font-bold text-white hover:text-accent-red transition-colors truncate">{{ ch.title }}</h3>
                  <div class="text-xs text-text-muted mt-1 flex items-center justify-center sm:justify-start flex-wrap gap-x-2 gap-y-0.5">
                    @if (ch.handle) {
                      <span class="text-white/80 font-medium">{{ ch.handle }}</span>
                      <span>&middot;</span>
                    }
                    @if (ch.subscriberText) {
                      <span>{{ ch.subscriberText }}</span>
                    }
                  </div>
                  @if (ch.description) {
                    <p class="text-xs text-text-muted/85 mt-2 line-clamp-2 leading-relaxed max-w-2xl">{{ ch.description }}</p>
                  }
                </a>
                <div class="flex items-center gap-2 shrink-0">
                  <a [routerLink]="['/channel', ch.id]"
                     class="px-4 py-2 rounded-full bg-bg-tertiary hover:bg-white/15 border border-border-color text-xs font-semibold text-white transition">
                    View Channel
                  </a>
                  <button type="button"
                          (click)="toggleChannelSub(ch)"
                          class="px-5 py-2 rounded-full text-xs font-bold cursor-pointer transition"
                          [ngClass]="isSubscribed(ch.id) ? 'bg-bg-tertiary text-white border border-white/15 hover:bg-white/15' : 'bg-white text-black hover:bg-zinc-200'">
                    {{ isSubscribed(ch.id) ? 'Subscribed' : 'Subscribe' }}
                  </button>
                </div>
              </div>
            }
          </section>
        }

        <!-- Matching Video & Shorts Results -->
        @if (results().length > 0 && typeFilter() !== 'channel') {
          <div class="flex flex-col gap-5">
            @for (video of results(); track video.id) {
              <a [routerLink]="typeFilter() === 'shorts' ? ['/shorts'] : ['/watch', video.id]"
                 [queryParams]="typeFilter() === 'shorts' ? { id: video.id } : null"
                 class="flex flex-col sm:flex-row gap-3.5 sm:gap-5 group cursor-pointer text-text-main max-w-full">
                <div class="relative w-full sm:w-[360px] shrink-0 aspect-video rounded-xl overflow-hidden bg-bg-secondary ring-1 ring-white/5">
                  <img [alt]="video.title"
                       [src]="video.thumbnailUrl || ('https://i.ytimg.com/vi/' + video.id + '/hqdefault.jpg')"
                       referrerPolicy="no-referrer"
                       class="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105">
                  @if (video.durationString === 'LIVE' || video.isLive) {
                    <div class="absolute bottom-2 right-2 bg-accent-red font-mono font-bold text-white px-1.5 py-0.5 rounded text-[10px] tracking-wider uppercase flex items-center gap-1">
                      <span class="w-1.5 h-1.5 rounded-full bg-white animate-pulse"></span>
                      LIVE
                    </div>
                  } @else if (video.duration) {
                    <div class="absolute bottom-2 right-2 bg-black/85 font-mono tabular-nums font-semibold text-white px-1.5 py-0.5 rounded text-[11px]">
                      {{ formatDuration(video.duration || 0) }}
                    </div>
                  }
                </div>

                <div class="flex flex-col pt-0.5 sm:pt-1 min-w-0 flex-1">
                  <h3 class="font-semibold text-text-main leading-snug line-clamp-2 md:text-lg text-base group-hover:text-accent-red transition-colors">
                    {{ video.title }}
                  </h3>

                  <div class="text-text-muted text-xs mt-1 flex items-center flex-wrap gap-x-1.5 gap-y-0.5">
                    @if (video.views) {
                      <span class="tabular-nums">{{ formatViews(video.views) }} views</span>
                      <span>&middot;</span>
                    }
                    <span>{{ video.publishedText || timeAgo(video.createdAt) }}</span>
                  </div>

                  <div class="mt-2.5 flex items-center gap-2">
                    @if (video.uploaderPhoto && !hasAvatarError(video.uploaderId || video.id)) {
                      <img [alt]="video.uploaderName || 'Creator'"
                           [src]="video.uploaderPhoto"
                           (error)="markAvatarError(video.uploaderId || video.id)"
                           referrerPolicy="no-referrer"
                           class="w-6 h-6 rounded-full object-cover shrink-0 bg-bg-tertiary">
                    } @else {
                      <div class="w-6 h-6 rounded-full bg-bg-tertiary flex items-center justify-center text-[10px] font-bold text-white/85 uppercase shrink-0">
                        {{ getInitials(video.uploaderName) }}
                      </div>
                    }
                    <span class="text-text-muted text-xs hover:text-text-main transition-colors truncate">{{ video.uploaderName || 'Unknown Creator' }}</span>
                  </div>

                  @if (video.description) {
                    <p class="text-text-muted/85 text-xs mt-2.5 line-clamp-2 leading-relaxed hidden sm:block">
                      {{ video.description }}
                    </p>
                  }
                </div>
              </a>
            }
          </div>
        }

        <!-- Infinite Scroll Sentinel & Load More Button -->
        @if (nextPageToken()) {
          <div #searchSentinel class="mt-6 flex flex-col items-center justify-center gap-2 min-h-[56px]">
            @if (loadingMore()) {
              <div class="flex items-center gap-2 text-xs font-semibold text-text-muted">
                <mat-icon class="!w-5 !h-5 !text-[20px] animate-spin text-accent-red">sync</mat-icon>
                <span>Loading more results...</span>
              </div>
            } @else {
              <button type="button"
                      (click)="loadMore()"
                      class="px-6 py-2.5 rounded-full bg-bg-secondary hover:bg-bg-tertiary border border-border-color text-xs font-semibold text-white cursor-pointer transition flex items-center gap-2">
                <mat-icon class="!w-4 !h-4 !text-[16px]">expand_more</mat-icon>
                <span>Load more results</span>
              </button>
            }
          </div>
        }
      }
    </div>
  `
})
export class SearchComponent implements OnInit, OnDestroy {
  route = inject(ActivatedRoute);
  fb = inject(FirebaseService);
  ys = inject(YoutubeService);
  ytAuth = inject(YoutubeAuthService);

  @ViewChild('searchSentinel') set sentinelRef(el: ElementRef<HTMLElement> | undefined) {
    this.observeSentinel(el?.nativeElement);
  }

  typeChips: { id: SearchTypeFilter; label: string }[] = [
    { id: 'all', label: 'All' },
    { id: 'video', label: 'Videos' },
    { id: 'shorts', label: 'Shorts' },
    { id: 'channel', label: 'Channels' },
  ];

  loading = signal(true);
  loadingMore = signal(false);
  query = signal<string>('');
  results = signal<any[]>([]);
  channels = signal<ChannelSearchResult[]>([]);
  nextPageToken = signal<string>('');
  sortOrder = signal<SearchSortOrder>('relevance');
  typeFilter = signal<SearchTypeFilter>('all');

  private failedAvatars = new Set<string>();
  private subscribedIds = signal<Set<string>>(new Set());
  private observer: IntersectionObserver | null = null;
  private currentSentinel?: HTMLElement;

  async ngOnInit() {
    const subs = await this.fb.getSubscriptions();
    this.subscribedIds.set(new Set(subs.map((s: any) => s.channelId).filter(Boolean)));

    this.route.queryParams.subscribe(async (params) => {
      const q = (params['q'] || '').trim();
      if (q) {
        this.query.set(q);
        await this.runFreshSearch();
      } else {
        this.loading.set(false);
      }
    });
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
        if (entries.some((e) => e.isIntersecting) && !this.loading() && !this.loadingMore() && this.nextPageToken()) {
          this.loadMore();
        }
      },
      { rootMargin: '280px' }
    );
    this.observer.observe(el);
  }

  async setSortOrder(order: SearchSortOrder) {
    this.sortOrder.set(order);
    await this.runFreshSearch();
  }

  async setTypeFilter(type: SearchTypeFilter) {
    if (this.typeFilter() === type) return;
    this.typeFilter.set(type);
    await this.runFreshSearch();
  }

  private async runFreshSearch() {
    const q = this.query().trim();
    if (!q) {
      this.results.set([]);
      this.channels.set([]);
      this.nextPageToken.set('');
      this.loading.set(false);
      return;
    }

    this.loading.set(true);
    this.nextPageToken.set('');
    if (typeof window !== 'undefined') window.scrollTo({ top: 0, behavior: 'auto' });

    try {
      const [ytResp, dbResults] = await Promise.all([
        this.ys.searchV2(q, this.sortOrder(), this.typeFilter(), '', 24),
        this.typeFilter() === 'channel' ? Promise.resolve([]) : this.fb.searchVideos(q),
      ]);

      const combined = [...dbResults, ...(ytResp.videos || [])];
      const seen = new Set<string>();
      const deduped = combined.filter((v) => {
        if (!v?.id || seen.has(v.id)) return false;
        seen.add(v.id);
        return true;
      });

      this.channels.set(ytResp.channels || []);
      this.results.set(deduped);
      this.nextPageToken.set(ytResp.nextPageToken || '');
    } catch (e) {
      console.warn('Search error:', e);
      this.channels.set([]);
      this.results.set([]);
      this.nextPageToken.set('');
    } finally {
      this.loading.set(false);
    }
  }

  async loadMore() {
    const token = this.nextPageToken();
    const q = this.query().trim();
    if (!q || !token || this.loadingMore()) return;

    this.loadingMore.set(true);
    try {
      const ytResp = await this.ys.searchV2(q, this.sortOrder(), this.typeFilter(), token, 24);
      const seenVid = new Set(this.results().map((v) => v.id));
      const newVids = (ytResp.videos || []).filter((v) => v?.id && !seenVid.has(v.id));
      if (newVids.length > 0) {
        this.results.update((prev) => [...prev, ...newVids]);
      }

      const seenCh = new Set(this.channels().map((c) => c.id));
      const newCh = (ytResp.channels || []).filter((c) => c?.id && !seenCh.has(c.id));
      if (newCh.length > 0) {
        this.channels.update((prev) => [...prev, ...newCh]);
      }

      this.nextPageToken.set(ytResp.nextPageToken || '');
    } finally {
      this.loadingMore.set(false);
    }
  }

  isSubscribed(channelId: string): boolean {
    return this.subscribedIds().has(channelId);
  }

  async toggleChannelSub(ch: ChannelSearchResult) {
    const isNow = await this.fb.toggleSubscription(ch.id, ch.title, ch.avatar);
    this.subscribedIds.update((curr) => {
      const next = new Set(curr);
      if (isNow) next.add(ch.id);
      else next.delete(ch.id);
      return next;
    });
    if (this.ytAuth.isConnected() && ch.id.startsWith('UC')) {
      await this.ytAuth.syncSubscription(ch.id, isNow);
    }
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
