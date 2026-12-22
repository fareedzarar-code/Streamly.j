/* eslint-disable @typescript-eslint/no-explicit-any */
import { Component, inject, signal } from '@angular/core';
import { RouterOutlet, RouterLink, RouterLinkActive, Router } from '@angular/router';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MatIconModule } from '@angular/material/icon';
import { FirebaseService } from './firebase.service';
import { YoutubeAuthService } from './youtube-auth.service';
import { YoutubeService } from './youtube.service';

@Component({
  selector: 'app-layout',
  standalone: true,
  imports: [RouterOutlet, RouterLink, RouterLinkActive, CommonModule, MatIconModule, FormsModule],
  template: `
    <div class="h-screen w-full flex flex-col bg-bg-primary text-text-main font-sans overflow-hidden">
      <!-- Topbar -->
      <header class="h-[62px] flex items-center justify-between px-3 sm:px-5 sticky top-0 bg-[#0b0d10]/90 backdrop-blur-xl border-b border-white/[0.07] z-50 shrink-0 gap-3 shadow-[0_6px_28px_rgba(0,0,0,0.42)]">
        <div class="flex items-center gap-2 sm:gap-3.5 shrink-0">
          <button type="button"
                  (click)="toggleSidebar()"
                  aria-label="Toggle navigation menu"
                  class="w-9 h-9 flex items-center justify-center text-text-main/85 cursor-pointer hover:bg-white/[0.07] hover:text-white rounded-xl transition-colors press-scale shrink-0">
            <mat-icon class="!w-5 !h-5 !text-[21px]">menu</mat-icon>
          </button>

          <a routerLink="/"
             (click)="mobileDrawerOpen.set(false)"
             class="flex items-center gap-2.5 cursor-pointer group shrink-0 whitespace-nowrap"
             aria-label="Streamly home">
            <!-- Sculpted Sapphire S Prism Emblem -->
            <span class="relative w-9 h-9 rounded-xl bg-[#12161f] ring-1 ring-blue-400/30 shadow-[0_4px_18px_rgba(59,130,246,0.2)] flex items-center justify-center group-hover:scale-105 group-hover:ring-blue-400/60 group-hover:shadow-[0_6px_24px_rgba(59,130,246,0.34)] transition-all shrink-0 overflow-hidden">
              <span class="absolute inset-0 bg-[radial-gradient(circle_at_24%_18%,rgba(96,165,250,0.26),transparent_56%),radial-gradient(circle_at_82%_85%,rgba(37,99,235,0.28),transparent_58%)] pointer-events-none"></span>
              <svg viewBox="0 0 40 40" class="w-6 h-6 relative z-10" fill="none" aria-hidden="true">
                <defs>
                  <linearGradient id="streamlyPrismHeader" x1="10" y1="8" x2="30" y2="32" gradientUnits="userSpaceOnUse">
                    <stop offset="0%" stop-color="#dbeafe" />
                    <stop offset="48%" stop-color="#3b82f6" />
                    <stop offset="100%" stop-color="#1d4ed8" />
                  </linearGradient>
                </defs>
                <path d="M13.5 10.5H28.5L23.8 17.5H15.2L26.8 23.5L22.2 30H11.5L16.2 23.5H23.5L12.8 17.5L13.5 10.5Z" fill="url(#streamlyPrismHeader)" />
              </svg>
            </span>
            <span class="flex items-baseline leading-none font-[var(--font-display)]">
              <span class="text-[20px] font-bold tracking-[-0.035em] text-zinc-50">Stream</span>
              <span class="text-[20px] font-bold tracking-[-0.035em] brand-gradient-text">ly</span>
            </span>
          </a>
        </div>

        <!-- Search Bar (Desktop & Tablet) -->
        <div class="flex-1 max-w-[580px] mx-2 lg:mx-8 hidden sm:flex items-center gap-2.5 min-w-0 relative">
          <div class="relative flex-1 min-w-0">
            <div class="flex w-full bg-[#13161b]/95 border border-white/[0.09] rounded-2xl overflow-hidden focus-within:border-blue-400/55 focus-within:bg-[#171b22] focus-within:shadow-[0_0_24px_rgba(59,130,246,0.14)] transition-all h-[40px]">
              <input type="text"
                     [(ngModel)]="searchQuery"
                     (ngModelChange)="onSearchInput($event)"
                     (focus)="onSearchFocus()"
                     (blur)="onSearchBlur()"
                     (keydown)="onSearchKeydown($event)"
                     placeholder="Search videos, creators, topics..."
                     aria-label="Search videos"
                     autocomplete="off"
                     class="w-full bg-transparent pl-4 pr-2 text-[14px] outline-none text-text-main placeholder:text-text-muted/70 min-w-0" />
              @if (searchQuery) {
                <button type="button"
                        (click)="clearSearch()"
                        aria-label="Clear search"
                        class="px-2 text-text-muted hover:text-white transition flex items-center justify-center cursor-pointer">
                  <mat-icon class="!w-[18px] !h-[18px] !text-[18px]">close</mat-icon>
                </button>
              }
              <button type="button"
                      (click)="doSearch()"
                      aria-label="Run search"
                      class="bg-white/[0.03] border-l border-white/[0.08] px-4 hover:bg-blue-500/14 hover:text-blue-200 transition flex items-center justify-center cursor-pointer shrink-0">
                <mat-icon class="!w-5 !h-5 !text-[20px] text-text-main/90">search</mat-icon>
              </button>
            </div>

            <!-- Live YouTube Search Autocomplete Dropdown -->
            @if (showSuggestions() && suggestions().length > 0) {
              <div class="animate-popover-in absolute left-0 right-0 top-[46px] bg-[#141820]/98 backdrop-blur-xl border border-white/[0.1] rounded-2xl shadow-[0_20px_56px_rgba(0,0,0,0.72)] overflow-hidden z-[70] py-1.5">
                @for (item of suggestions(); track item; let idx = $index) {
                  <button type="button"
                          (mousedown)="selectSuggestion(item)"
                          [ngClass]="activeSuggestionIdx() === idx ? 'bg-blue-500/18 text-blue-100' : 'text-text-main/90 hover:bg-white/[0.06]'"
                          class="w-full flex items-center gap-3 px-4 py-2 text-left text-sm cursor-pointer transition-colors">
                    <mat-icon class="!w-[18px] !h-[18px] !text-[18px] text-blue-400/80 shrink-0">search</mat-icon>
                    <span class="truncate">{{ item }}</span>
                  </button>
                }
              </div>
            }
          </div>
          <button type="button"
                  (click)="toggleVoiceSearch()"
                  [attr.aria-label]="isVoiceListening() ? 'Stop voice search' : 'Search with your voice'"
                  [title]="isVoiceListening() ? 'Listening... click to stop' : 'Voice search'"
                  [class.bg-blue-500]="isVoiceListening()"
                  [class.border-blue-400]="isVoiceListening()"
                  [class.text-white]="isVoiceListening()"
                  [class.animate-pulse]="isVoiceListening()"
                  class="w-10 h-10 bg-[#13161b]/95 border border-white/[0.09] hover:border-blue-400/40 hover:bg-blue-500/12 rounded-2xl flex items-center justify-center shrink-0 cursor-pointer transition-all press-scale">
            <mat-icon class="!w-5 !h-5 !text-[20px]">{{ isVoiceListening() ? 'graphic_eq' : 'mic' }}</mat-icon>
          </button>
        </div>

        <!-- Right Controls -->
        <div class="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
          <!-- Mobile Search Toggle -->
          <button type="button"
                  (click)="toggleMobileSearch()"
                  aria-label="Toggle search bar"
                  class="sm:hidden w-9 h-9 flex items-center justify-center hover:bg-white/[0.08] hover:text-white rounded-xl cursor-pointer transition-colors press-scale">
            <mat-icon class="!w-5 !h-5 !text-[20px]">{{ mobileSearchOpen() ? 'close' : 'search' }}</mat-icon>
          </button>

          <a routerLink="/upload"
             class="h-9 px-3.5 brand-gradient-bg hover:brightness-110 rounded-xl cursor-pointer transition-all press-scale hidden md:inline-flex items-center gap-1.5 text-xs font-semibold text-white whitespace-nowrap shadow-[0_4px_18px_rgba(37,99,235,0.28)]"
             title="Upload Video">
            <mat-icon class="!w-[18px] !h-[18px] !text-[18px]">video_call</mat-icon>
            <span>Upload</span>
          </a>

          <!-- Profile Badge & YouTube Account Trigger -->
          <button type="button"
                  (click)="toggleProfileModal()"
                  class="flex items-center gap-2 p-1 pr-1 sm:pl-3 bg-[#13161b] border border-white/[0.09] hover:border-white/22 rounded-full transition-all press-scale cursor-pointer group shrink-0">
            <span class="text-xs font-semibold text-text-main/90 group-hover:text-white hidden sm:block max-w-[130px] truncate">
              {{ accountBadgeLabel() }}
            </span>
            <div class="relative w-7 h-7 rounded-full shrink-0">
              <div class="w-7 h-7 rounded-full overflow-hidden bg-slate-800 ring-1 ring-white/15 group-hover:ring-blue-400/50 transition-all">
                <img alt="User"
                     [src]="ytAuth.ytChannel()?.avatar || ytAuth.user()?.photoURL || fb.userProfile()?.photoURL || 'https://api.dicebear.com/7.x/bottts/svg?seed=me'"
                     referrerPolicy="no-referrer"
                     class="w-full h-full object-cover">
              </div>
              @if (ytAuth.isConnected()) {
                <span class="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-400 ring-2 ring-[#13161b]" title="Connected to YouTube"></span>
              } @else if (ytAuth.sessionPaused()) {
                <span class="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-amber-400 ring-2 ring-[#13161b]" title="Session paused — click to resume"></span>
              }
            </div>
          </button>
        </div>
      </header>

      <!-- Mobile Search Strip -->
      @if (mobileSearchOpen()) {
        <div class="sm:hidden px-3 py-2.5 bg-bg-secondary border-b border-border-color flex flex-col gap-1.5 shrink-0 z-40 relative">
          <div class="flex items-center gap-2">
            <div class="flex flex-1 bg-bg-primary border border-border-color rounded-full overflow-hidden h-9">
              <input type="text"
                     [(ngModel)]="searchQuery"
                     (ngModelChange)="onSearchInput($event)"
                     (focus)="onSearchFocus()"
                     (blur)="onSearchBlur()"
                     (keydown)="onSearchKeydown($event)"
                     placeholder="Search videos..."
                     autocomplete="off"
                     class="w-full bg-transparent px-4 text-sm outline-none text-text-main placeholder:text-text-muted/75" />
              <button type="button"
                      (click)="doSearch(); mobileSearchOpen.set(false)"
                      class="px-3.5 bg-bg-tertiary border-l border-border-color flex items-center justify-center cursor-pointer">
                <mat-icon class="!w-[18px] !h-[18px] !text-[18px]">search</mat-icon>
              </button>
            </div>
            <button type="button"
                    (click)="toggleVoiceSearch()"
                    [class.bg-accent-red]="isVoiceListening()"
                    [class.text-white]="isVoiceListening()"
                    class="w-9 h-9 bg-bg-primary border border-border-color rounded-full flex items-center justify-center shrink-0 cursor-pointer">
              <mat-icon class="!w-[18px] !h-[18px] !text-[18px]">{{ isVoiceListening() ? 'graphic_eq' : 'mic' }}</mat-icon>
            </button>
          </div>
          @if (showSuggestions() && suggestions().length > 0) {
            <div class="bg-[#141418] border border-white/15 rounded-xl overflow-hidden shadow-xl py-1">
              @for (item of suggestions(); track item) {
                <button type="button"
                        (mousedown)="selectSuggestion(item)"
                        class="w-full flex items-center gap-2.5 px-3.5 py-2 text-left text-xs text-text-main/90 hover:bg-white/10 cursor-pointer">
                  <mat-icon class="!w-4 !h-4 !text-[16px] text-text-muted shrink-0">search</mat-icon>
                  <span class="truncate">{{ item }}</span>
                </button>
              }
            </div>
          }
        </div>
      }

      <!-- Voice Search Notice Toast -->
      @if (headerToast()) {
        <div class="animate-toast-in fixed top-[74px] left-1/2 z-[60] bg-[#161b24]/96 backdrop-blur-xl border border-blue-400/25 text-zinc-50 text-xs font-medium px-4 py-2.5 rounded-full shadow-[0_14px_40px_rgba(0,0,0,0.65)] flex items-center gap-2 whitespace-nowrap">
          <mat-icon class="!w-4 !h-4 !text-[16px] text-blue-400">info</mat-icon>
          <span>{{ headerToast() }}</span>
        </div>
      }

      <!-- Main Layout -->
      <div class="flex flex-1 overflow-hidden relative">
        <!-- Mobile Drawer Backdrop -->
        @if (mobileDrawerOpen()) {
          <button type="button"
                  aria-label="Close navigation menu"
                  (click)="mobileDrawerOpen.set(false)"
                  class="md:hidden fixed inset-0 top-[60px] bg-black/65 backdrop-blur-[2px] z-40 border-0 cursor-default"></button>
        }

        <!-- Sidebar (Desktop collapsible mini-rail + Mobile slide-over drawer) -->
        <aside [class.w-[232px]]="!sidebarCollapsed() || mobileDrawerOpen()"
               [class.w-[72px]]="sidebarCollapsed() && !mobileDrawerOpen()"
               [class.flex]="mobileDrawerOpen()"
               [class.hidden]="!mobileDrawerOpen()"
               [class.fixed]="mobileDrawerOpen()"
               [class.top-[60px]]="mobileDrawerOpen()"
               [class.bottom-0]="mobileDrawerOpen()"
               [class.left-0]="mobileDrawerOpen()"
               [class.z-50]="mobileDrawerOpen()"
               [class.shadow-2xl]="mobileDrawerOpen()"
                class="md:flex md:static md:z-auto md:shadow-none bg-[#0d1015]/94 backdrop-blur-lg flex-col h-full overflow-y-auto no-scrollbar py-3.5 px-2.5 border-r border-white/[0.06] shrink-0 transition-[width] duration-200">
          <nav class="flex flex-col gap-1 pb-2 text-[13.5px]">
            <a routerLink="/"
               routerLinkActive="bg-blue-500/14 text-blue-200 font-semibold border-blue-400/22 shadow-[inset_0_1px_0_rgba(255,255,255,0.05)]"
               [routerLinkActiveOptions]="{ exact: true }"
               (click)="mobileDrawerOpen.set(false)"
               [class.justify-center]="sidebarCollapsed() && !mobileDrawerOpen()"
               [class.px-0]="sidebarCollapsed() && !mobileDrawerOpen()"
               class="flex items-center gap-3.5 px-3 py-2.5 rounded-xl border border-transparent hover:bg-white/[0.05] hover:text-white transition-all press-scale cursor-pointer text-text-main/80"
               title="Home">
              <mat-icon class="!w-[20px] !h-[20px] !text-[20px]">home</mat-icon>
              @if (!sidebarCollapsed() || mobileDrawerOpen()) {
                <span class="truncate">Home</span>
              }
            </a>
            <a routerLink="/shorts"
               routerLinkActive="bg-blue-500/14 text-blue-200 font-semibold border-blue-400/22 shadow-[inset_0_1px_0_rgba(255,255,255,0.05)]"
               (click)="mobileDrawerOpen.set(false)"
               [class.justify-center]="sidebarCollapsed() && !mobileDrawerOpen()"
               [class.px-0]="sidebarCollapsed() && !mobileDrawerOpen()"
               class="flex items-center gap-3.5 px-3 py-2.5 rounded-xl border border-transparent hover:bg-white/[0.05] hover:text-white transition-all press-scale cursor-pointer text-text-main/80"
               title="Shorts">
              <mat-icon class="!w-[20px] !h-[20px] !text-[20px]">bolt</mat-icon>
              @if (!sidebarCollapsed() || mobileDrawerOpen()) {
                <span class="truncate">Shorts</span>
              }
            </a>
            <a routerLink="/subscriptions"
               routerLinkActive="bg-blue-500/14 text-blue-200 font-semibold border-blue-400/22 shadow-[inset_0_1px_0_rgba(255,255,255,0.05)]"
               (click)="mobileDrawerOpen.set(false)"
               [class.justify-center]="sidebarCollapsed() && !mobileDrawerOpen()"
               [class.px-0]="sidebarCollapsed() && !mobileDrawerOpen()"
               class="flex items-center gap-3.5 px-3 py-2.5 rounded-xl border border-transparent hover:bg-white/[0.05] hover:text-white transition-all press-scale cursor-pointer text-text-main/80"
               title="Subscriptions">
              <mat-icon class="!w-[20px] !h-[20px] !text-[20px]">subscriptions</mat-icon>
              @if (!sidebarCollapsed() || mobileDrawerOpen()) {
                <span class="truncate">Subscriptions</span>
              }
            </a>
          </nav>

          <hr class="h-[1px] bg-white/[0.06] border-0 my-3 mx-1.5">

          <nav class="flex flex-col gap-1 pb-3 text-[13.5px]">
            @if (!sidebarCollapsed() || mobileDrawerOpen()) {
              <div class="px-3 py-1.5 text-[10.5px] font-bold uppercase tracking-[0.12em] text-text-muted/80 flex items-center gap-1">
                <span>Library</span>
                <mat-icon class="!w-3.5 !h-3.5 !text-[14px]">chevron_right</mat-icon>
              </div>
            }
            <a [routerLink]="['/history']"
               [queryParams]="{tab: 'history'}"
               routerLinkActive="bg-blue-500/14 text-blue-200 font-semibold border-blue-400/22 shadow-[inset_0_1px_0_rgba(255,255,255,0.05)]"
               (click)="mobileDrawerOpen.set(false)"
               [class.justify-center]="sidebarCollapsed() && !mobileDrawerOpen()"
               [class.px-0]="sidebarCollapsed() && !mobileDrawerOpen()"
               class="flex items-center gap-3.5 px-3 py-2.5 rounded-xl border border-transparent hover:bg-white/[0.05] hover:text-white transition-all press-scale cursor-pointer text-text-main/80"
               title="History">
              <mat-icon class="!w-[20px] !h-[20px] !text-[20px]">history</mat-icon>
              @if (!sidebarCollapsed() || mobileDrawerOpen()) {
                <span class="truncate">History</span>
              }
            </a>
            <a [routerLink]="['/history']"
               [queryParams]="{tab: 'playlists'}"
               routerLinkActive="bg-blue-500/14 text-blue-200 font-semibold border-blue-400/22 shadow-[inset_0_1px_0_rgba(255,255,255,0.05)]"
               (click)="mobileDrawerOpen.set(false)"
               [class.justify-center]="sidebarCollapsed() && !mobileDrawerOpen()"
               [class.px-0]="sidebarCollapsed() && !mobileDrawerOpen()"
               class="flex items-center gap-3.5 px-3 py-2.5 rounded-xl border border-transparent hover:bg-white/[0.05] hover:text-white transition-all press-scale cursor-pointer text-text-main/80"
               title="Playlists">
              <mat-icon class="!w-[20px] !h-[20px] !text-[20px]">playlist_play</mat-icon>
              @if (!sidebarCollapsed() || mobileDrawerOpen()) {
                <span class="truncate">Playlists</span>
              }
            </a>
            <a [routerLink]="['/history']"
               [queryParams]="{tab: 'watch-later'}"
               routerLinkActive="bg-blue-500/14 text-blue-200 font-semibold border-blue-400/22 shadow-[inset_0_1px_0_rgba(255,255,255,0.05)]"
               (click)="mobileDrawerOpen.set(false)"
               [class.justify-center]="sidebarCollapsed() && !mobileDrawerOpen()"
               [class.px-0]="sidebarCollapsed() && !mobileDrawerOpen()"
               class="flex items-center gap-3.5 px-3 py-2.5 rounded-xl border border-transparent hover:bg-white/[0.05] hover:text-white transition-all press-scale cursor-pointer text-text-main/80"
               title="Watch Later">
              <mat-icon class="!w-[20px] !h-[20px] !text-[20px]">watch_later</mat-icon>
              @if (!sidebarCollapsed() || mobileDrawerOpen()) {
                <span class="truncate">Watch Later</span>
              }
            </a>
            <a [routerLink]="['/history']"
               [queryParams]="{tab: 'liked'}"
               routerLinkActive="bg-blue-500/14 text-blue-200 font-semibold border-blue-400/22 shadow-[inset_0_1px_0_rgba(255,255,255,0.05)]"
               (click)="mobileDrawerOpen.set(false)"
               [class.justify-center]="sidebarCollapsed() && !mobileDrawerOpen()"
               [class.px-0]="sidebarCollapsed() && !mobileDrawerOpen()"
               class="flex items-center gap-3.5 px-3 py-2.5 rounded-xl border border-transparent hover:bg-white/[0.05] hover:text-white transition-all press-scale cursor-pointer text-text-main/80"
               title="Liked Videos">
              <mat-icon class="!w-[20px] !h-[20px] !text-[20px]">thumb_up</mat-icon>
              @if (!sidebarCollapsed() || mobileDrawerOpen()) {
                <span class="truncate">Liked Videos</span>
              }
            </a>
            <a routerLink="/your-videos"
               routerLinkActive="bg-blue-500/14 text-blue-200 font-semibold border-blue-400/22 shadow-[inset_0_1px_0_rgba(255,255,255,0.05)]"
               (click)="mobileDrawerOpen.set(false)"
               [class.justify-center]="sidebarCollapsed() && !mobileDrawerOpen()"
               [class.px-0]="sidebarCollapsed() && !mobileDrawerOpen()"
               class="flex items-center gap-3.5 px-3 py-2.5 rounded-xl border border-transparent hover:bg-white/[0.05] hover:text-white transition-all press-scale cursor-pointer text-text-main/80"
               title="Your Videos">
              <mat-icon class="!w-[20px] !h-[20px] !text-[20px]" [class.text-emerald-400]="ytAuth.isConnected()">video_library</mat-icon>
              @if (!sidebarCollapsed() || mobileDrawerOpen()) {
                <span class="truncate">Your Videos</span>
              }
            </a>
          </nav>

          @if (mobileDrawerOpen()) {
            <hr class="h-[1px] bg-white/[0.06] border-0 my-2.5 mx-1.5">
            <a routerLink="/upload"
               (click)="mobileDrawerOpen.set(false)"
               class="flex items-center gap-3.5 px-3 py-2.5 rounded-xl hover:bg-blue-500/12 transition-colors cursor-pointer text-blue-200 text-[13.5px]">
              <mat-icon class="!w-[20px] !h-[20px] !text-[20px] text-blue-400">video_call</mat-icon>
              <span>Upload Video</span>
            </a>
          }
        </aside>

        <!-- Content -->
        <main class="flex-grow p-0 overflow-y-auto no-scrollbar relative w-full bg-bg-primary min-w-0">
          <router-outlet></router-outlet>
        </main>
      </div>

      <!-- Spacious Tabbed Account & YouTube Sync Modal -->
      @if (showProfileModal()) {
        <div class="animate-modal-backdrop fixed inset-0 bg-black/78 backdrop-blur-md flex items-center justify-center z-50 p-4"
             (click)="showProfileModal.set(false)"
             (keydown.escape)="showProfileModal.set(false)"
             tabindex="0"
             role="dialog"
             aria-modal="true"
             aria-label="Account and YouTube Sync settings">
          <div class="animate-modal-in relative bg-[#13161b] border border-white/[0.09] rounded-3xl w-full max-w-xl shadow-[0_32px_96px_rgba(0,0,0,0.88)] overflow-hidden flex flex-col"
               (click)="$event.stopPropagation()"
               (keydown)="$event.stopPropagation()"
               tabindex="0">

            <!-- Cool Sapphire Identity Hero Header -->
            <div class="relative px-6 pt-6 pb-5 border-b border-white/[0.07] bg-[radial-gradient(ellipse_at_top_left,rgba(59,130,246,0.14),transparent_58%),radial-gradient(ellipse_at_top_right,rgba(148,163,184,0.08),transparent_52%)]">
              <button type="button"
                      (click)="showProfileModal.set(false)"
                      aria-label="Close modal"
                      class="absolute top-4 right-4 w-9 h-9 flex items-center justify-center hover:bg-white/[0.08] rounded-full text-text-muted hover:text-white cursor-pointer transition-colors press-scale">
                <mat-icon class="!w-5 !h-5 !text-[20px]">close</mat-icon>
              </button>

              <div class="flex items-center gap-4 pr-10">
                <div class="relative w-14 h-14 rounded-full shrink-0">
                  <img [src]="ytAuth.ytChannel()?.avatar || ytAuth.user()?.photoURL || fb.userProfile()?.photoURL || 'https://api.dicebear.com/7.x/bottts/svg?seed=me'"
                       referrerPolicy="no-referrer"
                       alt="Account avatar"
                       class="w-14 h-14 rounded-full object-cover bg-slate-800 ring-2 ring-blue-400/50 shadow-[0_6px_24px_rgba(59,130,246,0.22)]">
                  @if (ytAuth.isConnected()) {
                    <span class="absolute bottom-0 right-0 w-3.5 h-3.5 rounded-full bg-emerald-400 ring-2 ring-[#13161b]"></span>
                  } @else if (ytAuth.sessionPaused()) {
                    <span class="absolute bottom-0 right-0 w-3.5 h-3.5 rounded-full bg-amber-400 ring-2 ring-[#13161b]"></span>
                  }
                </div>
                <div class="min-w-0 flex-1">
                  <h3 class="font-[var(--font-display)] font-bold text-lg text-white truncate">
                    {{ ytAuth.isConnected() ? (ytAuth.ytChannel()?.title || ytAuth.user()?.displayName || 'YouTube Account') : (fb.userProfile()?.displayName || 'Guest Viewer') }}
                  </h3>
                  <div class="flex items-center flex-wrap gap-2 mt-0.5 text-xs">
                    @if (ytAuth.isConnected()) {
                      <span class="text-slate-300 truncate">{{ ytAuth.ytChannel()?.handle || ytAuth.user()?.email }}</span>
                      <span class="text-slate-600">&middot;</span>
                      <span class="text-emerald-400 font-semibold">YouTube Connected</span>
                    } @else if (ytAuth.sessionPaused()) {
                      <span class="text-slate-300 truncate">{{ ytAuth.user()?.email }}</span>
                      <span class="text-slate-600">&middot;</span>
                      <span class="text-amber-400 font-semibold">Session paused</span>
                    } @else {
                      <span class="text-slate-400">Guest mode &middot; Saved locally on this device</span>
                    }
                  </div>
                </div>
              </div>

              <!-- Segmented Tabs -->
              <div class="mt-5 grid grid-cols-3 gap-1 p-1 rounded-2xl bg-black/30 border border-white/[0.06]" role="tablist" aria-label="Account settings tabs">
                <button type="button"
                        role="tab"
                        [attr.aria-selected]="profileTab() === 'account'"
                        (click)="profileTab.set('account')"
                        [ngClass]="profileTab() === 'account' ? 'bg-[#202632] text-white shadow-sm' : 'text-slate-400 hover:text-white'"
                        class="py-2 rounded-xl text-xs font-semibold transition-all cursor-pointer">
                  Account
                </button>
                <button type="button"
                        role="tab"
                        [attr.aria-selected]="profileTab() === 'privacy'"
                        (click)="profileTab.set('privacy')"
                        [ngClass]="profileTab() === 'privacy' ? 'bg-[#202632] text-white shadow-sm' : 'text-slate-400 hover:text-white'"
                        class="py-2 rounded-xl text-xs font-semibold transition-all cursor-pointer">
                  Privacy
                </button>
                <button type="button"
                        role="tab"
                        [attr.aria-selected]="profileTab() === 'profile'"
                        (click)="profileTab.set('profile')"
                        [ngClass]="profileTab() === 'profile' ? 'bg-[#202632] text-white shadow-sm' : 'text-slate-400 hover:text-white'"
                        class="py-2 rounded-xl text-xs font-semibold transition-all cursor-pointer">
                  Local Profile
                </button>
              </div>
            </div>

            <!-- Spacious Tab Body (zero nested cards inside cards) -->
            <div class="p-6 min-h-[260px] flex flex-col justify-between gap-6">
              @if (profileTab() === 'account') {
                <div class="animate-panel-in flex flex-col gap-6">
                  <!-- Clean 2-column unboxed sync summary -->
                  <div class="grid grid-cols-1 sm:grid-cols-2 gap-4 pb-5 border-b border-white/[0.07]">
                    <div class="flex items-start gap-3">
                      <mat-icon class="!w-5 !h-5 !text-[20px] text-emerald-400 shrink-0 mt-0.5">sync</mat-icon>
                      <div>
                        <p class="text-xs font-semibold text-white">Transfers to YouTube</p>
                        <p class="text-xs text-slate-400 mt-0.5 leading-relaxed">Uploads, likes, comments, and subscriptions sync directly when connected.</p>
                      </div>
                    </div>
                    <div class="flex items-start gap-3">
                      <mat-icon class="!w-5 !h-5 !text-[20px] text-blue-400 shrink-0 mt-0.5">visibility_off</mat-icon>
                      <div>
                        <p class="text-xs font-semibold text-white">Private watch history</p>
                        <p class="text-xs text-slate-400 mt-0.5 leading-relaxed">Playback progress and recommendations stay 100% local on this device.</p>
                      </div>
                    </div>
                  </div>

                  @if (ytAuth.isConnected()) {
                    <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <a routerLink="/upload"
                         (click)="showProfileModal.set(false)"
                         class="h-11 px-4 rounded-2xl brand-gradient-bg text-white font-semibold text-xs flex items-center justify-center gap-2 hover:brightness-110 transition press-scale shadow-[0_6px_22px_rgba(37,99,235,0.28)]">
                        <mat-icon class="!w-4 !h-4 !text-[18px]">upload</mat-icon>
                        <span>Upload Video</span>
                      </a>
                      <a routerLink="/your-videos"
                         (click)="showProfileModal.set(false)"
                         class="h-11 px-4 rounded-2xl bg-white/[0.06] hover:bg-white/[0.1] border border-white/[0.1] text-white font-semibold text-xs flex items-center justify-center gap-2 transition press-scale">
                        <mat-icon class="!w-4 !h-4 !text-[18px] text-blue-400">video_library</mat-icon>
                        <span>Your Videos</span>
                      </a>
                    </div>

                    <div class="flex items-center justify-between gap-3 pt-2">
                      <button type="button"
                              (click)="switchYouTubeAccount()"
                              class="text-xs font-semibold text-slate-300 hover:text-blue-300 transition cursor-pointer flex items-center gap-1.5">
                        <mat-icon class="!w-4 !h-4 !text-[16px]">swap_horiz</mat-icon>
                        <span>Switch Google account</span>
                      </button>
                      <button type="button"
                              (click)="disconnectYouTube()"
                              class="px-4 py-2 rounded-xl bg-white/[0.05] hover:bg-red-500/15 border border-white/[0.09] hover:border-red-500/35 text-xs font-semibold text-slate-300 hover:text-red-300 cursor-pointer transition press-scale">
                        Sign out
                      </button>
                    </div>
                  } @else if (ytAuth.sessionPaused()) {
                    <p class="text-sm text-slate-300 leading-relaxed">
                      Welcome back, <strong class="text-white">{{ ytAuth.user()?.email }}</strong>. Refresh your token in one click to resume syncing uploads, likes, comments, and subscriptions.
                    </p>
                    <div class="flex flex-wrap items-center gap-2.5">
                      <button type="button"
                              (click)="resumeYouTube()"
                              [disabled]="ytAuth.isSigningIn()"
                              class="flex-1 min-w-[180px] h-11 rounded-2xl bg-white hover:bg-zinc-100 disabled:opacity-60 text-[#0b0d10] font-bold text-xs flex items-center justify-center gap-2 shadow-lg cursor-pointer transition press-scale">
                        @if (ytAuth.isSigningIn()) {
                          <mat-icon class="!w-4 !h-4 !text-[16px] animate-spin">sync</mat-icon>
                          <span>Resuming...</span>
                        } @else {
                          <mat-icon class="!w-4 !h-4 !text-[16px]">refresh</mat-icon>
                          <span>Resume Session</span>
                        }
                      </button>
                      <button type="button"
                              (click)="switchYouTubeAccount()"
                              class="h-11 px-4 rounded-2xl bg-white/[0.06] hover:bg-white/[0.1] border border-white/[0.1] text-xs font-semibold text-white cursor-pointer transition press-scale">
                        Switch
                      </button>
                      <button type="button"
                              (click)="disconnectYouTube()"
                              class="h-11 px-4 rounded-2xl bg-white/[0.04] hover:bg-red-500/15 border border-white/[0.09] text-xs font-semibold text-slate-300 hover:text-red-300 cursor-pointer transition press-scale">
                        Sign out
                      </button>
                    </div>
                  } @else {
                    <p class="text-sm text-slate-300 leading-relaxed">
                      You're browsing as a Guest. Connect your Google account to unlock uploads, Your Videos, and real YouTube syncing.
                    </p>
                    <button type="button"
                            (click)="connectYouTube()"
                            [disabled]="ytAuth.isSigningIn()"
                            class="w-full h-12 rounded-2xl bg-white hover:bg-zinc-100 disabled:opacity-60 text-[#0b0d10] font-bold text-sm flex items-center justify-center gap-3 shadow-lg cursor-pointer transition press-scale">
                      @if (ytAuth.isSigningIn()) {
                        <mat-icon class="!w-5 !h-5 !text-[18px] animate-spin">sync</mat-icon>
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
                  }

                  @if (ytAuth.authError()) {
                    <p class="text-xs text-red-400 leading-snug">{{ ytAuth.authError() }}</p>
                  }
                </div>
              } @else if (profileTab() === 'privacy') {
                <div class="animate-panel-in flex flex-col gap-6">
                  <div class="flex items-start justify-between gap-4 pb-6 border-b border-white/[0.07]">
                    <div class="flex items-start gap-3 min-w-0">
                      <mat-icon class="!w-5 !h-5 !text-[20px] shrink-0 mt-0.5"
                                [ngClass]="fb.historyPaused() ? 'text-blue-400' : 'text-slate-400'">
                        {{ fb.historyPaused() ? 'pause_circle' : 'history' }}
                      </mat-icon>
                      <div class="min-w-0">
                        <p class="text-sm font-semibold text-white">Pause watch history</p>
                        <p class="text-xs text-slate-400 leading-relaxed mt-1">
                          Stops saving newly watched videos and prevents your Home recommendations from shifting based on what you watch.
                        </p>
                      </div>
                    </div>
                    <button type="button"
                            (click)="togglePauseHistory()"
                            role="switch"
                            [attr.aria-checked]="fb.historyPaused()"
                            class="w-12 h-6 rounded-full p-0.5 transition-colors cursor-pointer shrink-0 flex items-center mt-0.5"
                            [ngClass]="fb.historyPaused() ? 'bg-blue-500 justify-end' : 'bg-slate-700 justify-start'">
                      <span class="w-5 h-5 rounded-full bg-white shadow-sm block"></span>
                    </button>
                  </div>

                  <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-1">
                    <div>
                      <p class="text-sm font-semibold text-white">Reset local app data</p>
                      <p class="text-xs text-slate-400 mt-1">Clears local history, saved lists, and profile settings from this browser.</p>
                    </div>
                    <button type="button"
                            (click)="clearAllLocalData()"
                            class="h-10 px-4 rounded-xl bg-red-500/10 hover:bg-red-500/20 border border-red-500/25 text-xs font-semibold text-red-300 flex items-center justify-center gap-1.5 cursor-pointer transition press-scale shrink-0">
                      <mat-icon class="!w-4 !h-4 !text-[16px]">delete_forever</mat-icon>
                      <span>Clear Local Data</span>
                    </button>
                  </div>
                </div>
              } @else {
                <div class="animate-panel-in flex flex-col gap-6">
                  <div class="flex flex-col sm:flex-row items-center gap-5">
                    <div class="relative shrink-0">
                      <img [src]="editPhotoUrl"
                           alt="Local avatar preview"
                           referrerPolicy="no-referrer"
                           class="w-16 h-16 rounded-full object-cover bg-slate-800 ring-2 ring-blue-400/40 shadow-lg">
                      <button type="button"
                              (click)="randomizeAvatar()"
                              class="absolute -bottom-1 -right-1 w-7 h-7 rounded-full bg-[#202632] hover:bg-blue-500 hover:text-white border border-white/15 text-slate-200 flex items-center justify-center cursor-pointer transition press-scale shadow-md"
                              title="Randomize Avatar">
                        <mat-icon class="!w-3.5 !h-3.5 !text-[15px]">shuffle</mat-icon>
                      </button>
                    </div>

                    <div class="flex flex-col gap-1.5 flex-1 w-full min-w-0">
                      <label for="displayNameInput" class="text-xs font-semibold text-slate-300">Local Display Name</label>
                      <input id="displayNameInput"
                             type="text"
                             [(ngModel)]="editDisplayName"
                             placeholder="Enter your display name"
                             class="w-full h-11 bg-[#0b0d10] border border-white/[0.12] rounded-xl px-3.5 text-sm text-white outline-none focus:border-blue-400/60 transition">
                      <span class="text-[11px] text-slate-500">Used for local comments and Guest sessions only.</span>
                    </div>
                  </div>

                  <div class="flex items-center justify-end gap-2.5 pt-3 border-t border-white/[0.07]">
                    <button type="button"
                            (click)="showProfileModal.set(false)"
                            class="h-10 px-4 rounded-xl text-xs font-semibold text-slate-400 hover:text-white hover:bg-white/[0.06] transition cursor-pointer">
                      Cancel
                    </button>
                    <button type="button"
                            (click)="saveProfileChanges()"
                            class="h-10 px-5 rounded-xl brand-gradient-bg hover:brightness-110 text-white font-semibold text-xs transition press-scale cursor-pointer shadow-[0_6px_20px_rgba(37,99,235,0.28)]">
                      Save Local Profile
                    </button>
                  </div>
                </div>
              }
            </div>
          </div>
        </div>
      }

      <!-- First-Visit Full-Screen Welcome Auth Gate Modal -->
      @if (ytAuth.showAuthGate()) {
        <div class="animate-modal-backdrop fixed inset-0 bg-[#06080b]/92 backdrop-blur-xl flex items-center justify-center z-[100] p-4"
             role="dialog"
             aria-modal="true"
             aria-label="Welcome to Streamly">
          <div class="animate-modal-in relative w-full max-w-lg bg-[#13161b]/96 border border-white/[0.09] rounded-3xl p-7 sm:p-9 shadow-[0_28px_90px_rgba(0,0,0,0.9)] flex flex-col items-center text-center gap-6 overflow-hidden">
            <div class="absolute -top-24 left-1/3 -translate-x-1/2 w-72 h-52 rounded-full bg-blue-500/12 blur-3xl pointer-events-none"></div>
            <div class="absolute -top-20 left-2/3 -translate-x-1/2 w-60 h-44 rounded-full bg-slate-400/10 blur-3xl pointer-events-none"></div>

            <!-- Sculpted Sapphire S Prism Mark -->
            <div class="relative flex items-center gap-3">
              <span class="relative w-12 h-12 rounded-2xl bg-[#12161f] ring-1 ring-blue-400/35 shadow-[0_8px_28px_rgba(59,130,246,0.24)] flex items-center justify-center overflow-hidden">
                <span class="absolute inset-0 bg-[radial-gradient(circle_at_24%_18%,rgba(96,165,250,0.3),transparent_56%),radial-gradient(circle_at_82%_85%,rgba(37,99,235,0.32),transparent_58%)] pointer-events-none"></span>
                <svg viewBox="0 0 40 40" class="w-7 h-7 relative z-10" fill="none" aria-hidden="true">
                  <defs>
                    <linearGradient id="streamlyPrismGate" x1="10" y1="8" x2="30" y2="32" gradientUnits="userSpaceOnUse">
                      <stop offset="0%" stop-color="#dbeafe" />
                      <stop offset="48%" stop-color="#3b82f6" />
                      <stop offset="100%" stop-color="#1d4ed8" />
                    </linearGradient>
                  </defs>
                  <path d="M13.5 10.5H28.5L23.8 17.5H15.2L26.8 23.5L22.2 30H11.5L16.2 23.5H23.5L12.8 17.5L13.5 10.5Z" fill="url(#streamlyPrismGate)" />
                </svg>
              </span>
              <span class="flex items-baseline leading-none font-[var(--font-display)]">
                <span class="text-3xl font-bold tracking-[-0.035em] text-zinc-50">Stream</span>
                <span class="text-3xl font-bold tracking-[-0.035em] brand-gradient-text">ly</span>
              </span>
            </div>

            <div class="relative flex flex-col gap-2">
              <h2 class="font-[var(--font-display)] text-2xl font-bold tracking-tight text-white">Choose how you want to watch</h2>
              <p class="text-sm text-slate-400 leading-relaxed max-w-md">
                Sign in with Google to upload videos and sync likes, comments, and subscriptions with YouTube — or jump right in as a Guest.
              </p>
            </div>

            <!-- Side-by-side Action Buttons -->
            <div class="relative w-full grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button type="button"
                      (click)="gateSignIn()"
                      [disabled]="ytAuth.isSigningIn()"
                      class="h-12 px-4 rounded-2xl bg-white hover:bg-zinc-100 disabled:opacity-60 text-[#0b0d10] font-bold text-sm flex items-center justify-center gap-2.5 shadow-lg cursor-pointer transition press-scale">
                @if (ytAuth.isSigningIn()) {
                  <mat-icon class="!w-5 !h-5 !text-[20px] animate-spin">sync</mat-icon>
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

              <button type="button"
                      (click)="gateGuest()"
                      class="h-12 px-4 rounded-2xl bg-white/[0.06] hover:bg-white/[0.11] border border-white/[0.11] hover:border-blue-400/40 text-white font-bold text-sm flex items-center justify-center gap-2 cursor-pointer transition press-scale">
                <mat-icon class="!w-5 !h-5 !text-[20px] text-blue-400">person_outline</mat-icon>
                <span>Continue as Guest</span>
              </button>
            </div>

            @if (ytAuth.authError()) {
              <p class="relative text-xs text-red-400 leading-snug -mt-2">{{ ytAuth.authError() }}</p>
            }

            <!-- Comparison Summary -->
            <div class="relative w-full grid grid-cols-1 sm:grid-cols-2 gap-3 text-left text-[11px] pt-4 border-t border-white/[0.08]">
              <div class="flex items-start gap-2 text-emerald-300/90">
                <mat-icon class="!w-4 !h-4 !text-[16px] shrink-0 mt-0.5">check_circle</mat-icon>
                <span><strong>Google:</strong> Uploads, likes, comments &amp; subs sync to YouTube, plus unlocks Your Videos.</span>
              </div>
              <div class="flex items-start gap-2 text-slate-400">
                <mat-icon class="!w-4 !h-4 !text-[16px] text-blue-400/80 shrink-0 mt-0.5">lock</mat-icon>
                <span><strong>Guest:</strong> Saves watch history locally only. Cannot transfer subs, likes, or uploads to YouTube.</span>
              </div>
            </div>

            <p class="relative text-[11px] text-slate-500 -mt-2">
              Watch history &amp; playback resume always stay private on this device.
            </p>
          </div>
        </div>
      }
    </div>
  `
})
export class LayoutComponent {
  fb = inject(FirebaseService);
  ytAuth = inject(YoutubeAuthService);
  ys = inject(YoutubeService);
  router = inject(Router);
  searchQuery = '';

