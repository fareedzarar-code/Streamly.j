/* eslint-disable @typescript-eslint/no-explicit-any */
import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { MatIconModule } from '@angular/material/icon';
import { FirebaseService, UserProfile } from './firebase.service';
import { YoutubeService, YoutubeVideo } from './youtube.service';
import { YoutubeAuthService } from './youtube-auth.service';
import { formatDistanceToNow } from 'date-fns';

type ChannelTab = 'home' | 'videos' | 'shorts' | 'live' | 'playlists' | 'community' | 'about';
type SortMode = 'latest' | 'popular' | 'oldest';

@Component({
  selector: 'app-channel',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, MatIconModule],
  template: `
    <div class="animate-page-in w-full flex flex-col pb-24 text-text-main">

      <!-- Banner -->
      <div class="w-full h-36 sm:h-48 lg:h-60 relative overflow-hidden bg-gradient-to-br from-[#161b24] via-[#101319] to-[#121926] border-b border-border-color">
        @if (bannerUrl()) {
          <img [src]="bannerUrl()"
               [alt]="channelName() + ' banner'"
               referrerPolicy="no-referrer"
               class="w-full h-full object-cover">
          <div class="absolute inset-0 bg-gradient-to-t from-bg-primary via-black/20 to-black/10"></div>
        } @else {
          <div class="absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,rgba(59,130,246,0.18),transparent_55%),radial-gradient(ellipse_at_bottom_left,rgba(148,163,184,0.12),transparent_60%)]"></div>
        }
      </div>

      <!-- Channel Header -->
      <div class="max-w-7xl w-full mx-auto px-4 md:px-8 pt-6 pb-4 flex flex-col md:flex-row items-center md:items-start gap-6">
        <div class="w-24 h-24 md:w-32 md:h-32 rounded-full overflow-hidden shrink-0 border-4 border-bg-primary shadow-2xl bg-bg-tertiary flex items-center justify-center">
          @if (avatarUrl() && !avatarFailed()) {
            <img [src]="avatarUrl()"
                 (error)="avatarFailed.set(true)"
                 referrerPolicy="no-referrer"
                 [alt]="channelName()"
                 class="w-full h-full object-cover">
          } @else {
            <span class="text-3xl md:text-4xl font-extrabold text-white/90 uppercase">{{ getInitials(channelName()) }}</span>
          }
        </div>

        <div class="flex flex-col items-center md:items-start flex-grow min-w-0 text-center md:text-left">
          <div class="flex items-center justify-center md:justify-start gap-2 max-w-full">
            <h1 class="text-2xl md:text-3xl font-extrabold tracking-tight text-white truncate">
              {{ channelName() }}
            </h1>
            @if (subscriberCount() >= 100000) {
              <mat-icon class="!w-5 !h-5 !text-[20px] text-white/85 shrink-0" title="Verified creator">verified</mat-icon>
            }
          </div>
          <div class="text-text-muted text-xs sm:text-sm mt-1.5 flex flex-wrap items-center justify-center md:justify-start gap-x-2 gap-y-1">
            @if (handle()) {
              <span class="font-medium text-white/85">{{ handle() }}</span>
              <span>&middot;</span>
            }
            <span class="tabular-nums">{{ subscriberDisplay() }}</span>
            @if (videoCountDisplay()) {
              <span>&middot;</span>
              <span class="tabular-nums">{{ videoCountDisplay() }}</span>
            }
          </div>
          @if (description()) {
            <p class="text-text-muted text-xs sm:text-sm mt-2 max-w-2xl line-clamp-2 leading-relaxed">
              {{ description() }}
            </p>
            <button type="button"
                    (click)="switchTab('about')"
                    class="text-xs font-semibold text-white/80 hover:text-white mt-1 cursor-pointer">
              ...more
            </button>
          }
        </div>

        <div class="flex items-center gap-2 shrink-0 flex-wrap justify-center">
          <button type="button"
                  (click)="toggleSubscribe()"
                  class="font-bold text-sm px-6 py-2.5 rounded-full transition cursor-pointer active:scale-95 shadow-lg"
                  [ngClass]="isSubscribed() ? 'bg-bg-tertiary text-white hover:bg-white/15 border border-white/10' : 'bg-white text-black hover:bg-zinc-200'">
            {{ isSubscribed() ? 'Subscribed' : 'Subscribe' }}
          </button>
          @if (!isLocal() && channelId().startsWith('UC')) {
            <a [href]="'https://www.youtube.com/channel/' + channelId()"
               target="_blank"
               rel="noopener noreferrer"
               title="Open channel on YouTube"
               class="h-10 px-4 rounded-full bg-bg-secondary hover:bg-bg-tertiary border border-border-color flex items-center gap-1.5 text-xs font-semibold text-white/90 hover:text-white transition">
              <span>YouTube</span>
              <mat-icon class="!w-3.5 !h-3.5 !text-[15px]">open_in_new</mat-icon>
            </a>
          }
          <button type="button"
                  (click)="copyChannelLink()"
                  aria-label="Share channel"
                  title="Copy channel link"
                  class="w-10 h-10 rounded-full bg-bg-secondary hover:bg-bg-tertiary border border-border-color flex items-center justify-center text-white cursor-pointer transition">
            <mat-icon class="!w-[18px] !h-[18px] !text-[18px]">share</mat-icon>
          </button>
        </div>
      </div>

      <!-- Sticky Tab Navigation -->
      <div class="border-b border-border-color sticky top-0 z-20 bg-bg-primary/95 backdrop-blur-md">
        <div class="max-w-7xl mx-auto px-4 md:px-8 flex gap-1 sm:gap-2 overflow-x-auto no-scrollbar">
          @for (tab of tabList; track tab.id) {
            <button type="button"
                    (click)="switchTab(tab.id)"
                    class="px-4 py-3 text-sm font-semibold border-b-2 transition cursor-pointer whitespace-nowrap"
                    [ngClass]="activeTab() === tab.id ? 'border-accent-red text-white' : 'border-transparent text-text-muted hover:text-white'">
              {{ tab.label }}
            </button>
          }
        </div>
      </div>

      <!-- Tab Content -->
      <div class="max-w-7xl w-full mx-auto px-4 md:px-8 mt-6">

        @if (tabLoading()) {
          <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 animate-pulse">
            @for (i of [1,2,3,4,5,6,7,8]; track i) {
              <div class="flex flex-col gap-2">
                <div class="w-full aspect-video rounded-xl bg-bg-secondary"></div>
                <div class="h-4 bg-bg-secondary rounded w-5/6"></div>
                <div class="h-3 bg-bg-secondary rounded w-1/2"></div>
              </div>
            }
          </div>
        }

        <!-- HOME TAB -->
        @else if (activeTab() === 'home') {
          <div class="flex flex-col gap-10">
            @if (videos().length > 0) {
              <!-- Featured Latest Video Hero -->
              <a [routerLink]="['/watch', videos()[0].id]" class="group grid grid-cols-1 lg:grid-cols-5 gap-5 bg-bg-secondary/60 hover:bg-bg-secondary border border-border-color rounded-2xl p-4 transition">
                <div class="lg:col-span-3 relative aspect-video rounded-xl overflow-hidden bg-bg-tertiary">
                  <img [src]="videos()[0].thumbnailUrl" [alt]="videos()[0].title" referrerPolicy="no-referrer" class="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300">
                  @if (videos()[0].duration) {
                    <div class="absolute bottom-2 right-2 bg-black/85 font-mono tabular-nums text-white px-2 py-0.5 rounded text-xs font-semibold">
                      {{ formatDuration(videos()[0].duration!) }}
                    </div>
                  }
                </div>
                <div class="lg:col-span-2 flex flex-col justify-center gap-2.5">
                  <span class="text-[11px] font-bold uppercase tracking-wider text-accent-red">Latest upload</span>
                  <h2 class="text-lg md:text-xl font-bold text-white group-hover:text-accent-red transition-colors line-clamp-2 leading-snug">
                    {{ videos()[0].title }}
                  </h2>
                  <div class="text-xs text-text-muted flex items-center gap-1.5 tabular-nums">
                    @if (videos()[0].views) {
                      <span>{{ formatCompact(videos()[0].views) }} views</span>
                      <span>&middot;</span>
                    }
                    <span>{{ videos()[0].publishedText || timeAgo(videos()[0].createdAt) }}</span>
                  </div>
                  @if (videos()[0].description) {
                    <p class="text-xs sm:text-sm text-text-muted line-clamp-3 leading-relaxed mt-1">{{ videos()[0].description }}</p>
                  }
                </div>
              </a>

              <!-- Videos Shelf -->
              @if (videos().length > 1) {
                <section>
                  <div class="flex items-center justify-between mb-4">
                    <h2 class="text-lg font-bold">Videos</h2>
                    <button type="button" (click)="switchTab('videos')" class="text-xs font-semibold text-text-muted hover:text-white cursor-pointer flex items-center gap-1">
                      <span>View all</span>
                      <mat-icon class="!w-4 !h-4 !text-[16px]">chevron_right</mat-icon>
                    </button>
                  </div>
                  <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                    @for (video of videos().slice(1, 9); track video.id) {
                      <a [routerLink]="['/watch', video.id]" class="group flex flex-col gap-2">
                        <div class="relative aspect-video rounded-xl overflow-hidden bg-bg-secondary ring-1 ring-white/5">
                          <img [src]="video.thumbnailUrl" [alt]="video.title" referrerPolicy="no-referrer" class="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300">
                          @if (video.duration) {
                            <div class="absolute bottom-1.5 right-1.5 bg-black/85 font-mono tabular-nums text-white px-1.5 py-0.5 rounded text-[11px] font-semibold">
                              {{ formatDuration(video.duration) }}
                            </div>
                          }
                        </div>
                        <h3 class="font-semibold text-sm text-white group-hover:text-accent-red line-clamp-2 leading-snug transition-colors">{{ video.title }}</h3>
                        <div class="text-[11px] text-text-muted flex items-center gap-1.5 tabular-nums">
                          @if (video.views) {
                            <span>{{ formatCompact(video.views) }} views</span>
                            <span>&middot;</span>
                          }
                          <span>{{ video.publishedText || timeAgo(video.createdAt) }}</span>
                        </div>
                      </a>
                    }
                  </div>
                </section>
              }
            }

            <!-- Shorts Shelf -->
            @if (shorts().length > 0) {
              <section>
                <div class="flex items-center justify-between mb-4">
                  <h2 class="text-lg font-bold flex items-center gap-1.5">
                    <mat-icon class="!w-5 !h-5 !text-[20px] text-accent-red">bolt</mat-icon>
                    <span>Shorts</span>
                  </h2>
                  <button type="button" (click)="switchTab('shorts')" class="text-xs font-semibold text-text-muted hover:text-white cursor-pointer flex items-center gap-1">
                    <span>View all</span>
                    <mat-icon class="!w-4 !h-4 !text-[16px]">chevron_right</mat-icon>
                  </button>
                </div>
                <div class="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3">
                  @for (short of shorts().slice(0, 6); track short.id) {
                    <a [routerLink]="['/shorts']" [queryParams]="{id: short.id}" class="group flex flex-col gap-2">
                      <div class="relative aspect-[9/16] rounded-xl overflow-hidden bg-bg-secondary ring-1 ring-white/5">
                        <img [src]="short.thumbnailUrl" [alt]="short.title" referrerPolicy="no-referrer" class="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300">
                      </div>
                      <h3 class="text-xs font-semibold text-white group-hover:text-accent-red line-clamp-2 leading-snug transition-colors">{{ short.title }}</h3>
                      <span class="text-[11px] text-text-muted tabular-nums">{{ formatCompact(short.views) }} views</span>
                    </a>
                  }
                </div>
              </section>
            }

            <!-- Playlists Shelf -->
            @if (playlists().length > 0) {
              <section>
                <div class="flex items-center justify-between mb-4">
                  <h2 class="text-lg font-bold">Playlists</h2>
                  <button type="button" (click)="switchTab('playlists')" class="text-xs font-semibold text-text-muted hover:text-white cursor-pointer flex items-center gap-1">
                    <span>View all</span>
                    <mat-icon class="!w-4 !h-4 !text-[16px]">chevron_right</mat-icon>
                  </button>
                </div>
                <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  @for (pl of playlists().slice(0, 4); track pl.id) {
                    <div class="group flex flex-col gap-2 bg-bg-secondary/60 border border-border-color rounded-xl p-2.5 hover:border-white/20 transition">
                      <div class="relative aspect-video rounded-lg overflow-hidden bg-bg-tertiary flex items-center justify-center">
                        @if (pl.thumbnailUrl) {
                          <img [src]="pl.thumbnailUrl" [alt]="pl.title" referrerPolicy="no-referrer" class="w-full h-full object-cover">
                        } @else {
                          <mat-icon class="!w-9 !h-9 !text-[36px] text-text-muted/40">playlist_play</mat-icon>
                        }
                        <div class="absolute bottom-1.5 right-1.5 bg-black/85 text-white px-2 py-0.5 rounded text-[11px] font-mono tabular-nums font-semibold">
                          {{ pl.videoCountText || (pl.videoCount + ' videos') }}
                        </div>
                      </div>
                      <h3 class="text-sm font-semibold text-white line-clamp-2">{{ pl.title }}</h3>
                    </div>
                  }
                </div>
              </section>
            }

            @if (videos().length === 0 && shorts().length === 0 && playlists().length === 0) {
              <div class="py-20 text-center text-text-muted text-sm">
                This channel has no public uploads to display yet.
              </div>
            }
          </div>
        }

        <!-- VIDEOS TAB -->
        @else if (activeTab() === 'videos') {
          <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5">
            <div class="flex items-center gap-2">
              @for (s of sortModes; track s.id) {
                <button type="button"
                        (click)="setSort(s.id)"
                        class="px-3.5 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer transition"
                        [ngClass]="sortMode() === s.id ? 'bg-white text-black border-transparent' : 'bg-bg-secondary text-text-main border-border-color hover:bg-bg-tertiary'">
                  {{ s.label }}
                </button>
              }
            </div>
            <div class="relative flex items-center w-full sm:w-64">
              <mat-icon class="!w-4 !h-4 !text-[16px] text-text-muted absolute left-3 pointer-events-none">search</mat-icon>
              <input type="text"
                     [ngModel]="videoFilter()"
                     (ngModelChange)="videoFilter.set($event)"
                     placeholder="Filter channel videos..."
                     class="w-full bg-bg-secondary border border-border-color focus:border-accent-red rounded-full pl-9 pr-4 py-1.5 text-xs text-white placeholder-text-muted outline-none transition">
            </div>
          </div>

          @if (filteredChannelVideos().length === 0) {
            <div class="py-20 text-center text-text-muted text-sm">
              {{ videoFilter() ? 'No loaded videos match "' + videoFilter() + '".' : 'No videos found for this channel.' }}
            </div>
          } @else {
            <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-x-4 gap-y-8">
              @for (video of filteredChannelVideos(); track video.id) {
                <a [routerLink]="['/watch', video.id]" class="flex flex-col gap-2 group">
                  <div class="relative aspect-video rounded-xl overflow-hidden bg-bg-secondary ring-1 ring-white/5">
                    <img [src]="video.thumbnailUrl" [alt]="video.title" referrerPolicy="no-referrer" class="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300">
                    @if (video.duration) {
                      <div class="absolute bottom-2 right-2 bg-black/85 font-mono tabular-nums text-white px-1.5 py-0.5 rounded text-[11px] font-semibold">
                        {{ formatDuration(video.duration) }}
                      </div>
                    }
                  </div>
                  <h3 class="font-semibold text-sm text-white group-hover:text-accent-red line-clamp-2 leading-snug transition-colors">{{ video.title }}</h3>
                  <div class="text-xs text-text-muted flex items-center gap-1.5 tabular-nums">
                    @if (video.views) {
                      <span>{{ formatCompact(video.views) }} views</span>
                      <span>&middot;</span>
                    }
                    <span>{{ video.publishedText || timeAgo(video.createdAt) }}</span>
                  </div>
                </a>
              }
            </div>
            <div class="mt-8 flex flex-col items-center gap-2.5">
              <span class="text-xs text-text-muted tabular-nums">Showing {{ filteredChannelVideos().length }} of {{ videos().length }} loaded videos</span>
              @if (nextPageToken()) {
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
              }
            </div>
          }
        }

        <!-- SHORTS TAB -->
        @else if (activeTab() === 'shorts') {
          @if (shorts().length === 0) {
            <div class="py-20 text-center text-text-muted text-sm">This channel hasn't posted any Shorts yet.</div>
          } @else {
            <div class="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-4">
              @for (short of shorts(); track short.id) {
                <a [routerLink]="['/shorts']" [queryParams]="{id: short.id}" class="group flex flex-col gap-2">
                  <div class="relative aspect-[9/16] rounded-xl overflow-hidden bg-bg-secondary ring-1 ring-white/5">
                    <img [src]="short.thumbnailUrl" [alt]="short.title" referrerPolicy="no-referrer" class="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300">
                  </div>
                  <h3 class="text-[13px] font-semibold text-white group-hover:text-accent-red line-clamp-2 leading-snug transition-colors">{{ short.title }}</h3>
                  <span class="text-[11px] text-text-muted tabular-nums">{{ formatCompact(short.views) }} views</span>
                </a>
              }
            </div>
            <div class="mt-8 flex flex-col items-center gap-2.5">
              <span class="text-xs text-text-muted tabular-nums">Showing {{ shorts().length }} loaded Shorts</span>
              @if (nextPageToken()) {
                <button type="button"
                        (click)="loadMore()"
                        [disabled]="loadingMore()"
                        class="px-6 py-2.5 rounded-full bg-bg-secondary hover:bg-bg-tertiary border border-border-color text-sm font-semibold text-white cursor-pointer transition flex items-center gap-2 disabled:opacity-60">
                  @if (loadingMore()) {
                    <mat-icon class="!w-4 !h-4 !text-[16px] animate-spin">sync</mat-icon>
                    <span>Loading...</span>
                  } @else {
                    <span>Load more Shorts</span>
                  }
                </button>
              }
            </div>
          }
        }

        <!-- LIVE TAB -->
        @else if (activeTab() === 'live') {
          @if (liveStreams().length === 0) {
            <div class="py-20 text-center text-text-muted text-sm flex flex-col items-center gap-2">
              <mat-icon class="!w-12 !h-12 !text-[48px] opacity-25">sensors</mat-icon>
              <span>No live streams or replays found for this channel.</span>
            </div>
          } @else {
            <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-x-4 gap-y-8">
              @for (video of liveStreams(); track video.id) {
                <a [routerLink]="['/watch', video.id]" class="flex flex-col gap-2 group">
                  <div class="relative aspect-video rounded-xl overflow-hidden bg-bg-secondary ring-1 ring-white/5">
                    <img [src]="video.thumbnailUrl" [alt]="video.title" referrerPolicy="no-referrer" class="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300">
                    @if (video.isLive || video.durationString === 'LIVE') {
                      <div class="absolute bottom-2 right-2 bg-accent-red text-white px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider flex items-center gap-1">
                        <span class="w-1.5 h-1.5 rounded-full bg-white animate-pulse"></span>
                        LIVE
                      </div>
                    } @else if (video.duration) {
                      <div class="absolute bottom-2 right-2 bg-black/85 font-mono tabular-nums text-white px-1.5 py-0.5 rounded text-[11px] font-semibold">
                        {{ formatDuration(video.duration) }}
                      </div>
                    }
                  </div>
                  <h3 class="font-semibold text-sm text-white group-hover:text-accent-red line-clamp-2 leading-snug transition-colors">{{ video.title }}</h3>
                  <div class="text-xs text-text-muted flex items-center gap-1.5 tabular-nums">
                    @if (video.views) {
                      <span>{{ formatCompact(video.views) }} views</span>
                      <span>&middot;</span>
                    }
                    <span>{{ video.publishedText || timeAgo(video.createdAt) }}</span>
                  </div>
                </a>
              }
            </div>
            <div class="mt-8 flex flex-col items-center gap-2.5">
              <span class="text-xs text-text-muted tabular-nums">Showing {{ liveStreams().length }} loaded streams</span>
              @if (nextPageToken()) {
                <button type="button"
                        (click)="loadMore()"
                        [disabled]="loadingMore()"
                        class="px-6 py-2.5 rounded-full bg-bg-secondary hover:bg-bg-tertiary border border-border-color text-sm font-semibold text-white cursor-pointer transition flex items-center gap-2 disabled:opacity-60">
                  @if (loadingMore()) {
                    <mat-icon class="!w-4 !h-4 !text-[16px] animate-spin">sync</mat-icon>
                    <span>Loading...</span>
                  } @else {
                    <span>Load more streams</span>
                  }
                </button>
              }
            </div>
          }
        }

        <!-- PLAYLISTS TAB -->
        @else if (activeTab() === 'playlists') {
          @if (playlists().length === 0) {
            <div class="py-20 text-center text-text-muted text-sm flex flex-col items-center gap-2">
              <mat-icon class="!w-12 !h-12 !text-[48px] opacity-25">playlist_play</mat-icon>
              <span>No public playlists found for this channel.</span>
            </div>
          } @else {
            <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
              @for (pl of playlists(); track pl.id) {
                <div class="flex flex-col gap-2 bg-bg-secondary/70 border border-border-color rounded-xl p-2.5 hover:border-white/20 transition">
                  <div class="relative aspect-video rounded-lg overflow-hidden bg-bg-tertiary flex items-center justify-center">
                    @if (pl.thumbnailUrl) {
                      <img [src]="pl.thumbnailUrl" [alt]="pl.title" referrerPolicy="no-referrer" class="w-full h-full object-cover">
                    } @else {
                      <mat-icon class="!w-10 !h-10 !text-[40px] text-text-muted/40">playlist_play</mat-icon>
                    }
                    <div class="absolute bottom-2 right-2 bg-black/85 text-white px-2 py-0.5 rounded text-[11px] font-mono tabular-nums font-semibold">
                      {{ pl.videoCountText || (pl.videoCount + ' videos') }}
                    </div>
                  </div>
                  <h3 class="font-semibold text-sm text-white line-clamp-2 leading-snug">{{ pl.title }}</h3>
                  <a [href]="'https://www.youtube.com/playlist?list=' + pl.id"
                     target="_blank"
                     rel="noopener noreferrer"
                     class="text-[11px] font-semibold text-text-muted hover:text-accent-red transition flex items-center gap-1 mt-auto">
                    <span>Open playlist</span>
                    <mat-icon class="!w-3.5 !h-3.5 !text-[14px]">open_in_new</mat-icon>
                  </a>
                </div>
              }
            </div>
          }
        }

        <!-- COMMUNITY TAB -->
        @else if (activeTab() === 'community') {
          @if (communityPosts().length === 0) {
            <div class="py-20 text-center text-text-muted text-sm flex flex-col items-center gap-2">
              <mat-icon class="!w-12 !h-12 !text-[48px] opacity-25">forum</mat-icon>
              <span>No community posts available from this creator.</span>
            </div>
          } @else {
            <div class="max-w-2xl flex flex-col gap-5">
              @for (post of communityPosts(); track post.id) {
                <article class="bg-bg-secondary border border-border-color rounded-2xl p-4 sm:p-5 flex flex-col gap-3">
                  <div class="flex items-center gap-3">
                    @if (post.authorPhoto || avatarUrl()) {
                      <img [src]="post.authorPhoto || avatarUrl()" alt="" referrerPolicy="no-referrer" class="w-10 h-10 rounded-full object-cover bg-bg-tertiary">
                    } @else {
                      <div class="w-10 h-10 rounded-full bg-bg-tertiary flex items-center justify-center text-xs font-bold text-white uppercase">
                        {{ getInitials(post.authorName) }}
                      </div>
                    }
                    <div class="flex flex-col">
                      <span class="font-bold text-sm text-white">{{ post.authorName }}</span>
                      <span class="text-xs text-text-muted">{{ post.publishedTimeText }}</span>
                    </div>
                  </div>

                  @if (post.text) {
                    <p class="text-sm text-white/92 whitespace-pre-line leading-relaxed">{{ post.text }}</p>
                  }

                  @if (post.pollChoices?.length) {
                    <div class="flex flex-col gap-2 mt-1">
                      @for (choice of post.pollChoices; track choice) {
                        <div class="px-3.5 py-2 rounded-lg bg-bg-primary border border-border-color text-xs text-white/90">
                          {{ choice }}
                        </div>
                      }
                    </div>
                  }

                  @if (post.images?.length) {
                    <div class="grid gap-2 mt-1" [ngClass]="post.images.length > 1 ? 'grid-cols-2' : 'grid-cols-1'">
                      @for (img of post.images; track img) {
                        <img [src]="img" alt="" referrerPolicy="no-referrer" class="w-full max-h-[420px] object-cover rounded-xl bg-bg-tertiary">
                      }
                    </div>
                  }

                  @if (post.attachedVideo) {
                    <a [routerLink]="['/watch', post.attachedVideo.id]" class="flex flex-col sm:flex-row gap-3 p-2.5 bg-bg-primary border border-border-color rounded-xl hover:border-white/20 transition group">
                      <div class="w-full sm:w-44 aspect-video rounded-lg overflow-hidden shrink-0 bg-bg-tertiary">
                        <img [src]="post.attachedVideo.thumbnailUrl" alt="" referrerPolicy="no-referrer" class="w-full h-full object-cover">
                      </div>
                      <div class="flex flex-col justify-center min-w-0">
                        <h4 class="text-sm font-semibold text-white group-hover:text-accent-red line-clamp-2 transition">{{ post.attachedVideo.title }}</h4>
                        <span class="text-xs text-text-muted mt-1">{{ post.attachedVideo.uploaderName }}</span>
                      </div>
                    </a>
                  }

                  <div class="flex items-center gap-2 text-xs text-text-muted pt-1 border-t border-border-color/60">
                    <mat-icon class="!w-4 !h-4 !text-[16px]">thumb_up</mat-icon>
                    <span class="tabular-nums">{{ post.voteCountText || '0' }}</span>
                  </div>
                </article>
              }
            </div>
          }
        }

        <!-- ABOUT TAB -->
        @else if (activeTab() === 'about') {
          <div class="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div class="lg:col-span-2 bg-bg-secondary border border-border-color rounded-2xl p-6 flex flex-col gap-3">
              <h2 class="text-lg font-bold">Description</h2>
              <p class="text-sm text-white/85 whitespace-pre-line leading-relaxed">
                {{ description() || 'No description provided by this channel.' }}
              </p>
            </div>
            <div class="bg-bg-secondary border border-border-color rounded-2xl p-6 flex flex-col gap-4 h-fit">
              <h2 class="text-lg font-bold">Channel Details</h2>
              <div class="flex flex-col gap-3 text-sm border-t border-border-color pt-3">
                @if (handle()) {
                  <div class="flex justify-between gap-2">
                    <span class="text-text-muted">Handle</span>
                    <span class="font-medium text-white truncate">{{ handle() }}</span>
                  </div>
                }
                <div class="flex justify-between gap-2">
                  <span class="text-text-muted">Subscribers</span>
                  <span class="font-medium text-white tabular-nums">{{ subscriberDisplay() }}</span>
                </div>
                @if (videoCountDisplay()) {
                  <div class="flex justify-between gap-2">
                    <span class="text-text-muted">Videos</span>
                    <span class="font-medium text-white tabular-nums">{{ videoCountDisplay() }}</span>
                  </div>
                }
                @if (viewCount()) {
                  <div class="flex justify-between gap-2">
                    <span class="text-text-muted">Total views</span>
                    <span class="font-medium text-white tabular-nums">{{ formatCompact(viewCount()) }}</span>
                  </div>
                }
                @if (joinedDate()) {
                  <div class="flex justify-between gap-2">
                    <span class="text-text-muted">Joined</span>
                    <span class="font-medium text-white">{{ formatJoined(joinedDate()) }}</span>
                  </div>
                }
              </div>
              <button type="button" (click)="copyChannelLink()" class="mt-2 w-full py-2.5 rounded-full bg-bg-tertiary hover:bg-white/15 text-xs font-semibold text-white cursor-pointer transition flex items-center justify-center gap-2">
                <mat-icon class="!w-4 !h-4 !text-[16px]">link</mat-icon>
                <span>Copy channel link</span>
              </button>
            </div>
          </div>
        }
      </div>

      @if (toast()) {
        <div class="fixed bottom-6 left-1/2 -translate-x-1/2 bg-bg-secondary/95 border border-white/15 text-white text-xs font-medium px-4 py-2.5 rounded-full shadow-2xl z-50 pointer-events-none">
          {{ toast() }}
        </div>
      }
    </div>
  `
})
export class ChannelComponent implements OnInit {
  fb = inject(FirebaseService);
  ys = inject(YoutubeService);
  ytAuth = inject(YoutubeAuthService);
  route = inject(ActivatedRoute);
  router = inject(Router);

