/* eslint-disable @typescript-eslint/no-explicit-any */
import { Component, ElementRef, HostListener, inject, OnInit, QueryList, ViewChildren, signal, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { MatIconModule } from '@angular/material/icon';
import { YoutubeService, YoutubeVideo } from './youtube.service';
import { YoutubeAuthService } from './youtube-auth.service';
import { FirebaseService } from './firebase.service';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { formatDistanceToNow } from 'date-fns';

interface ShortWithEmbed extends YoutubeVideo {
  safeUrl: SafeResourceUrl;
}

@Component({
  selector: 'app-shorts',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, MatIconModule],
  template: `
    <div class="animate-page-in relative w-full h-[calc(100vh-62px)] bg-black overflow-hidden">

      <!-- Main Vertical Snap Feed -->
      <div #scrollContainer
           class="w-full h-full overflow-y-scroll snap-y snap-mandatory no-scrollbar scroll-smooth"
           (scroll)="onScroll()">

        @if (loading() && shorts().length === 0) {
          <div class="w-full h-full flex flex-col items-center justify-center gap-3 text-white/80">
            <div class="w-10 h-10 rounded-full border-[3px] border-white/15 border-t-accent-red animate-spin"></div>
            <p class="text-xs font-medium tracking-wide text-text-muted">Loading Shorts...</p>
          </div>
        } @else if (shorts().length === 0) {
          <div class="w-full h-full flex flex-col items-center justify-center gap-3 text-text-muted px-6 text-center">
            <mat-icon class="!w-14 !h-14 !text-[56px] opacity-30">bolt</mat-icon>
            <h2 class="text-lg font-semibold text-white">No Shorts available right now</h2>
            <p class="text-sm max-w-sm">Try refreshing or explore trending videos on Home.</p>
            <button type="button" (click)="reloadShorts()" class="mt-2 px-5 py-2 rounded-full bg-accent-red hover:bg-accent-red-hover text-white text-sm font-semibold cursor-pointer transition">
              Retry
            </button>
          </div>
        }

        @for (short of shorts(); track short.id; let i = $index) {
          <div class="w-full h-[calc(100vh-60px)] snap-start snap-always relative flex items-center justify-center bg-black py-2 sm:py-4"
               [attr.data-index]="i">

            <!-- Vertical Cinema Frame -->
            <div class="relative h-full w-full max-w-[430px] sm:rounded-2xl overflow-hidden bg-[#0b0d10] shadow-[0_24px_60px_rgba(0,0,0,0.85)] ring-1 ring-white/10">

              @if (activeShortIndex() === i) {
                <iframe [id]="'short-frame-' + i"
                        [src]="short.safeUrl"
                        [title]="short.title"
                        class="w-full h-[calc(100%+72px)] -mt-[36px] border-0 pointer-events-auto"
                        allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
                        allowfullscreen></iframe>
                <div class="absolute right-0 bottom-0 w-28 h-12 bg-[radial-gradient(ellipse_at_bottom_right,#0b0d10_50%,rgba(11,13,16,0.85)_72%,transparent_100%)] pointer-events-none z-10"></div>
              } @else {
                <img [src]="short.thumbnailUrl"
                     [alt]="short.title"
                     referrerPolicy="no-referrer"
                     class="w-full h-full object-cover opacity-80">
                <div class="absolute inset-0 bg-black/25"></div>
              }

              <!-- Top Floating Controls (Mute & Full Player) -->
              <div class="absolute top-3 left-3 right-3 flex items-center justify-between z-20 pointer-events-none">
                <button type="button"
                        (click)="toggleMute()"
                        aria-label="Toggle mute"
                        class="pointer-events-auto w-9 h-9 rounded-full bg-black/55 hover:bg-black/80 backdrop-blur-md border border-white/15 flex items-center justify-center text-white cursor-pointer transition">
                  <mat-icon class="!w-[18px] !h-[18px] !text-[18px]">{{ isMuted() ? 'volume_off' : 'volume_up' }}</mat-icon>
                </button>

                <a [routerLink]="['/watch', short.id]"
                   class="pointer-events-auto px-3 py-1.5 rounded-full bg-black/55 hover:bg-black/80 backdrop-blur-md border border-white/15 text-[11px] font-semibold text-white flex items-center gap-1 transition">
                  <mat-icon class="!w-3.5 !h-3.5 !text-[14px]">open_in_full</mat-icon>
                  <span>Full player</span>
                </a>
              </div>

              <!-- Bottom Gradient & Creator Meta -->
              <div class="absolute bottom-0 inset-x-0 bg-gradient-to-t from-black/95 via-black/55 to-transparent p-4 pr-16 pointer-events-none z-10 flex flex-col gap-2">
                <div class="flex items-center gap-2.5 pointer-events-auto">
                  <a [routerLink]="['/channel', short.uploaderId]" class="shrink-0">
                    @if (short.uploaderPhoto && !hasAvatarError(short.uploaderId || short.id)) {
                      <img [src]="short.uploaderPhoto"
                           (error)="markAvatarError(short.uploaderId || short.id)"
                           referrerPolicy="no-referrer"
                           [alt]="short.uploaderName"
                           class="w-9 h-9 rounded-full object-cover ring-1 ring-white/25 bg-bg-tertiary">
                    } @else {
                      <div class="w-9 h-9 rounded-full bg-bg-tertiary ring-1 ring-white/20 flex items-center justify-center text-xs font-bold text-white uppercase">
                        {{ getInitials(short.uploaderName) }}
                      </div>
                    }
                  </a>
                  <a [routerLink]="['/channel', short.uploaderId]" class="font-semibold text-[14px] text-white hover:underline truncate max-w-[140px]">
                    {{ short.uploaderName }}
                  </a>
                  <button type="button"
                          (click)="toggleSubscribe(short)"
                          [ngClass]="isSubscribed(short.uploaderId) ? 'bg-white/20 text-white hover:bg-white/30' : 'bg-white text-black hover:bg-zinc-200'"
                          class="px-3 py-1 rounded-full text-xs font-bold cursor-pointer transition shrink-0">
                    {{ isSubscribed(short.uploaderId) ? 'Subscribed' : 'Subscribe' }}
                  </button>
                </div>

                <p class="text-[13px] sm:text-[14px] font-medium text-white/95 line-clamp-2 leading-snug drop-shadow">
                  {{ short.title }}
                </p>

                <div class="flex items-center gap-2 text-[11px] text-white/75 tabular-nums">
                  <span>{{ formatViews(short.views) }} views</span>
                  @if (short.createdAt) {
                    <span>&middot;</span>
                    <span>{{ timeAgo(short.createdAt) }}</span>
                  }
                </div>
              </div>

              <!-- Right Vertical Action Rail -->
              <div class="absolute bottom-5 right-2.5 flex flex-col items-center gap-4 z-20">
                <!-- Like -->
                <button type="button" (click)="toggleLike(short)" class="flex flex-col items-center gap-1 cursor-pointer group">
                  <div class="w-11 h-11 rounded-full backdrop-blur-md flex items-center justify-center transition active:scale-90 border border-white/15"
                       [ngClass]="isLiked(short.id) ? 'bg-accent-red text-white border-accent-red' : 'bg-black/55 text-white group-hover:bg-black/80'">
                    <mat-icon class="!w-[22px] !h-[22px] !text-[22px]">thumb_up</mat-icon>
                  </div>
                  <span class="text-[11px] font-semibold text-white tabular-nums drop-shadow">
                    {{ formatViews((short.likes || 0) + (isLiked(short.id) ? 1 : 0)) }}
                  </span>
                </button>

                <!-- Dislike -->
                <button type="button" (click)="toggleDislike(short)" class="flex flex-col items-center gap-1 cursor-pointer group">
                  <div class="w-11 h-11 rounded-full backdrop-blur-md flex items-center justify-center transition active:scale-90 border border-white/15"
                       [ngClass]="isDisliked(short.id) ? 'bg-white text-black' : 'bg-black/55 text-white group-hover:bg-black/80'">
                    <mat-icon class="!w-[22px] !h-[22px] !text-[22px]">thumb_down</mat-icon>
                  </div>
                  <span class="text-[11px] font-medium text-white/90 drop-shadow">Dislike</span>
                </button>

                <!-- Comments -->
                <button type="button" (click)="openComments(short)" class="flex flex-col items-center gap-1 cursor-pointer group">
                  <div class="w-11 h-11 rounded-full bg-black/55 group-hover:bg-black/80 backdrop-blur-md border border-white/15 flex items-center justify-center text-white transition active:scale-90">
                    <mat-icon class="!w-[22px] !h-[22px] !text-[22px]">chat_bubble</mat-icon>
                  </div>
                  <span class="text-[11px] font-medium text-white/90 drop-shadow">Comments</span>
                </button>

                <!-- Save / Watch Later -->
                <button type="button" (click)="toggleWatchLater(short)" class="flex flex-col items-center gap-1 cursor-pointer group">
                  <div class="w-11 h-11 rounded-full backdrop-blur-md flex items-center justify-center transition active:scale-90 border border-white/15"
                       [ngClass]="isSaved(short.id) ? 'bg-white text-black' : 'bg-black/55 text-white group-hover:bg-black/80'">
                    <mat-icon class="!w-[22px] !h-[22px] !text-[22px]">{{ isSaved(short.id) ? 'bookmark' : 'bookmark_border' }}</mat-icon>
                  </div>
                  <span class="text-[11px] font-medium text-white/90 drop-shadow">{{ isSaved(short.id) ? 'Saved' : 'Save' }}</span>
                </button>

                <!-- Share -->
                <button type="button" (click)="shareShort(short)" class="flex flex-col items-center gap-1 cursor-pointer group">
                  <div class="w-11 h-11 rounded-full bg-black/55 group-hover:bg-black/80 backdrop-blur-md border border-white/15 flex items-center justify-center text-white transition active:scale-90">
                    <mat-icon class="!w-[22px] !h-[22px] !text-[22px]">share</mat-icon>
                  </div>
                  <span class="text-[11px] font-medium text-white/90 drop-shadow">Share</span>
                </button>
              </div>
            </div>
          </div>
        }

        @if (loadingMore()) {
          <div class="w-full py-8 flex items-center justify-center text-text-muted gap-2 text-xs">
            <div class="w-5 h-5 rounded-full border-2 border-white/15 border-t-accent-red animate-spin"></div>
            <span>Loading more Shorts...</span>
          </div>
        }
      </div>

      <!-- Desktop Up/Down Navigation Controls -->
      @if (shorts().length > 1) {
        <div class="hidden lg:flex flex-col gap-3 fixed right-6 top-1/2 -translate-y-1/2 z-30">
          <button type="button"
                  (click)="scrollToShort(activeShortIndex() - 1)"
                  [disabled]="activeShortIndex() <= 0"
                  aria-label="Previous Short"
                  class="w-11 h-11 rounded-full bg-bg-secondary/90 hover:bg-bg-tertiary border border-border-color text-white flex items-center justify-center cursor-pointer transition disabled:opacity-30 disabled:cursor-not-allowed shadow-lg">
            <mat-icon class="!w-6 !h-6 !text-[24px]">keyboard_arrow_up</mat-icon>
          </button>
          <button type="button"
                  (click)="scrollToShort(activeShortIndex() + 1)"
                  [disabled]="activeShortIndex() >= shorts().length - 1"
                  aria-label="Next Short"
                  class="w-11 h-11 rounded-full bg-bg-secondary/90 hover:bg-bg-tertiary border border-border-color text-white flex items-center justify-center cursor-pointer transition disabled:opacity-30 disabled:cursor-not-allowed shadow-lg">
            <mat-icon class="!w-6 !h-6 !text-[24px]">keyboard_arrow_down</mat-icon>
          </button>
        </div>
      }

      <!-- Comments Slide-Over Drawer -->
      @if (commentsOpen() && activeCommentShort()) {
        <div class="fixed inset-0 z-40 flex items-end sm:items-stretch sm:justify-end bg-black/60 backdrop-blur-[2px]"
             role="dialog"
             aria-modal="true"
             aria-label="Short comments"
             (click)="closeComments()"
             (keydown.escape)="closeComments()"
             tabindex="0">
          <div class="w-full sm:w-[380px] h-[68vh] sm:h-full bg-bg-secondary border-t sm:border-t-0 sm:border-l border-border-color flex flex-col shadow-2xl rounded-t-2xl sm:rounded-none"
               (click)="$event.stopPropagation()"
               (keydown)="$event.stopPropagation()"
               tabindex="0">
            <div class="flex items-center justify-between px-4 py-3 border-b border-border-color shrink-0">
              <div class="flex items-center gap-2 min-w-0">
                <h3 class="font-bold text-sm text-white">Comments</h3>
                <span class="text-xs text-text-muted tabular-nums">{{ comments().length }}</span>
              </div>
              <button type="button" (click)="closeComments()" aria-label="Close comments" class="w-8 h-8 rounded-full hover:bg-bg-tertiary flex items-center justify-center text-text-muted hover:text-white cursor-pointer transition">
                <mat-icon class="!w-5 !h-5 !text-[20px]">close</mat-icon>
              </button>
            </div>

            <div class="flex-1 overflow-y-auto p-4 flex flex-col gap-4">
              @if (commentsLoading()) {
                <div class="py-12 flex items-center justify-center">
                  <div class="w-7 h-7 rounded-full border-2 border-white/15 border-t-accent-red animate-spin"></div>
                </div>
              } @else if (comments().length === 0) {
                <div class="py-12 text-center text-text-muted text-sm">
                  No comments yet. Be the first to share a thought!
                </div>
              } @else {
                @for (c of comments(); track c.id || $index) {
                  <div class="flex gap-3 items-start">
                    @if (c.authorPhoto) {
                      <img [src]="c.authorPhoto" alt="" referrerPolicy="no-referrer" class="w-8 h-8 rounded-full object-cover shrink-0 bg-bg-tertiary">
                    } @else {
                      <div class="w-8 h-8 rounded-full bg-bg-tertiary flex items-center justify-center text-xs font-bold text-white shrink-0">
                        {{ getInitials(c.authorName) }}
                      </div>
                    }
                    <div class="flex flex-col gap-0.5 min-w-0 flex-1">
                      <div class="flex items-center gap-2 text-xs">
                        <span class="font-semibold text-white truncate">{{ c.authorName }}</span>
                        <span class="text-text-muted shrink-0">{{ timeAgo(c.createdAt) }}</span>
                      </div>
                      <p class="text-[13px] text-white/90 leading-snug break-words">{{ stripHtml(c.content) }}</p>
                      <div class="flex items-center gap-1 text-[11px] text-text-muted mt-1">
                        <mat-icon class="!w-3.5 !h-3.5 !text-[14px]">thumb_up</mat-icon>
                        <span class="tabular-nums">{{ formatViews(c.likes || 0) }}</span>
                      </div>
                    </div>
                  </div>
                }
              }
            </div>

            <form (ngSubmit)="submitComment()" class="p-3 border-t border-border-color flex items-center gap-2 bg-bg-primary shrink-0">
              <input type="text"
                     [(ngModel)]="newCommentText"
                     name="newComment"
                     placeholder="Add a comment..."
                     class="flex-1 bg-bg-secondary border border-border-color rounded-full px-4 py-2 text-sm text-white placeholder-text-muted outline-none focus:border-accent-red transition">
              <button type="submit"
                      [disabled]="!newCommentText.trim()"
                      class="w-9 h-9 rounded-full bg-accent-red hover:bg-accent-red-hover disabled:opacity-40 text-white flex items-center justify-center cursor-pointer transition shrink-0">
                <mat-icon class="!w-[18px] !h-[18px] !text-[18px]">send</mat-icon>
              </button>
            </form>
          </div>
        </div>
      }

      <!-- Toast Feedback -->
      @if (toast()) {
        <div class="fixed bottom-6 left-1/2 -translate-x-1/2 bg-bg-secondary/95 border border-white/15 text-white text-xs font-medium px-4 py-2.5 rounded-full shadow-2xl z-50 pointer-events-none">
          {{ toast() }}
        </div>
      }
    </div>
  `
})
export class ShortsComponent implements OnInit, OnDestroy {
  ys = inject(YoutubeService);
  ytAuth = inject(YoutubeAuthService);
  fb = inject(FirebaseService);
  route = inject(ActivatedRoute);
  sanitizer = inject(DomSanitizer);