  sidebarCollapsed = signal(false);
  mobileDrawerOpen = signal(false);
  mobileSearchOpen = signal(false);
  isVoiceListening = signal(false);
  headerToast = signal<string | null>(null);
  showProfileModal = signal(false);
  profileTab = signal<'account' | 'privacy' | 'profile'>('account');
  editDisplayName = '';
  editPhotoUrl = '';

  suggestions = signal<string[]>([]);
  showSuggestions = signal(false);
  activeSuggestionIdx = signal(-1);

  private recognition: any = null;
  private toastTimer?: any;
  private suggestTimer?: any;
  private blurTimer?: any;

  accountBadgeLabel(): string {
    if (this.ytAuth.isConnected()) {
      return this.ytAuth.ytChannel()?.title || this.ytAuth.user()?.displayName || 'Connected';
    }
    if (this.ytAuth.sessionPaused()) {
      return 'Resume';
    }
    if (this.ytAuth.isGuest()) {
      return 'Guest';
    }
    return 'Sign in';
  }

  toggleMobileSearch() {
    this.mobileSearchOpen.update(v => !v);
  }

  toggleSidebar() {
    if (typeof window !== 'undefined' && window.innerWidth < 768) {
      this.mobileDrawerOpen.update(v => !v);
    } else {
      this.sidebarCollapsed.update(v => !v);
    }
  }

