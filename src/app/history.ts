/* eslint-disable @typescript-eslint/no-explicit-any */
import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { MatIconModule } from '@angular/material/icon';
import { FirebaseService, Playlist } from './firebase.service';
import { formatDistanceToNow } from 'date-fns';

type LibraryTab = 'history' | 'liked' | 'watch-later' | 'playlists';

interface HistoryGroup {
  label: string;
  items: any[];
}

@Component({
  selector: 'app-history',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, MatIconModule],
  template: `
    <div class="animate-page-in p-4 md:p-8 max-w-6xl mx-auto pb-24 text-text-main">

      <!-- Header -->
      <div class="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-border-color pb-5 mb-6">
        <div>
          <h1 class="text-2xl md:text-3xl font-extrabold tracking-tight">Library</h1>
          <p class="text-xs text-text-muted mt-1 flex items-center gap-1.5">
            <mat-icon class="!w-3.5 !h-3.5 !text-[14px] text-emerald-400">lock</mat-icon>
            <span>Saved locally on this device. Your history and lists stay private.</span>
          </p>
        </div>

        <div class="flex items-center gap-2.5 flex-wrap">
          <!-- Search filter -->
          <div class="relative flex items-center">
            <mat-icon class="!w-4 !h-4 !text-[16px] text-text-muted absolute left-3 pointer-events-none">search</mat-icon>
            <input type="text"
                   [(ngModel)]="searchFilter"
                   (ngModelChange)="searchQuery.set($event)"
                   placeholder="Filter items..."
                   class="bg-bg-secondary border border-border-color focus:border-accent-red rounded-full pl-9 pr-4 py-1.5 text-sm text-white placeholder-text-muted outline-none w-48 sm:w-60 transition">
          </div>

          @if (activeTab() === 'history') {
            <button type="button"
                    (click)="togglePauseHistory()"
                    class="flex items-center gap-1.5 px-3.5 py-1.5 border rounded-full text-xs font-semibold transition cursor-pointer"
                    [ngClass]="fb.historyPaused()
                      ? 'bg-amber-500/15 border-amber-500/40 text-amber-300 hover:bg-amber-500/25'
                      : 'bg-bg-secondary border-border-color text-text-muted hover:text-white hover:bg-bg-tertiary'">
              <mat-icon class="!w-4 !h-4 !text-[16px]">{{ fb.historyPaused() ? 'play_circle' : 'pause_circle' }}</mat-icon>
              <span>{{ fb.historyPaused() ? 'Resume watch history' : 'Pause watch history' }}</span>
            </button>
          }

          @if (activeTab() === 'history' && history().length > 0) {
            <button type="button"
                    (click)="showClearConfirm.set(true)"
                    class="flex items-center gap-1.5 px-3.5 py-1.5 bg-bg-secondary hover:bg-red-950/60 border border-border-color hover:border-red-500/40 rounded-full text-xs font-semibold text-text-muted hover:text-red-300 transition cursor-pointer">
              <mat-icon class="!w-4 !h-4 !text-[16px]">delete_outline</mat-icon>
              <span>Clear History</span>
            </button>
          }

          @if (activeTab() === 'playlists') {
            <button type="button"
                    (click)="openCreatePlaylist()"
                    class="flex items-center gap-1.5 px-4 py-1.5 bg-accent-red hover:bg-accent-red-hover rounded-full text-xs font-semibold text-white transition cursor-pointer">
              <mat-icon class="!w-4 !h-4 !text-[16px]">add</mat-icon>
              <span>New Playlist</span>
            </button>
          }
        </div>
      </div>

      <!-- Navigation Tabs -->
      <div class="flex gap-2 border-b border-border-color mb-6 overflow-x-auto no-scrollbar">
        <button type="button" (click)="setTab('history')"
                class="flex items-center gap-2 px-4 py-2.5 text-sm font-semibold border-b-2 transition cursor-pointer whitespace-nowrap"
                [ngClass]="activeTab() === 'history' ? 'border-accent-red text-white' : 'border-transparent text-text-muted hover:text-white'">
          <mat-icon class="!w-[18px] !h-[18px] !text-[18px]">history</mat-icon>
          <span>Watch History</span>
          <span class="text-[11px] font-mono tabular-nums text-text-muted">{{ history().length }}</span>
        </button>

        <button type="button" (click)="setTab('liked')"
                class="flex items-center gap-2 px-4 py-2.5 text-sm font-semibold border-b-2 transition cursor-pointer whitespace-nowrap"
                [ngClass]="activeTab() === 'liked' ? 'border-accent-red text-white' : 'border-transparent text-text-muted hover:text-white'">
          <mat-icon class="!w-[18px] !h-[18px] !text-[18px]">thumb_up</mat-icon>
          <span>Liked Videos</span>
          <span class="text-[11px] font-mono tabular-nums text-text-muted">{{ likedVideos().length }}</span>
        </button>

        <button type="button" (click)="setTab('watch-later')"
                class="flex items-center gap-2 px-4 py-2.5 text-sm font-semibold border-b-2 transition cursor-pointer whitespace-nowrap"
                [ngClass]="activeTab() === 'watch-later' ? 'border-accent-red text-white' : 'border-transparent text-text-muted hover:text-white'">
          <mat-icon class="!w-[18px] !h-[18px] !text-[18px]">watch_later</mat-icon>
          <span>Watch Later</span>
          <span class="text-[11px] font-mono tabular-nums text-text-muted">{{ watchLater().length }}</span>
        </button>

        <button type="button" (click)="setTab('playlists')"
                class="flex items-center gap-2 px-4 py-2.5 text-sm font-semibold border-b-2 transition cursor-pointer whitespace-nowrap"
                [ngClass]="activeTab() === 'playlists' ? 'border-accent-red text-white' : 'border-transparent text-text-muted hover:text-white'">
          <mat-icon class="!w-[18px] !h-[18px] !text-[18px]">playlist_play</mat-icon>
          <span>Playlists</span>
          <span class="text-[11px] font-mono tabular-nums text-text-muted">{{ playlists().length }}</span>
        </button>
      </div>

      @if (loading()) {
        <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 animate-pulse">
          @for (i of [1,2,3,4,5,6]; track i) {
            <div class="h-28 bg-bg-secondary rounded-xl"></div>
          }
        </div>
      }

      <!-- TAB 1: WATCH HISTORY (Grouped by Date) -->
      @else if (activeTab() === 'history') {
        @if (fb.historyPaused()) {
          <div class="mb-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-amber-100">
            <div class="flex items-center gap-2.5 text-xs sm:text-sm">
              <mat-icon class="!w-5 !h-5 !text-[20px] text-amber-400 shrink-0">pause_circle</mat-icon>
              <span><strong>Watch history is paused.</strong> New videos and searches won't be saved or change your recommendations.</span>
            </div>
            <button type="button"
                    (click)="togglePauseHistory()"
                    class="px-4 py-1.5 rounded-full bg-amber-400 hover:bg-amber-300 text-black text-xs font-bold cursor-pointer transition shrink-0 self-start sm:self-center">
              Turn on
            </button>
          </div>
        }
        @if (groupedHistory().length === 0) {
          <div class="flex flex-col items-center justify-center py-20 text-text-muted gap-3 text-center">
            <mat-icon class="!w-14 !h-14 !text-[56px] opacity-25">history</mat-icon>
            <h2 class="text-lg font-semibold text-white">{{ searchQuery() ? 'No matching history items' : 'Your watch history is empty' }}</h2>
            <p class="text-sm max-w-sm">Videos you watch appear here so you can easily pick up where you left off.</p>
            <a routerLink="/" class="mt-2 px-5 py-2 rounded-full bg-white text-black text-sm font-semibold hover:bg-zinc-200 transition">Explore Home</a>
          </div>
        } @else {
          <div class="flex flex-col gap-8">
            <!-- Continue Watching Shelf (Unfinished videos) -->
            @if (continueWatching().length > 0 && !searchQuery()) {
              <section class="flex flex-col gap-3">
                <div class="flex items-center gap-2">
                  <mat-icon class="!w-4 !h-4 !text-[18px] text-accent-red">play_circle</mat-icon>
                  <h2 class="text-xs font-bold uppercase tracking-wider text-white">Continue Watching</h2>
                  <span class="text-[11px] font-mono tabular-nums text-text-muted">{{ continueWatching().length }}</span>
                </div>
                <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  @for (item of continueWatching(); track item.id) {
                    <a [routerLink]="['/watch', item.id]"
                       [queryParams]="getResumeParams(item)"
                       class="group flex flex-col bg-bg-secondary/75 hover:bg-bg-secondary border border-border-color hover:border-white/20 rounded-xl overflow-hidden transition">
                      <div class="relative aspect-video bg-bg-tertiary overflow-hidden">
                        <img [src]="item.thumbnailUrl || ('https://i.ytimg.com/vi/' + item.id + '/hqdefault.jpg')"
                             [alt]="item.title"
                             referrerPolicy="no-referrer"
                             class="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300">
                        <div class="absolute inset-0 bg-black/0 group-hover:bg-black/35 transition flex items-center justify-center">
                          <span class="w-10 h-10 rounded-full bg-accent-red text-white flex items-center justify-center opacity-0 group-hover:opacity-100 scale-90 group-hover:scale-100 transition shadow-lg">
                            <mat-icon class="!w-6 !h-6 !text-[24px]">play_arrow</mat-icon>
                          </span>
                        </div>
                        @if (item.duration) {
                          <div class="absolute bottom-2.5 right-1.5 bg-black/85 font-mono tabular-nums text-white px-1.5 py-0.5 rounded text-[10px] font-semibold">
                            {{ formatDuration(item.duration) }}
                          </div>
                        }
                        <div class="absolute bottom-0 inset-x-0 h-1 bg-white/25">
                          <div class="h-full bg-accent-red" [style.width.%]="item.percentComplete || 0"></div>
                        </div>
                      </div>
                      <div class="p-3 flex flex-col gap-1">
                        <h3 class="text-xs sm:text-[13px] font-semibold text-white group-hover:text-accent-red line-clamp-2 leading-snug transition-colors">
                          {{ item.title }}
                        </h3>
                        <div class="flex items-center justify-between text-[11px] text-text-muted mt-1">
                          <span class="truncate">{{ item.uploaderName || 'Creator' }}</span>
                          <span class="text-accent-red font-mono tabular-nums font-semibold shrink-0 ml-2">
                            {{ formatDuration(item.progressSeconds) }}
                          </span>
                        </div>
                      </div>
                    </a>
                  }
                </div>
              </section>
            }

            @for (group of groupedHistory(); track group.label) {
              <section class="flex flex-col gap-3">
                <h2 class="text-xs font-bold uppercase tracking-wider text-text-muted">{{ group.label }}</h2>
                <div class="flex flex-col gap-2.5">
                  @for (item of group.items; track item.id) {
                    <div class="group flex flex-col sm:flex-row gap-3.5 p-2.5 bg-bg-secondary/60 hover:bg-bg-secondary border border-border-color/70 rounded-xl transition">
                      <a [routerLink]="['/watch', item.id]"
                         [queryParams]="getResumeParams(item)"
                         class="relative w-full sm:w-52 aspect-video rounded-lg overflow-hidden shrink-0 bg-bg-tertiary">
                        <img [src]="item.thumbnailUrl || ('https://i.ytimg.com/vi/' + item.id + '/hqdefault.jpg')"
                             [alt]="item.title"
                             referrerPolicy="no-referrer"
                             class="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300">
                        @if (item.duration) {
                          <div class="absolute bottom-2 right-1.5 bg-black/85 font-mono tabular-nums text-white px-1.5 py-0.5 rounded text-[11px] font-semibold">
                            {{ formatDuration(item.duration) }}
                          </div>
                        }
                        @if (item.percentComplete > 0) {
                          <div class="absolute bottom-0 inset-x-0 h-1 bg-white/25">
                            <div class="h-full bg-accent-red" [style.width.%]="item.percentComplete"></div>
                          </div>
                        }
                      </a>
                      <div class="flex-1 min-w-0 flex flex-col justify-between py-0.5">
                        <div>
                          <a [routerLink]="['/watch', item.id]"
                             [queryParams]="getResumeParams(item)"
                             class="font-semibold text-[15px] text-white group-hover:text-accent-red transition-colors line-clamp-2 leading-snug">
                            {{ item.title }}
                          </a>
                          <div class="flex items-center flex-wrap gap-1.5 text-xs text-text-muted mt-1.5">
                            @if (item.uploaderId) {
                              <a [routerLink]="['/channel', item.uploaderId]" class="hover:text-white transition truncate">{{ item.uploaderName || 'Creator' }}</a>
                            } @else {
                              <span>{{ item.uploaderName || 'Creator' }}</span>
                            }
                            @if (item.views) {
                              <span>&middot;</span>
                              <span class="tabular-nums">{{ formatViews(item.views) }} views</span>
                            }
                            <span>&middot;</span>
                            <span>Watched {{ timeAgo(item.watchedAt) }}</span>
                          </div>
                          @if (item.progressSeconds > 5 && (!item.duration || item.percentComplete < 95)) {
                            <a [routerLink]="['/watch', item.id]"
                               [queryParams]="getResumeParams(item)"
                               class="inline-flex items-center gap-1 mt-2 text-[11px] font-semibold text-accent-red hover:text-white transition">
                              <mat-icon class="!w-3.5 !h-3.5 !text-[14px]">play_arrow</mat-icon>
                              <span class="tabular-nums">Resume at {{ formatDuration(item.progressSeconds) }}</span>
                            </a>
                          } @else if (item.percentComplete >= 95) {
                            <span class="inline-flex items-center gap-1 mt-2 text-[11px] font-medium text-emerald-400">
                              <mat-icon class="!w-3.5 !h-3.5 !text-[14px]">check_circle</mat-icon>
                              <span>Watched</span>
                            </span>
                          }
                        </div>
                        @if (item.description) {
                          <p class="text-xs text-text-muted/80 line-clamp-1 mt-1.5">{{ item.description }}</p>
                        }
                      </div>
                      <div class="flex sm:flex-col justify-end sm:justify-start items-center gap-1 shrink-0">
                        <button type="button"
                                (click)="removeHistoryItem(item.id)"
                                aria-label="Remove from history"
                                title="Remove from history"
                                class="w-8 h-8 rounded-full hover:bg-bg-tertiary flex items-center justify-center text-text-muted hover:text-red-400 cursor-pointer transition">
                          <mat-icon class="!w-[18px] !h-[18px] !text-[18px]">close</mat-icon>
                        </button>
                      </div>
                    </div>
                  }
                </div>
              </section>
            }
          </div>
        }
      }

      <!-- TAB 2: LIKED VIDEOS -->
      @else if (activeTab() === 'liked') {
        @if (filteredLiked().length === 0) {
          <div class="flex flex-col items-center justify-center py-20 text-text-muted gap-3 text-center">
            <mat-icon class="!w-14 !h-14 !text-[56px] opacity-25">thumb_up</mat-icon>
            <h2 class="text-lg font-semibold text-white">{{ searchQuery() ? 'No matching liked videos' : 'No liked videos yet' }}</h2>
            <p class="text-sm max-w-sm">Tap Like on any video or Short and it will be saved here.</p>
          </div>
        } @else {
          <div class="flex items-center justify-between mb-4">
            <span class="text-xs text-text-muted tabular-nums">{{ filteredLiked().length }} videos</span>
            <a [routerLink]="['/watch', filteredLiked()[0].id]" class="flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-white text-black hover:bg-zinc-200 text-xs font-bold transition">
              <mat-icon class="!w-4 !h-4 !text-[16px]">play_arrow</mat-icon>
              <span>Play all</span>
            </a>
          </div>
          <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            @for (item of filteredLiked(); track item.id) {
              <div class="group flex flex-col bg-bg-secondary/70 border border-border-color rounded-xl overflow-hidden hover:border-white/20 transition">
                <a [routerLink]="['/watch', item.id]" class="relative aspect-video bg-bg-tertiary overflow-hidden">
                  <img [src]="item.thumbnailUrl || ('https://i.ytimg.com/vi/' + item.id + '/hqdefault.jpg')"
                       [alt]="item.title"
                       referrerPolicy="no-referrer"
                       class="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300">
                  @if (item.duration) {
                    <div class="absolute bottom-1.5 right-1.5 bg-black/85 font-mono tabular-nums text-white px-1.5 py-0.5 rounded text-[11px] font-semibold">
                      {{ formatDuration(item.duration) }}
                    </div>
                  }
                </a>
                <div class="p-3 flex items-start justify-between gap-2">
                  <div class="min-w-0 flex-1">
                    <a [routerLink]="['/watch', item.id]" class="font-semibold text-sm text-white group-hover:text-accent-red transition-colors line-clamp-2 leading-snug">
                      {{ item.title }}
                    </a>
                    <div class="text-xs text-text-muted mt-1 flex items-center gap-1.5 truncate">
                      <span>{{ item.uploaderName || 'Creator' }}</span>
                      <span>&middot;</span>
                      <span>Liked {{ timeAgo(item.likedAt) }}</span>
                    </div>
                  </div>
                  <button type="button"
                          (click)="removeLiked(item.id)"
                          aria-label="Remove like"
                          title="Unlike video"
                          class="w-8 h-8 rounded-full hover:bg-bg-tertiary flex items-center justify-center text-text-muted hover:text-red-400 cursor-pointer shrink-0 transition">
                    <mat-icon class="!w-[18px] !h-[18px] !text-[18px]">delete_outline</mat-icon>
                  </button>
                </div>
              </div>
            }
          </div>
        }
      }

      <!-- TAB 3: WATCH LATER -->
      @else if (activeTab() === 'watch-later') {
        @if (filteredWatchLater().length === 0) {
          <div class="flex flex-col items-center justify-center py-20 text-text-muted gap-3 text-center">
            <mat-icon class="!w-14 !h-14 !text-[56px] opacity-25">watch_later</mat-icon>
            <h2 class="text-lg font-semibold text-white">{{ searchQuery() ? 'No matching saved videos' : 'Watch Later is empty' }}</h2>
            <p class="text-sm max-w-sm">Save videos to revisit them whenever you have time.</p>
          </div>
        } @else {
          <div class="flex items-center justify-between mb-4">
            <span class="text-xs text-text-muted tabular-nums">{{ filteredWatchLater().length }} saved</span>
            <a [routerLink]="['/watch', filteredWatchLater()[0].id]" class="flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-white text-black hover:bg-zinc-200 text-xs font-bold transition">
              <mat-icon class="!w-4 !h-4 !text-[16px]">play_arrow</mat-icon>
              <span>Play first</span>
            </a>
          </div>
          <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            @for (item of filteredWatchLater(); track item.id) {
              <div class="group flex flex-col bg-bg-secondary/70 border border-border-color rounded-xl overflow-hidden hover:border-white/20 transition">
                <a [routerLink]="['/watch', item.id]" class="relative aspect-video bg-bg-tertiary overflow-hidden">
                  <img [src]="item.thumbnailUrl || ('https://i.ytimg.com/vi/' + item.id + '/hqdefault.jpg')"
                       [alt]="item.title"
                       referrerPolicy="no-referrer"
                       class="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300">
                  @if (item.duration) {
                    <div class="absolute bottom-1.5 right-1.5 bg-black/85 font-mono tabular-nums text-white px-1.5 py-0.5 rounded text-[11px] font-semibold">
                      {{ formatDuration(item.duration) }}
                    </div>
                  }
                </a>
                <div class="p-3 flex items-start justify-between gap-2">
                  <div class="min-w-0 flex-1">
                    <a [routerLink]="['/watch', item.id]" class="font-semibold text-sm text-white group-hover:text-accent-red transition-colors line-clamp-2 leading-snug">
                      {{ item.title }}
                    </a>
                    <div class="text-xs text-text-muted mt-1 flex items-center gap-1.5 truncate">
                      <span>{{ item.uploaderName || 'Creator' }}</span>
                      <span>&middot;</span>
                      <span>Saved {{ timeAgo(item.savedAt) }}</span>
                    </div>
                  </div>
                  <button type="button"
                          (click)="removeWatchLater(item.id)"
                          aria-label="Remove from Watch Later"
                          title="Remove"
                          class="w-8 h-8 rounded-full hover:bg-bg-tertiary flex items-center justify-center text-text-muted hover:text-red-400 cursor-pointer shrink-0 transition">
                    <mat-icon class="!w-[18px] !h-[18px] !text-[18px]">delete_outline</mat-icon>
                  </button>
                </div>
              </div>
            }
          </div>
        }
      }

      <!-- TAB 4: PLAYLISTS -->
      @else if (activeTab() === 'playlists') {
        @if (filteredPlaylists().length === 0) {
          <div class="flex flex-col items-center justify-center py-20 text-text-muted gap-3 text-center">
            <mat-icon class="!w-14 !h-14 !text-[56px] opacity-25">playlist_play</mat-icon>
            <h2 class="text-lg font-semibold text-white">{{ searchQuery() ? 'No matching playlists' : 'No playlists created yet' }}</h2>
            <p class="text-sm max-w-sm">Organize videos into custom collections stored right in your browser.</p>
            <button type="button" (click)="openCreatePlaylist()" class="mt-2 px-5 py-2 rounded-full bg-accent-red hover:bg-accent-red-hover text-white text-sm font-semibold cursor-pointer transition">
              Create your first playlist
            </button>
          </div>
        } @else {
          <div class="flex flex-col gap-5">
            @for (pl of filteredPlaylists(); track pl.id) {
              <div class="bg-bg-secondary border border-border-color rounded-2xl overflow-hidden">
                <div class="p-4 flex flex-col sm:flex-row sm:items-center gap-4">
                  <div class="relative w-full sm:w-44 aspect-video rounded-xl overflow-hidden bg-bg-tertiary shrink-0 flex items-center justify-center">
                    @if (pl.videos?.length) {
                      <img [src]="pl.videos[0].thumbnailUrl || ('https://i.ytimg.com/vi/' + pl.videos[0].id + '/hqdefault.jpg')"
                           alt=""
                           referrerPolicy="no-referrer"
                           class="w-full h-full object-cover">
                    } @else {
                      <mat-icon class="!w-10 !h-10 !text-[40px] text-text-muted/40">playlist_play</mat-icon>
                    }
                    <div class="absolute bottom-1.5 right-1.5 bg-black/85 text-white px-2 py-0.5 rounded text-[11px] font-mono tabular-nums font-semibold">
                      {{ pl.videoCount || pl.videos?.length || 0 }} videos
                    </div>
                  </div>

                  <div class="flex-1 min-w-0">
                    @if (editingPlaylistId() === pl.id) {
                      <div class="flex items-center gap-2">
                        <input type="text"
                               [(ngModel)]="renameText"
                               (keydown.enter)="savePlaylistRename(pl.id)"
                               class="bg-bg-primary border border-accent-red rounded-lg px-3 py-1.5 text-sm text-white outline-none flex-1 max-w-xs">
                        <button type="button" (click)="savePlaylistRename(pl.id)" class="px-3 py-1.5 rounded-lg bg-accent-red text-white text-xs font-semibold cursor-pointer">Save</button>
                        <button type="button" (click)="editingPlaylistId.set(null)" class="px-3 py-1.5 rounded-lg bg-bg-tertiary text-text-muted text-xs font-semibold cursor-pointer">Cancel</button>
                      </div>
                    } @else {
                      <h3 class="font-bold text-lg text-white truncate">{{ pl.title }}</h3>
                    }
                    <p class="text-xs text-text-muted mt-1">Created {{ timeAgo(pl.createdAt) }}</p>

                    <div class="flex items-center flex-wrap gap-2 mt-3">
                      @if (pl.videos?.length) {
                        <a [routerLink]="['/watch', pl.videos[0].id]" class="flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-white text-black hover:bg-zinc-200 text-xs font-bold transition">
                          <mat-icon class="!w-4 !h-4 !text-[16px]">play_arrow</mat-icon>
                          <span>Play</span>
                        </a>
                      }
                      <button type="button"
                              (click)="toggleExpandPlaylist(pl.id)"
                              class="flex items-center gap-1 px-3 py-1.5 rounded-full bg-bg-tertiary hover:bg-white/15 text-white text-xs font-semibold cursor-pointer transition">
                        <mat-icon class="!w-4 !h-4 !text-[16px]">{{ expandedPlaylistId() === pl.id ? 'expand_less' : 'expand_more' }}</mat-icon>
                        <span>{{ expandedPlaylistId() === pl.id ? 'Hide videos' : 'View videos' }}</span>
                      </button>
                      <button type="button"
                              (click)="startRename(pl)"
                              aria-label="Rename playlist"
                              class="w-8 h-8 rounded-full hover:bg-bg-tertiary flex items-center justify-center text-text-muted hover:text-white cursor-pointer transition">
                        <mat-icon class="!w-4 !h-4 !text-[16px]">edit</mat-icon>
                      </button>
                      <button type="button"
                              (click)="deletePlaylist(pl.id)"
                              aria-label="Delete playlist"
                              class="w-8 h-8 rounded-full hover:bg-red-950/60 flex items-center justify-center text-text-muted hover:text-red-400 cursor-pointer transition">
                        <mat-icon class="!w-4 !h-4 !text-[16px]">delete_outline</mat-icon>
                      </button>
                    </div>
                  </div>
                </div>

                @if (expandedPlaylistId() === pl.id) {
                  <div class="border-t border-border-color bg-bg-primary/50 p-4">
                    @if (!pl.videos?.length) {
                      <p class="text-xs text-text-muted">No videos in this playlist yet. Use the Save button on any watch page to add videos.</p>
                    } @else {
                      <div class="flex flex-col gap-2">
                        @for (v of pl.videos; track v.id) {
                          <div class="flex items-center gap-3 p-2 rounded-xl hover:bg-bg-secondary transition">
                            <a [routerLink]="['/watch', v.id]" class="w-28 aspect-video rounded-lg overflow-hidden bg-bg-tertiary shrink-0">
                              <img [src]="v.thumbnailUrl || ('https://i.ytimg.com/vi/' + v.id + '/hqdefault.jpg')" alt="" referrerPolicy="no-referrer" class="w-full h-full object-cover">
                            </a>
                            <div class="min-w-0 flex-1">
                              <a [routerLink]="['/watch', v.id]" class="text-sm font-semibold text-white hover:text-accent-red line-clamp-1 transition">{{ v.title }}</a>
                              <div class="text-xs text-text-muted truncate">{{ v.uploaderName || 'Creator' }}</div>
                            </div>
                            <button type="button"
                                    (click)="removeFromPlaylist(pl.id, v.id)"
                                    aria-label="Remove video from playlist"
                                    class="w-8 h-8 rounded-full hover:bg-bg-tertiary flex items-center justify-center text-text-muted hover:text-red-400 cursor-pointer shrink-0 transition">
                              <mat-icon class="!w-4 !h-4 !text-[16px]">close</mat-icon>
                            </button>
                          </div>
                        }
                      </div>
                    }
                  </div>
                }
              </div>
            }
          </div>
        }
      }

      <!-- Clear History Confirmation Modal -->
      @if (showClearConfirm()) {
        <div class="fixed inset-0 bg-black/75 backdrop-blur-sm flex items-center justify-center z-50 p-4"
             role="dialog" aria-modal="true" aria-label="Confirm clear history"
             (click)="showClearConfirm.set(false)"
             (keydown.escape)="showClearConfirm.set(false)"
             tabindex="0">
          <div class="bg-bg-secondary border border-border-color rounded-2xl max-w-sm w-full p-6 flex flex-col gap-4 shadow-2xl"
               (click)="$event.stopPropagation()" (keydown)="$event.stopPropagation()" tabindex="0">
            <h3 class="text-lg font-bold text-white">Clear watch history?</h3>
            <p class="text-sm text-text-muted">This removes all locally saved watch history from this device. Your recommendations will reset.</p>
            <div class="flex justify-end gap-2 mt-2">
              <button type="button" (click)="showClearConfirm.set(false)" class="px-4 py-2 rounded-full bg-bg-tertiary text-white text-xs font-semibold cursor-pointer hover:bg-white/15 transition">Cancel</button>
              <button type="button" (click)="confirmClearHistory()" class="px-4 py-2 rounded-full bg-accent-red hover:bg-accent-red-hover text-white text-xs font-semibold cursor-pointer transition">Clear history</button>
            </div>
          </div>
        </div>
      }

      <!-- Create Playlist Modal -->
      @if (showCreateModal()) {
        <div class="fixed inset-0 bg-black/75 backdrop-blur-sm flex items-center justify-center z-50 p-4"
             role="dialog" aria-modal="true" aria-label="Create playlist"
             (click)="showCreateModal.set(false)"
             (keydown.escape)="showCreateModal.set(false)"
             tabindex="0">
          <div class="bg-bg-secondary border border-border-color rounded-2xl max-w-sm w-full p-6 flex flex-col gap-4 shadow-2xl"
               (click)="$event.stopPropagation()" (keydown)="$event.stopPropagation()" tabindex="0">
            <h3 class="text-lg font-bold text-white">New Playlist</h3>
            <input type="text"
                   [(ngModel)]="newPlaylistTitle"
                   (keydown.enter)="createNewPlaylist()"
                   placeholder="Playlist title..."
                   class="bg-bg-primary border border-border-color focus:border-accent-red rounded-xl px-4 py-2.5 text-sm text-white outline-none transition">
            <div class="flex justify-end gap-2">
              <button type="button" (click)="showCreateModal.set(false)" class="px-4 py-2 rounded-full bg-bg-tertiary text-white text-xs font-semibold cursor-pointer hover:bg-white/15 transition">Cancel</button>
              <button type="button" (click)="createNewPlaylist()" [disabled]="!newPlaylistTitle.trim()" class="px-4 py-2 rounded-full bg-accent-red hover:bg-accent-red-hover disabled:opacity-40 text-white text-xs font-semibold cursor-pointer transition">Create</button>
            </div>
          </div>
        </div>
      }
    </div>
  `
})
export class HistoryComponent implements OnInit {
  fb = inject(FirebaseService);
  route = inject(ActivatedRoute);
  router = inject(Router);