  tabList: { id: ChannelTab; label: string }[] = [
    { id: 'home', label: 'Home' },
    { id: 'videos', label: 'Videos' },
    { id: 'shorts', label: 'Shorts' },
    { id: 'live', label: 'Live' },
    { id: 'playlists', label: 'Playlists' },
    { id: 'community', label: 'Community' },
    { id: 'about', label: 'About' },
  ];

  sortModes: { id: SortMode; label: string }[] = [
    { id: 'latest', label: 'Latest' },
    { id: 'popular', label: 'Popular' },
    { id: 'oldest', label: 'Oldest' },
  ];

  channelId = signal('');
  activeTab = signal<ChannelTab>('home');
  sortMode = signal<SortMode>('latest');
  tabLoading = signal(true);
  isLocal = signal(false);

  channelName = signal('Creator');
  handle = signal('');
  description = signal('');
  avatarUrl = signal('');
  bannerUrl = signal('');
  avatarFailed = signal(false);
  subscriberCount = signal(0);
  subscriberText = signal('');
  videoCount = signal(0);
  videoCountText = signal('');
  viewCount = signal(0);
  joinedDate = signal('');

  isSubscribed = signal(false);
  videos = signal<YoutubeVideo[]>([]);
  shorts = signal<YoutubeVideo[]>([]);
  liveStreams = signal<YoutubeVideo[]>([]);
  playlists = signal<any[]>([]);
  communityPosts = signal<any[]>([]);
  nextPageToken = signal('');
  loadingMore = signal(false);
  videoFilter = signal('');
  toast = signal<string | null>(null);
  private toastTimer: any;