  toggleVoiceSearch() {
    if (typeof window === 'undefined') return;

    if (this.isVoiceListening() && this.recognition) {
      try {
        this.recognition.stop();
      } catch {
        // ignore
      }
      this.isVoiceListening.set(false);
      return;
    }

    const SpeechRecognitionCtor = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognitionCtor) {
      this.showHeaderToast('Voice search is not supported in this browser.');
      return;
    }

    try {
      const rec = new SpeechRecognitionCtor();
      rec.lang = navigator.language || 'en-US';
      rec.interimResults = false;
      rec.maxAlternatives = 1;
      this.recognition = rec;

      rec.onstart = () => {
        this.isVoiceListening.set(true);
        this.showHeaderToast('Listening... speak your search query');
      };

      rec.onresult = (event: any) => {
        const transcript = event?.results?.[0]?.[0]?.transcript?.trim();
        if (transcript) {
          this.searchQuery = transcript;
          this.mobileSearchOpen.set(false);
          this.doSearch();
        }
      };

      rec.onerror = (event: any) => {
        this.isVoiceListening.set(false);
        const err = event?.error;
        if (err === 'not-allowed') {
          this.showHeaderToast('Microphone permission denied.');
        } else if (err !== 'aborted') {
          this.showHeaderToast('Could not capture voice query. Please try again.');
        }
      };

      rec.onend = () => {
        this.isVoiceListening.set(false);
      };

      rec.start();
    } catch {
      this.isVoiceListening.set(false);
      this.showHeaderToast('Could not start voice search.');
    }
  }

  private showHeaderToast(msg: string) {
    this.headerToast.set(msg);
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => this.headerToast.set(null), 3200);
  }

  toggleProfileModal() {
    const p = this.fb.userProfile();
    this.editDisplayName = p?.displayName || 'Viewer';
    this.editPhotoUrl = p?.photoURL || 'https://api.dicebear.com/7.x/bottts/svg?seed=viewer';
    if (!this.showProfileModal()) {
      this.profileTab.set('account');
    }
    this.showProfileModal.update(v => !v);
  }

  randomizeAvatar() {
    const seed = 'avatar_' + Math.random().toString(36).substring(2, 7);
    this.editPhotoUrl = `https://api.dicebear.com/7.x/bottts/svg?seed=${seed}`;
  }

  async connectYouTube() {
    const ok = await this.ytAuth.signInWithGoogle();
    if (ok) {
      const ch = this.ytAuth.ytChannel();
      this.editDisplayName = ch?.title || this.ytAuth.user()?.displayName || this.editDisplayName;
      this.editPhotoUrl = ch?.avatar || this.ytAuth.user()?.photoURL || this.editPhotoUrl;
      this.showHeaderToast('Connected to YouTube — watch history stays private on device.');
    }
  }

  async resumeYouTube() {
    const ok = await this.ytAuth.signInWithGoogle();
    if (ok) {
      this.showHeaderToast('YouTube session resumed.');
    }
  }

  async switchYouTubeAccount() {
    const ok = await this.ytAuth.signInWithGoogle({ switchAccount: true });
    if (ok) {
      const ch = this.ytAuth.ytChannel();
      this.editDisplayName = ch?.title || this.ytAuth.user()?.displayName || this.editDisplayName;
      this.editPhotoUrl = ch?.avatar || this.ytAuth.user()?.photoURL || this.editPhotoUrl;
      this.showHeaderToast('Switched YouTube account.');
    }
  }

  async gateSignIn() {
    const ok = await this.ytAuth.signInWithGoogle();
    if (ok) {
      this.showHeaderToast('Welcome! Connected to YouTube — watch history stays private.');
    }
  }

  gateGuest() {
    this.ytAuth.continueAsGuest();
    this.showHeaderToast('Browsing as Guest — history stays local on this device.');
  }

  async disconnectYouTube() {
    await this.ytAuth.disconnect();
    this.showHeaderToast('Signed out — now browsing as Guest.');
  }

  saveProfileChanges() {
    this.fb.updateProfile(this.editDisplayName, this.editPhotoUrl);
    this.showProfileModal.set(false);
  }

  togglePauseHistory() {
    const paused = this.fb.toggleHistoryPaused();
    this.showHeaderToast(
      paused
        ? 'Watch history paused — recommendations won\'t change.'
        : 'Watch history resumed.'
    );
  }

  clearAllLocalData() {
    if (typeof window !== 'undefined' && window.localStorage) {
      localStorage.clear();
      this.fb.signOut();
      this.showProfileModal.set(false);
      window.location.reload();
    }
  }

  onSearchInput(val: string) {
    this.activeSuggestionIdx.set(-1);
    if (this.suggestTimer) clearTimeout(this.suggestTimer);
    const trimmed = (val || '').trim();
    if (!trimmed) {
      this.suggestions.set([]);
      this.showSuggestions.set(false);
      return;
    }
    this.suggestTimer = setTimeout(async () => {
      const list = await this.ys.getSearchSuggestions(trimmed);
      if (this.searchQuery.trim() === trimmed) {
        this.suggestions.set(list);
        this.showSuggestions.set(list.length > 0);
      }
    }, 180);
  }

  onSearchFocus() {
    if (this.blurTimer) clearTimeout(this.blurTimer);
    if (this.suggestions().length > 0 && this.searchQuery.trim()) {
      this.showSuggestions.set(true);
    }
  }

  onSearchBlur() {
    this.blurTimer = setTimeout(() => {
      this.showSuggestions.set(false);
      this.activeSuggestionIdx.set(-1);
    }, 160);
  }

  onSearchKeydown(event: KeyboardEvent) {
    const list = this.suggestions();
    if (event.key === 'Escape') {
      this.showSuggestions.set(false);
      this.activeSuggestionIdx.set(-1);
      return;
    }
    if (event.key === 'ArrowDown' && list.length > 0) {
      event.preventDefault();
      this.showSuggestions.set(true);
      this.activeSuggestionIdx.update(i => (i + 1) % list.length);
      return;
    }
    if (event.key === 'ArrowUp' && list.length > 0) {
      event.preventDefault();
      this.showSuggestions.set(true);
      this.activeSuggestionIdx.update(i => (i <= 0 ? list.length - 1 : i - 1));
      return;
    }
    if (event.key === 'Enter') {
      const idx = this.activeSuggestionIdx();
      if (this.showSuggestions() && idx >= 0 && list[idx]) {
        event.preventDefault();
        this.selectSuggestion(list[idx]);
      } else {
        this.doSearch();
      }
    }
  }

  selectSuggestion(term: string) {
    this.searchQuery = term;
    this.showSuggestions.set(false);
    this.mobileSearchOpen.set(false);
    this.activeSuggestionIdx.set(-1);
    this.doSearch();
  }

  clearSearch() {
    this.searchQuery = '';
    this.suggestions.set([]);
    this.showSuggestions.set(false);
    this.activeSuggestionIdx.set(-1);
  }

  doSearch() {
    this.showSuggestions.set(false);
    this.activeSuggestionIdx.set(-1);
    const q = this.searchQuery.trim();
    if (q) {
      this.fb.recordSearchQuery(q);
      this.router.navigate(['/search'], { queryParams: { q } });
    }
  }
}