  activeTab = signal<LibraryTab>('history');
  loading = signal(true);

  history = signal<any[]>([]);
  likedVideos = signal<any[]>([]);
  watchLater = signal<any[]>([]);
  playlists = signal<Playlist[]>([]);

  searchFilter = '';
  searchQuery = signal('');

  showClearConfirm = signal(false);
  showCreateModal = signal(false);
  newPlaylistTitle = '';
  expandedPlaylistId = signal<string | null>(null);
  editingPlaylistId = signal<string | null>(null);
  renameText = '';

  continueWatching = computed(() => {
    return this.history()
      .filter((item) => item.progressSeconds > 5 && (!item.duration || (item.percentComplete > 0 && item.percentComplete < 95)))
      .slice(0, 4);
  });

  getResumeParams(item: any): Record<string, number> | null {
    if (item?.progressSeconds > 5 && (!item?.duration || (item?.percentComplete || 0) < 95)) {
      return { t: Math.floor(item.progressSeconds) };
    }
    return null;
  }

  groupedHistory = computed<HistoryGroup[]>(() => {
    const q = this.searchQuery().trim().toLowerCase();
    const list = this.history().filter((item) =>
      !q || (item.title || '').toLowerCase().includes(q) || (item.uploaderName || '').toLowerCase().includes(q)
    );
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const startOfYesterday = startOfToday - 86400_000;
    const startOfWeek = startOfToday - 6 * 86400_000;

    const buckets: Record<string, any[]> = {
      Today: [],
      Yesterday: [],
      'This Week': [],
      Earlier: [],
    };
    for (const item of list) {
      const ts = item.watchedAt || 0;
      if (ts >= startOfToday) buckets['Today'].push(item);
      else if (ts >= startOfYesterday) buckets['Yesterday'].push(item);
      else if (ts >= startOfWeek) buckets['This Week'].push(item);
      else buckets['Earlier'].push(item);
    }

    return Object.entries(buckets)
      .filter(([, items]) => items.length > 0)
      .map(([label, items]) => ({ label, items }));
  });