  filteredChannelVideos = computed(() => {
    const q = this.videoFilter().trim().toLowerCase();
    if (!q) return this.videos();
    return this.videos().filter((v) =>
      (v.title || '').toLowerCase().includes(q) || (v.description || '').toLowerCase().includes(q)
    );
  });

  subscriberDisplay(): string {
    if (this.subscriberText()) return this.subscriberText();
    return `${this.formatCompact(this.subscriberCount())} subscribers`;
  }

  videoCountDisplay(): string {
    if (this.videoCountText()) return this.videoCountText();
    if (this.videoCount() > 0) return `${this.formatCompact(this.videoCount())} videos`;
    return '';
  }

  ngOnInit() {
    this.route.paramMap.subscribe(async (params) => {
      const id = params.get('id');
      if (!id) return;
      this.channelId.set(id);
      this.avatarFailed.set(false);
      this.isLocal.set(id.startsWith('user_') || id === 'local_user');

      const tabParam = this.route.snapshot.queryParamMap.get('tab') as ChannelTab | null;
      if (tabParam && this.tabList.some((t) => t.id === tabParam)) {
        this.activeTab.set(tabParam);
      } else {
        this.activeTab.set('home');
      }

      this.isSubscribed.set(await this.fb.checkSubscription(id));
      await this.loadTab(this.activeTab());
    });
  }