  @ViewChildren('scrollContainer') scrollContainer!: QueryList<ElementRef>;

  shorts = signal<ShortWithEmbed[]>([]);
  loading = signal(true);
  loadingMore = signal(false);
  nextPageToken = signal<string | undefined>(undefined);
  activeShortIndex = signal(0);
  isMuted = signal(true);

  likedIds = signal<Set<string>>(new Set());
  dislikedIds = signal<Set<string>>(new Set());
  savedIds = signal<Set<string>>(new Set());
  subscribedIds = signal<Set<string>>(new Set());
  failedAvatars = new Set<string>();

  commentsOpen = signal(false);
  commentsLoading = signal(false);
  activeCommentShort = signal<ShortWithEmbed | null>(null);
  comments = signal<any[]>([]);
  newCommentText = '';

  toast = signal<string | null>(null);
  private toastTimer: any;
  private scrollTimeout: any;

  async ngOnInit() {
    await this.hydrateUserSets();
    await this.loadShorts();
  }

  ngOnDestroy() {
    if (this.scrollTimeout) clearTimeout(this.scrollTimeout);
    if (this.toastTimer) clearTimeout(this.toastTimer);
  }

  @HostListener('window:keydown', ['$event'])
  handleKeydown(event: KeyboardEvent) {
    const tag = (event.target as HTMLElement)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || this.commentsOpen()) return;
    if (event.key === 'ArrowDown' || event.key === 'j' || event.key === 'J') {
      event.preventDefault();
      this.scrollToShort(this.activeShortIndex() + 1);
    } else if (event.key === 'ArrowUp' || event.key === 'k' || event.key === 'K') {
      event.preventDefault();
      this.scrollToShort(this.activeShortIndex() - 1);
    } else if (event.key === 'm' || event.key === 'M') {
      this.toggleMute();
    }
  }

  private buildEmbedUrl(videoId: string, muted: boolean): SafeResourceUrl {
    const muteVal = muted ? 1 : 0;
    return this.sanitizer.bypassSecurityTrustResourceUrl(
      `https://www.youtube-nocookie.com/embed/${videoId}?autoplay=1&mute=${muteVal}&controls=0&loop=1&playlist=${videoId}&rel=0&modestbranding=1&iv_load_policy=3&disablekb=1&fs=0&playsinline=1&enablejsapi=1`
    );
  }

  private async hydrateUserSets() {
    const [liked, saved, subs] = await Promise.all([
      this.fb.getLikedVideos(),
      this.fb.getWatchLater(),
      this.fb.getSubscriptions(),
    ]);
    this.likedIds.set(new Set(liked.map((v: any) => v.id)));
    this.savedIds.set(new Set(saved.map((v: any) => v.id)));
    this.subscribedIds.set(new Set(subs.map((s: any) => s.channelId)));
  }

  async reloadShorts() {
    this.shorts.set([]);
    this.nextPageToken.set(undefined);
    await this.loadShorts();
  }

  async loadShorts(isLoadMore = false) {
    if (isLoadMore) this.loadingMore.set(true);
    else this.loading.set(true);

    try {
      const requestedId = !isLoadMore ? this.route.snapshot.queryParamMap.get('id') : null;
      let query: string | undefined;

      if (!isLoadMore && !requestedId) {
        const history = await this.fb.getWatchHistory();
        if (history.length > 0 && history[0].title) {
          const words = history[0].title.replace(/[^\w\s]/g, '').split(/\s+/).filter((w: string) => w.length > 3);
          if (words.length > 0) query = words.slice(0, 2).join(' ');
        }
      }

      const res = await this.ys.getShorts(15, this.nextPageToken(), query);
      const newShorts: ShortWithEmbed[] = (res.videos || []).map((v) => ({
        ...v,
        safeUrl: this.buildEmbedUrl(v.id, this.isMuted()),
      }));

      // If opened from a channel Short link, prepend that exact Short
      if (requestedId && !newShorts.some((s) => s.id === requestedId)) {
        const details = await this.ys.getVideoDetails(requestedId);
        if (details) {
          newShorts.unshift({ ...details, safeUrl: this.buildEmbedUrl(details.id, this.isMuted()) });
        }
      } else if (requestedId) {
        const idx = newShorts.findIndex((s) => s.id === requestedId);
        if (idx > 0) {
          const [picked] = newShorts.splice(idx, 1);
          newShorts.unshift(picked);
        }
      }

      if (isLoadMore) {
        const existing = new Set(this.shorts().map((s) => s.id));
        const unique = newShorts.filter((s) => !existing.has(s.id));
        this.shorts.update((curr) => [...curr, ...unique]);
      } else {
        this.shorts.set(newShorts);
        this.activeShortIndex.set(0);
      }

      this.nextPageToken.set(res.nextPageToken);
    } catch (e) {
      console.error('Shorts load error:', e);
    } finally {
      this.loading.set(false);
      this.loadingMore.set(false);
    }
  }

  onScroll() {
    if (this.scrollTimeout) clearTimeout(this.scrollTimeout);
    this.scrollTimeout = setTimeout(() => {
      const container = this.scrollContainer?.first?.nativeElement;
      if (!container) return;
      const height = container.clientHeight;
      if (!height) return;
      const idx = Math.round(container.scrollTop / height);
      if (idx !== this.activeShortIndex() && idx >= 0 && idx < this.shorts().length) {
        this.activeShortIndex.set(idx);
        const cur = this.shorts()[idx];
        if (cur) this.fb.addToWatchHistory(cur);
      }
      if (idx >= this.shorts().length - 3 && !this.loadingMore()) {
        this.loadShorts(true);
      }
    }, 90);
  }

  scrollToShort(index: number) {
    if (index < 0 || index >= this.shorts().length) return;
    const container = this.scrollContainer?.first?.nativeElement;
    if (!container) return;
    this.activeShortIndex.set(index);
    container.scrollTo({ top: index * container.clientHeight, behavior: 'smooth' });
  }

  toggleMute() {
    const nextMuted = !this.isMuted();
    this.isMuted.set(nextMuted);
    if (typeof document !== 'undefined') {
      const frame = document.getElementById(`short-frame-${this.activeShortIndex()}`) as HTMLIFrameElement | null;
      if (frame?.contentWindow) {
        frame.contentWindow.postMessage(
          JSON.stringify({ event: 'command', func: nextMuted ? 'mute' : 'unMute', args: [] }),
          '*'
        );
      }
    }
    this.showToast(nextMuted ? 'Muted' : 'Sound on');
  }

  isLiked(id: string): boolean { return this.likedIds().has(id); }
  isDisliked(id: string): boolean { return this.dislikedIds().has(id); }
  isSaved(id: string): boolean { return this.savedIds().has(id); }
  isSubscribed(id: string): boolean { return !!id && this.subscribedIds().has(id); }

  async toggleLike(short: ShortWithEmbed) {
    const liked = await this.fb.toggleLikeVideo(short);
    const next = new Set(this.likedIds());
    if (liked) {
      next.add(short.id);
      const dis = new Set(this.dislikedIds());
      dis.delete(short.id);
      this.dislikedIds.set(dis);
    } else {
      next.delete(short.id);
    }
    this.likedIds.set(next);

    if (this.ytAuth.isConnected()) {
      const res = await this.ytAuth.rateVideo(short.id, liked ? 'like' : 'none');
      if (res.ok) this.showToast(liked ? 'Like synced to YouTube' : 'Like removed on YouTube');
      else if (res.error && res.error !== 'Local video') this.showToast(res.error);
    }
  }

  async toggleDislike(short: ShortWithEmbed) {
    const next = new Set(this.dislikedIds());
    const willDislike = !next.has(short.id);
    if (willDislike) {
      next.add(short.id);
      if (this.likedIds().has(short.id)) {
        this.fb.removeFromLikedVideos(short.id);
        const l = new Set(this.likedIds());
        l.delete(short.id);
        this.likedIds.set(l);
      }
    } else {
      next.delete(short.id);
    }
    this.dislikedIds.set(next);

    if (this.ytAuth.isConnected()) {
      const res = await this.ytAuth.rateVideo(short.id, willDislike ? 'dislike' : 'none');
      if (res.ok) this.showToast(willDislike ? 'Dislike synced to YouTube' : 'Rating cleared on YouTube');
      else if (res.error && res.error !== 'Local video') this.showToast(res.error);
    }
  }

  async toggleWatchLater(short: ShortWithEmbed) {
    const saved = await this.fb.toggleWatchLater(short);
    const next = new Set(this.savedIds());
    if (saved) next.add(short.id);
    else next.delete(short.id);
    this.savedIds.set(next);
    this.showToast(saved ? 'Saved to Watch Later' : 'Removed from Watch Later');
  }

  async toggleSubscribe(short: ShortWithEmbed) {
    if (!short.uploaderId) return;
    const isNowSub = await this.fb.toggleSubscription(short.uploaderId, short.uploaderName, short.uploaderPhoto);
    const next = new Set(this.subscribedIds());
    if (isNowSub) next.add(short.uploaderId);
    else next.delete(short.uploaderId);
    this.subscribedIds.set(next);

    if (this.ytAuth.isConnected() && short.uploaderId.startsWith('UC')) {
      const res = await this.ytAuth.syncSubscription(short.uploaderId, isNowSub);
      this.showToast(res.ok ? (isNowSub ? `Subscribed to ${short.uploaderName} on YouTube` : 'Unsubscribed on YouTube') : (res.error || (isNowSub ? `Subscribed locally to ${short.uploaderName}` : `Unsubscribed locally`)));
    } else {
      this.showToast(isNowSub ? `Subscribed to ${short.uploaderName}` : `Unsubscribed from ${short.uploaderName}`);
    }
  }

  async shareShort(short: ShortWithEmbed) {
    const shareUrl = `${window.location.origin}/watch/${short.id}`;
    try {
      if (navigator.clipboard) {
        await navigator.clipboard.writeText(shareUrl);
        this.showToast('Link copied to clipboard');
      } else {
        this.showToast('Share URL ready in address bar');
      }
    } catch {
      this.showToast('Could not copy link');
    }
  }

  async openComments(short: ShortWithEmbed) {
    this.activeCommentShort.set(short);
    this.commentsOpen.set(true);
    this.commentsLoading.set(true);
    try {
      const [localComments, ytComments] = await Promise.all([
        this.fb.getComments(short.id),
        this.ys.getComments(short.id, 25).catch(() => []),
      ]);
      this.comments.set([...localComments, ...ytComments]);
    } catch {
      this.comments.set([]);
    } finally {
      this.commentsLoading.set(false);
    }
  }

  closeComments() {
    this.commentsOpen.set(false);
  }

  async submitComment() {
    const text = this.newCommentText.trim();
    const short = this.activeCommentShort();
    if (!text || !short) return;
    this.newCommentText = '';

    if (this.ytAuth.isConnected()) {
      const res = await this.ytAuth.postComment(short.id, text);
      if (res.ok && res.comment) {
        this.comments.update((curr) => [res.comment, ...curr]);
        this.showToast('Comment posted to YouTube');
        return;
      }
      await this.fb.addComment(short.id, text);
      const updatedLocal = await this.fb.getComments(short.id);
      const existingYt = this.comments().filter((c) => !String(c.id || '').startsWith('c_'));
      this.comments.set([...updatedLocal, ...existingYt]);
      this.showToast(res.error || 'Saved locally — YouTube comment failed');
      return;
    }

    await this.fb.addComment(short.id, text);
    const updatedLocal = await this.fb.getComments(short.id);
    const existingYt = this.comments().filter((c) => !String(c.id || '').startsWith('c_'));
    this.comments.set([...updatedLocal, ...existingYt]);
    this.showToast('Comment saved locally');
  }

  hasAvatarError(id: string): boolean { return !!id && this.failedAvatars.has(id); }
  markAvatarError(id: string) { if (id) this.failedAvatars.add(id); }

  getInitials(name?: string): string {
    if (!name) return 'C';
    const parts = name.trim().split(/\s+/);
    if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
    return name.slice(0, 2).toUpperCase();
  }

  stripHtml(input: string): string {
    return (input || '').replace(/<[^>]+>/g, ' ').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&').trim();
  }

  formatViews(views: number): string {
    if (!views) return '0';
    if (views >= 1_000_000) return (views / 1_000_000).toFixed(1) + 'M';
    if (views >= 1_000) return (views / 1_000).toFixed(1) + 'K';
    return views.toString();
  }

  timeAgo(ts: number): string {
    if (!ts) return '';
    try {
      return formatDistanceToNow(ts, { addSuffix: true }).replace('about ', '');
    } catch {
      return '';
    }
  }

  private showToast(msg: string) {
    this.toast.set(msg);
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => this.toast.set(null), 2400);
  }
}