  filteredLiked = computed(() => {
    const q = this.searchQuery().trim().toLowerCase();
    return this.likedVideos().filter((item) =>
      !q || (item.title || '').toLowerCase().includes(q) || (item.uploaderName || '').toLowerCase().includes(q)
    );
  });

  filteredWatchLater = computed(() => {
    const q = this.searchQuery().trim().toLowerCase();
    return this.watchLater().filter((item) =>
      !q || (item.title || '').toLowerCase().includes(q) || (item.uploaderName || '').toLowerCase().includes(q)
    );
  });

  filteredPlaylists = computed(() => {
    const q = this.searchQuery().trim().toLowerCase();
    return this.playlists().filter((pl) =>
      !q || (pl.title || '').toLowerCase().includes(q)
    );
  });

  ngOnInit() {
    this.route.queryParamMap.subscribe((params) => {
      const t = params.get('tab') as LibraryTab | null;
      if (t && ['history', 'liked', 'watch-later', 'playlists'].includes(t)) {
        this.activeTab.set(t);
      }
      this.loadAll();
    });
  }

  setTab(tab: LibraryTab) {
    this.activeTab.set(tab);
    this.router.navigate([], { relativeTo: this.route, queryParams: { tab }, replaceUrl: true });
  }

  async loadAll() {
    this.loading.set(true);
    try {
      const [h, l, w, p] = await Promise.all([
        this.fb.getWatchHistory(),
        this.fb.getLikedVideos(),
        this.fb.getWatchLater(),
        this.fb.getPlaylists(),
      ]);
      this.history.set(h);
      this.likedVideos.set(l);
      this.watchLater.set(w);
      this.playlists.set(p);
    } finally {
      this.loading.set(false);
    }
  }