  async switchTab(tab: ChannelTab) {
    if (this.activeTab() === tab && !this.tabLoading()) return;
    this.activeTab.set(tab);
    this.router.navigate([], { relativeTo: this.route, queryParams: { tab }, replaceUrl: true });
    await this.loadTab(tab);
  }

  async setSort(sort: SortMode) {
    if (this.sortMode() === sort) return;
    this.sortMode.set(sort);
    await this.loadTab('videos');
  }

  private async loadTab(tab: ChannelTab) {
    const id = this.channelId();
    if (!id) return;

    this.tabLoading.set(true);
    this.nextPageToken.set('');
    try {
      if (this.isLocal()) {
        const localProfile: UserProfile | null = await this.fb.getUserProfile(id);
        this.channelName.set(localProfile?.displayName || 'Local Creator');
        this.description.set(localProfile?.bio || 'Local Streamly studio channel.');
        this.avatarUrl.set(localProfile?.photoURL || '');
        this.subscriberCount.set(localProfile?.subscriberCount || 0);
        const localVids = await this.fb.getUserVideos(id);
        this.videos.set(localVids as any);
        this.shorts.set([]);
        this.liveStreams.set([]);
        this.playlists.set([]);
        this.communityPosts.set([]);
        return;
      }

      const data = await this.ys.getFullChannel(id, tab, this.sortMode());
      if (data?.channel) {
        this.channelName.set(data.channel.title || 'Creator');
        this.handle.set(data.channel.handle || '');
        this.description.set(data.channel.description || '');
        this.avatarUrl.set(data.channel.avatar || '');
        this.bannerUrl.set(data.channel.banner || '');
        this.subscriberCount.set(data.channel.subscriberCount || 0);
        this.subscriberText.set(data.channel.subscriberText || '');
        this.videoCount.set(data.channel.videoCount || 0);
        this.videoCountText.set(data.channel.videoCountText || '');
        this.viewCount.set(data.channel.viewCount || 0);
        this.joinedDate.set(data.channel.joinedDate || '');
      }

      this.nextPageToken.set(data?.nextPageToken || '');

      if (tab === 'home') {
        this.videos.set(data?.videos || []);
        this.shorts.set(data?.shorts || []);
        this.playlists.set(data?.playlists || []);
      } else if (tab === 'videos') {
        this.videos.set(data?.videos || []);
      } else if (tab === 'shorts') {
        this.shorts.set(data?.shorts || []);
      } else if (tab === 'live') {
        this.liveStreams.set(data?.live || []);
      } else if (tab === 'playlists') {
        this.playlists.set(data?.playlists || []);
      } else if (tab === 'community') {
        this.communityPosts.set(data?.community || []);
      }
    } finally {
      this.tabLoading.set(false);
    }
  }