  async removeHistoryItem(videoId: string) {
    await this.fb.removeFromWatchHistory(videoId);
    this.history.update((list) => list.filter((i) => i.id !== videoId));
  }

  togglePauseHistory() {
    this.fb.toggleHistoryPaused();
  }

  async confirmClearHistory() {
    await this.fb.clearWatchHistory();
    this.history.set([]);
    this.showClearConfirm.set(false);
  }

  async removeLiked(videoId: string) {
    await this.fb.removeFromLikedVideos(videoId);
    this.likedVideos.update((list) => list.filter((i) => i.id !== videoId));
  }

  async removeWatchLater(videoId: string) {
    await this.fb.removeFromWatchLater(videoId);
    this.watchLater.update((list) => list.filter((i) => i.id !== videoId));
  }

  openCreatePlaylist() {
    this.newPlaylistTitle = '';
    this.showCreateModal.set(true);
  }

  async createNewPlaylist() {
    const title = this.newPlaylistTitle.trim();
    if (!title) return;
    const pl = await this.fb.createPlaylist(title);
    this.playlists.update((list) => [pl, ...list]);
    this.showCreateModal.set(false);
    this.expandedPlaylistId.set(pl.id);
  }

  toggleExpandPlaylist(id: string) {
    this.expandedPlaylistId.update((cur) => (cur === id ? null : id));
  }

  startRename(pl: Playlist) {
    this.editingPlaylistId.set(pl.id);
    this.renameText = pl.title;
  }

  async savePlaylistRename(id: string) {
    const clean = this.renameText.trim();
    if (!clean) return;
    await this.fb.renamePlaylist(id, clean);
    this.playlists.update((list) => list.map((p) => (p.id === id ? { ...p, title: clean } : p)));
    this.editingPlaylistId.set(null);
  }

  async deletePlaylist(id: string) {
    await this.fb.deletePlaylist(id);
    this.playlists.update((list) => list.filter((p) => p.id !== id));
  }

  async removeFromPlaylist(playlistId: string, videoId: string) {
    await this.fb.removeVideoFromPlaylist(playlistId, videoId);
    this.playlists.update((list) =>
      list.map((p) => {
        if (p.id !== playlistId) return p;
        const videos = (p.videos || []).filter((v: any) => v.id !== videoId);
        return { ...p, videos, videoCount: videos.length };
      })
    );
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
    if (!ts) return 'recently';
    try {
      return formatDistanceToNow(ts, { addSuffix: true }).replace('about ', '');
    } catch {
      return 'recently';
    }
  }
}