  async loadMore() {
    const id = this.channelId();
    const token = this.nextPageToken();
    const tab = this.activeTab();
    if (!id || !token || this.loadingMore()) return;

    this.loadingMore.set(true);
    try {
      const data = await this.ys.getFullChannel(id, tab, this.sortMode(), token);
      this.nextPageToken.set(data?.nextPageToken || '');

      if (tab === 'videos' && data?.videos?.length) {
        const existing = new Set(this.videos().map((v) => v.id));
        const unique = data.videos.filter((v) => !existing.has(v.id));
        this.videos.update((curr) => [...curr, ...unique]);
      } else if (tab === 'shorts' && data?.shorts?.length) {
        const existing = new Set(this.shorts().map((v) => v.id));
        const unique = data.shorts.filter((v) => !existing.has(v.id));
        this.shorts.update((curr) => [...curr, ...unique]);
      } else if (tab === 'live' && data?.live?.length) {
        const existing = new Set(this.liveStreams().map((v) => v.id));
        const unique = data.live.filter((v) => !existing.has(v.id));
        this.liveStreams.update((curr) => [...curr, ...unique]);
      }
    } finally {
      this.loadingMore.set(false);
    }
  }

  async toggleSubscribe() {
    const id = this.channelId();
    if (!id) return;
    const isNow = await this.fb.toggleSubscription(id, this.channelName(), this.avatarUrl());
    this.isSubscribed.set(isNow);
    if (this.ytAuth.isConnected() && id.startsWith('UC')) {
      const res = await this.ytAuth.syncSubscription(id, isNow);
      if (res.ok) {
        this.showToast(isNow ? `Subscribed to ${this.channelName()} on YouTube` : `Unsubscribed on YouTube`);
        return;
      }
    }
    this.showToast(isNow ? `Subscribed to ${this.channelName()}` : `Unsubscribed from ${this.channelName()}`);
  }

  async copyChannelLink() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      this.showToast('Channel link copied');
    } catch {
      this.showToast('Could not copy link');
    }
  }

  getInitials(name?: string): string {
    if (!name) return 'C';
    const parts = name.trim().split(/\s+/);
    if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
    return name.slice(0, 2).toUpperCase();
  }

  formatCompact(num: number): string {
    if (!num) return '0';
    if (num >= 1_000_000_000) return (num / 1_000_000_000).toFixed(1) + 'B';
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

  formatJoined(iso: string): string {
    try {
      return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
    } catch {
      return iso;
    }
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
