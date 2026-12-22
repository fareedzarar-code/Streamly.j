/* eslint-disable @typescript-eslint/no-explicit-any */
import { Component, inject, OnInit, OnDestroy, signal, computed, ViewChild, ElementRef } from '@angular/core';
import { CommonModule, Location } from '@angular/common';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { MatIconModule } from '@angular/material/icon';
import { FirebaseService, Comment } from './firebase.service';
import { YoutubeService } from './youtube.service';
import { YoutubeAuthService } from './youtube-auth.service';
import { SubtitleService } from './subtitle.service';
import { VoskSubtitleService } from './vosk-subtitle.service';
import { formatDistanceToNow } from 'date-fns';
import { FormsModule } from '@angular/forms';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';

export type PlayerEngine = 'studio' | 'cinema' | 'native';
export type SubtitleMode = 'off' | 'native-yt' | 'transcript' | 'live' | 'uploaded';

@Component({
  selector: 'app-watch',
  standalone: true,
  imports: [CommonModule, MatIconModule, FormsModule, RouterLink],
  template: `
    <div class="animate-page-in flex flex-col lg:flex-row w-full h-full p-0 lg:p-6 lg:gap-6 lg:max-w-[1800px] mx-auto pb-24 lg:pb-6 relative z-0">
      
      <!-- Main Video Column -->
      <div class="flex-1 w-full lg:max-w-[1200px] flex flex-col min-w-0 text-text-main">
          
        <!-- Cinema Video Player Container -->
        <div #playerContainer
             (mouseleave)="onMouseLeavePlayer()"
             [class.!w-screen]="isFullscreen()"
             [class.!h-screen]="isFullscreen()"
             [class.!max-w-none]="isFullscreen()"
             [class.!rounded-none]="isFullscreen()"
             [class.!aspect-auto]="isFullscreen()"
             class="relative w-full min-h-[260px] sm:min-h-[360px] md:min-h-[450px] lg:min-h-[540px] aspect-video bg-[#050507] rounded-none lg:rounded-2xl overflow-hidden group shadow-[0_24px_80px_rgba(0,0,0,0.65)] ring-1 ring-white/10 select-none">
            <!-- Hidden SRT / VTT File Input -->
            <input #subtitleFileInput
                   type="file"
                   accept=".srt,.vtt,text/vtt,application/x-subrip"
                   class="hidden"
                   (change)="onSubtitleFileSelected($event)" />

            @if(!loadingVideo()) {
               @if(video()) {
                  @if(video()?.videoUrl) {
                    <!-- Native Uploaded HTML5 Video -->
                    <div class="relative w-full h-full bg-black">
                        <video #videoElement
                               [src]="currentSafeLocalUrl()"
                               controls
                               autoplay
                               [muted]="isMuted()"
                               playsinline
                               (play)="onVideoElementPlay(videoElement)"
                               (pause)="onVideoElementPause()"
                               (ended)="onVideoElementPause()"
                               (loadedmetadata)="onVideoElementMetadata(videoElement)"
                               (timeupdate)="onVideoElementTimeUpdate(videoElement)"
                               (error)="videoError.set('Video playback error')"
                               class="w-full h-full object-contain pointer-events-auto"></video>

                        <!-- Real-time Subtitle Display Overlay for Local Video -->
                        @if (captionsEnabled() && activeSubtitleText()) {
                          <div class="absolute bottom-24 sm:bottom-32 inset-x-4 flex justify-center pointer-events-none z-35 transition-all duration-150">
                            <div class="max-w-[82%] text-center">
                              <span class="inline-block bg-black/80 text-white font-medium text-sm sm:text-base md:text-lg px-3.5 py-1.5 rounded-lg shadow-lg leading-snug tracking-[0.01em] select-none backdrop-blur-sm">
                                {{ activeSubtitleText() }}
                              </span>
                            </div>
                          </div>
                        }

                        @if (isPaused() && !videoError()) {
                            <div class="absolute inset-0 flex flex-col items-center justify-center bg-black/45 backdrop-blur-[3px] pointer-events-auto cursor-pointer transition-opacity duration-200 z-20"
                                 role="button"
                                 tabindex="0"
                                 aria-label="Resume video playback"
                                 (click)="togglePlay(videoElement)"
                                 (keydown.space)="togglePlay(videoElement); $event.preventDefault()"
                                 (keydown.enter)="togglePlay(videoElement)">
                                <div class="w-16 h-16 sm:w-20 sm:h-20 flex items-center justify-center brand-gradient-bg rounded-full text-white shadow-[0_12px_40px_rgba(37,99,235,0.45)] ring-1 ring-blue-300/35 transition-transform hover:scale-105 active:scale-95">
                                  <svg viewBox="0 0 24 24" class="w-8 h-8 sm:w-9 sm:h-9 translate-x-[2px] fill-current" aria-hidden="true">
                                    <path d="M7 5.2v13.6L19 12L7 5.2z" />
                                  </svg>
                                </div>
                                <span class="text-sm sm:text-base font-semibold text-white mt-4 max-w-md px-6 text-center line-clamp-1">{{ video()?.title }}</span>
                                <span class="text-xs text-white/70 mt-1 tabular-nums">{{ formatTime(currentTime()) }} / {{ formatTime(totalDuration() || video()?.duration || 0) }}</span>
                            </div>
                        }

                        @if (isMuted() && !isPaused()) {
                           <button type="button" (click)="unmute($event)"
                                   class="absolute top-4 right-4 bg-black/70 hover:bg-black/90 text-white px-3 py-1.5 rounded-lg flex items-center gap-1.5 border border-white/15 backdrop-blur-sm transition-all z-20 cursor-pointer">
                              <mat-icon class="!w-[18px] !h-[18px] !text-[18px]">volume_off</mat-icon>
                              <span class="text-xs font-semibold">Unmute</span>
                           </button>
                        }
                    </div>
                  } @else if (currentStreamUrl()) {
                    <!-- Embedded Player Frame -->
                    <div class="relative w-full h-full overflow-hidden bg-black">

                      <!-- Dual-geometry crop: hides YouTube chrome & More videos cleanly while preserving centered native CC captions -->
                      <div class="absolute inset-x-0 top-0 overflow-hidden bg-[#0b0d10] transition-all duration-200"
                           [style.bottom.px]="subtitleMode() === 'native-yt' ? 56 : 0">
                        <iframe #streamIframe
                                (load)="onIframeLoad()"
                                [title]="video()?.title || 'Video Player'"
                                [src]="currentStreamUrl()"
                                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share; fullscreen"
                                allowfullscreen
                                class="absolute inset-x-0 border-none block pointer-events-none transition-all duration-200"
                                [style.top.px]="subtitleMode() === 'native-yt' ? -66 : -68"
                                [style.height]="subtitleMode() === 'native-yt' ? 'calc(100% + 66px)' : 'calc(100% + 168px)'"
                                style="width: 100%; background: #0b0d10;"></iframe>
                      </div>

                      <!-- Feathered bottom-right watermark cover in native-yt mode (never touches centered captions) -->
                      @if (subtitleMode() === 'native-yt') {
                        <div class="absolute right-0 bottom-[56px] w-[140px] h-[46px] bg-[radial-gradient(ellipse_at_bottom_right,#0b0d10_52%,rgba(11,13,16,0.88)_72%,transparent_100%)] pointer-events-none z-15"></div>
                      }

                      <!-- Smooth dark cinema floor fade when controls are off (never blocks captions) -->
                      @if (subtitleMode() !== 'native-yt') {
                        <div class="absolute bottom-0 inset-x-0 h-16 bg-gradient-to-t from-[#0b0d10] via-[#0b0d10]/95 to-transparent pointer-events-none z-15"></div>
                      } @else {
                        <div class="absolute bottom-0 inset-x-0 h-14 bg-gradient-to-t from-[#0b0d10] via-[#0b0d10] to-[#0b0d10]/90 pointer-events-none z-15"></div>
                      }

                      <!-- Transparent Click-Catcher -->
                      <div class="absolute inset-0 z-10 cursor-pointer pointer-events-auto"
                           role="button"
                           tabindex="0"
                           aria-label="Toggle playback controls"
                           (click)="onVideoSurfaceClick()"
                           (keydown.space)="onVideoSurfaceClick(); $event.preventDefault()"
                           (keydown.enter)="onVideoSurfaceClick()"></div>

                      <!-- Opaque Initial Load Shield (blocks YT title, play button & More videos before playback begins) -->
                      @if (playerState() === -1 && !isPaused() && !isBuffering()) {
                        <div class="animate-soft-in absolute inset-0 z-25 bg-[#0b0d10] flex flex-col items-center justify-center overflow-hidden cursor-pointer"
                             role="button"
                             tabindex="0"
                             aria-label="Start video playback"
                             (click)="startInitialPlayback()"
                             (keydown.space)="startInitialPlayback(); $event.preventDefault()"
                             (keydown.enter)="startInitialPlayback()">
                          @if (pauseBackdropUrl()) {
                            <img [src]="pauseBackdropUrl()"
                                 (error)="onPauseBackdropError()"
                                 alt=""
                                 referrerPolicy="no-referrer"
                                 class="absolute inset-0 w-full h-full object-cover scale-[1.03] opacity-55 pointer-events-none" />
                          }
                          <div class="absolute inset-0 bg-gradient-to-t from-[#0b0d10]/95 via-[#0b0d10]/55 to-[#0b0d10]/75 pointer-events-none"></div>
                          <div class="relative z-10 flex flex-col items-center gap-4">
                            <div class="w-12 h-12 rounded-full border-[3px] border-white/15 border-t-blue-400 animate-spin shadow-lg"></div>
                            <span class="text-xs font-medium tracking-wide text-slate-300">Starting stream...</span>
                          </div>
                        </div>
                      } @else if (isBuffering()) {
                        <!-- Buffering Spinner -->
                        <div class="animate-soft-in absolute inset-0 flex items-center justify-center pointer-events-none z-20">
                          <div class="w-12 h-12 rounded-full border-[3px] border-white/15 border-t-blue-400 animate-spin shadow-lg"></div>
                        </div>
                      } @else if (isPaused() || playerState() === 0) {
                        <!-- 100% Opaque Cinematic Pause / End Screen -->
                        <div class="animate-soft-in absolute inset-0 flex flex-col items-center justify-center pointer-events-auto cursor-pointer z-25 overflow-hidden bg-[#0b0d10]"
                             role="button"
                             tabindex="0"
                             [attr.aria-label]="playerState() === 0 ? 'Replay video' : 'Resume video playback'"
                             (click)="onVideoSurfaceClick()"
                             (keydown.space)="onVideoSurfaceClick(); $event.preventDefault()"
                             (keydown.enter)="onVideoSurfaceClick()">
                          <!-- High-Res Video Thumbnail Backdrop -->
                          @if (pauseBackdropUrl()) {
                            <img [src]="pauseBackdropUrl()"
                                 (error)="onPauseBackdropError()"
                                 alt=""
                                 referrerPolicy="no-referrer"
                                 class="absolute inset-0 w-full h-full object-cover scale-[1.03] opacity-65 transition-opacity duration-300 pointer-events-none" />
                          }
                          <!-- Balanced Dark Cinema Scrim -->
                          <div class="absolute inset-0 bg-gradient-to-t from-[#0b0d10]/95 via-[#0b0d10]/55 to-[#0b0d10]/75 pointer-events-none"></div>
                          <div class="absolute inset-0 bg-[radial-gradient(circle_at_center,transparent_10%,rgba(11,13,16,0.72)_100%)] pointer-events-none"></div>

                          <!-- Centered Play / Replay Control & Metadata -->
                          <div class="relative z-10 flex flex-col items-center text-center max-w-xl px-6">
                            <button type="button"
                                    (click)="onVideoSurfaceClick(); $event.stopPropagation()"
                                    [attr.aria-label]="playerState() === 0 ? 'Replay video' : 'Play video'"
                                    class="w-16 h-16 sm:w-20 sm:h-20 rounded-full brand-gradient-bg text-white flex items-center justify-center transition-all duration-200 hover:scale-105 active:scale-95 shadow-[0_14px_44px_rgba(37,99,235,0.45)] ring-1 ring-blue-300/35 cursor-pointer">
                              @if (playerState() === 0) {
                                <mat-icon class="!w-9 !h-9 !text-[36px]">replay</mat-icon>
                              } @else {
                                <svg viewBox="0 0 24 24" class="w-7 h-7 sm:w-9 sm:h-9 translate-x-[2px] fill-current" aria-hidden="true">
                                  <path d="M7 5.2v13.6L19 12L7 5.2z" />
                                </svg>
                              }
                            </button>

                            <h2 class="font-[var(--font-display)] text-base sm:text-xl font-bold text-white leading-snug tracking-tight line-clamp-2 mt-5 drop-shadow-md"
                                style="text-wrap: balance;">
                              {{ video()?.title }}
                            </h2>

                            <div class="flex flex-wrap items-center justify-center gap-2 text-xs sm:text-[13px] text-white/75 mt-2">
                              <span class="font-medium text-white/90">{{ video()?.uploaderName || 'Creator' }}</span>
                              <span class="opacity-50">&middot;</span>
                              <span class="font-mono tabular-nums text-white/85">
                                {{ formatTime(currentTime()) }} / {{ formatTime(totalDuration() || video()?.duration || 0) }}
                              </span>
                            </div>

                            <span class="text-[11px] uppercase tracking-[0.14em] text-blue-200/75 font-medium mt-4">
                              {{ playerState() === 0 ? 'Video ended · Click to replay' : 'Paused · Click or press Space to resume' }}
                            </span>
                          </div>
                        </div>
                      }

                      <!-- Active Subtitle / Vosk Model Loading Indicator -->
                      @if (voskService.isLoadingModel() || (subtitleService.isLoadingModel() && showCaptionMenu())) {
                        <div class="absolute top-4 left-1/2 -translate-x-1/2 bg-[#121215]/90 backdrop-blur-md px-4 py-2 rounded-full border border-white/15 flex items-center gap-2.5 z-40 text-xs text-white shadow-xl pointer-events-none">
                          <mat-icon class="!w-4 !h-4 !text-[16px] text-accent-red animate-spin">sync</mat-icon>
                          <span class="font-medium">{{ voskService.progressMessage() || subtitleService.progressMessage() }}</span>
                        </div>
                      }

                      <!-- Live Tab-Audio Active Indicator -->
                      @if (voskService.isTabCapturing() && !voskService.isLoadingModel()) {
                        <button type="button"
                                (click)="stopLiveTabCaptions(); $event.stopPropagation()"
                                class="absolute top-4 left-4 bg-[#121215]/90 hover:bg-[#1c1c21] backdrop-blur-md px-3 py-1.5 rounded-full border border-accent-red/50 flex items-center gap-2 z-40 text-[11px] font-semibold text-white shadow-lg cursor-pointer transition">
                          <span class="w-2 h-2 rounded-full bg-accent-red animate-pulse"></span>
                          <span>Live Captions</span>
                          <mat-icon class="!w-3.5 !h-3.5 !text-[14px] text-white/70">stop</mat-icon>
                        </button>
                      }

                      <!-- Synced / Live / Uploaded Subtitle Display Overlay -->
                      @if (subtitleMode() !== 'off' && subtitleMode() !== 'native-yt' && activeSubtitleText()) {
                        <div class="absolute bottom-24 sm:bottom-32 inset-x-4 flex justify-center pointer-events-none z-35 transition-all duration-150">
                          <div class="max-w-[84%] text-center">
                            <span class="inline-block bg-black/82 text-white font-medium text-xs sm:text-sm md:text-base px-3.5 py-1.5 rounded-lg shadow-lg leading-snug tracking-[0.01em] select-none backdrop-blur-sm">
                              {{ activeSubtitleText() }}
                            </span>
                          </div>
                        </div>
                      }

                      <!-- Backdrop overlay to dismiss open menus -->
                      @if (showQualityMenu() || showCaptionMenu() || showSpeedMenu()) {
                        <button type="button"
                                class="absolute inset-0 z-45 bg-transparent border-0 cursor-default"
                                aria-label="Close menus"
                                (click)="closeAllMenus()"></button>
                      }

                      <!-- Quality Selection Popup Menu -->
                      @if (showQualityMenu()) {
                        <div class="animate-popover-in absolute bottom-16 right-16 bg-[#121215]/96 backdrop-blur-md border border-white/12 rounded-xl py-1.5 px-1 shadow-2xl z-50 text-xs min-w-[152px] flex flex-col gap-0.5">
                          <div class="px-3 py-1.5 font-semibold text-text-muted text-[10px] uppercase tracking-wider border-b border-white/8 mb-1">
                            Quality
                          </div>
                          @for (opt of qualityOptions; track opt.value) {
                            <button type="button"
                                    (click)="setQuality(opt.value)"
                                    class="w-full text-left px-3 py-1.5 rounded-lg hover:bg-white/10 flex items-center justify-between cursor-pointer transition"
                                    [class.text-accent-red]="selectedQuality() === opt.value"
                                    [class.font-semibold]="selectedQuality() === opt.value">
                              <span>{{ opt.label }}</span>
                              @if (selectedQuality() === opt.value) {
                                <mat-icon class="!w-4 !h-4 !text-[15px]">check</mat-icon>
                              }
                            </button>
                          }
                        </div>
                      }

                      <!-- Multi-Tier Real Subtitles / CC Menu -->
                      @if (showCaptionMenu()) {
                        <div class="animate-popover-in absolute bottom-16 right-4 sm:right-28 bg-[#121215]/97 backdrop-blur-xl border border-white/12 rounded-2xl p-2 shadow-2xl z-50 text-xs w-[276px] max-h-[340px] overflow-y-auto flex flex-col gap-1">
                          <div class="px-2.5 py-1.5 font-semibold text-text-muted text-[10px] uppercase tracking-wider border-b border-white/8 flex items-center justify-between">
                            <span>Subtitles &amp; Captions</span>
                            <span class="text-[10px] normal-case tracking-normal text-white/60 font-normal">
                              {{ subtitleStatusBadge() }}
                            </span>
                          </div>

                          <!-- Turn Off -->
                          <button type="button"
                                  (click)="setSubtitleMode('off')"
                                  class="w-full text-left px-2.5 py-2 rounded-lg hover:bg-white/10 flex items-center justify-between cursor-pointer transition"
                                  [class.bg-white/8]="subtitleMode() === 'off'"
                                  [class.text-white]="subtitleMode() === 'off'">
                            <span class="font-medium">Off</span>
                            @if (subtitleMode() === 'off') {
                              <mat-icon class="!w-4 !h-4 !text-[15px] text-accent-red">check</mat-icon>
                            }
                          </button>

                          <!-- Option 1: YouTube Native CC -->
                          <button type="button"
                                  (click)="setSubtitleMode('native-yt')"
                                  class="w-full text-left px-2.5 py-2 rounded-lg hover:bg-white/10 flex items-center justify-between cursor-pointer transition gap-2"
                                  [class.bg-white/8]="subtitleMode() === 'native-yt'">
                            <div class="flex flex-col min-w-0">
                              <span class="font-semibold text-white">YouTube Native CC</span>
                              <span class="text-[10px] text-text-muted">Official player captions</span>
                            </div>
                            @if (subtitleMode() === 'native-yt') {
                              <mat-icon class="!w-4 !h-4 !text-[15px] text-accent-red">check</mat-icon>
                            }
                          </button>

                          <!-- Option 2: Synced Transcript Overlay -->
                          <button type="button"
                                  (click)="setSubtitleMode('transcript')"
                                  class="w-full text-left px-2.5 py-2 rounded-lg hover:bg-white/10 flex items-center justify-between cursor-pointer transition gap-2"
                                  [class.bg-white/8]="subtitleMode() === 'transcript'">
                            <div class="flex flex-col min-w-0">
                              <span class="font-semibold text-white">Synced Transcript</span>
                              <span class="text-[10px] text-text-muted">
                                @if (subtitleService.captionStatus() === 'loading') {
                                  Checking transcript...
                                } @else if (subtitleService.subtitles().length > 0 && subtitleService.captionSource() !== 'uploaded') {
                                  {{ subtitleService.subtitles().length }} real cues ready
                                } @else {
                                  Fetch transcript if available
                                }
                              </span>
                            </div>
                            @if (subtitleMode() === 'transcript') {
                              <mat-icon class="!w-4 !h-4 !text-[15px] text-accent-red">check</mat-icon>
                            }
                          </button>

                          <!-- Available Real Languages (when discovered from YouTube) -->
                          @if (captionLanguages().length > 0) {
                            <div class="mt-1 pt-1.5 border-t border-white/8 flex flex-col gap-0.5">
                              <span class="px-2.5 py-0.5 text-[10px] uppercase tracking-wider text-text-muted font-semibold">Languages</span>
                              <div class="max-h-28 overflow-y-auto flex flex-col gap-0.5">
                                @for (lang of captionLanguages(); track lang.value) {
                                  <button type="button"
                                          (click)="selectCaptionLanguage(lang.value)"
                                          class="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-white/10 flex items-center justify-between cursor-pointer transition"
                                          [class.text-accent-red]="selectedCaption() === lang.value"
                                          [class.font-semibold]="selectedCaption() === lang.value">
                                    <span class="truncate">{{ lang.label }}</span>
                                    @if (selectedCaption() === lang.value) {
                                      <mat-icon class="!w-3.5 !h-3.5 !text-[14px]">check</mat-icon>
                                    }
                                  </button>
                                }
                              </div>
                            </div>
                          }

                          <div class="my-1 border-t border-white/8"></div>

                          <!-- Option 3: Live Tab-Audio Transcription (Vosk) -->
                          <button type="button"
                                  (click)="voskService.isTabCapturing() ? stopLiveTabCaptions() : startLiveTabCaptions()"
                                  class="w-full text-left px-2.5 py-2 rounded-lg hover:bg-white/10 flex items-center justify-between cursor-pointer transition gap-2"
                                  [class.bg-accent-red/15]="voskService.isTabCapturing()">
                            <div class="flex items-center gap-2 min-w-0">
                              <mat-icon class="!w-4 !h-4 !text-[16px]"
                                        [class.text-accent-red]="voskService.isTabCapturing()"
                                        [class.animate-spin]="voskService.isLoadingModel()">
                                {{ voskService.isLoadingModel() ? 'sync' : (voskService.isTabCapturing() ? 'stop_circle' : 'graphic_eq') }}
                              </mat-icon>
                              <div class="flex flex-col min-w-0">
                                <span class="font-semibold text-white">
                                  {{ voskService.isTabCapturing() ? 'Stop Live Captions' : 'Live Tab-Audio Captions' }}
                                </span>
                                <span class="text-[10px] text-text-muted">Share this tab with audio</span>
                              </div>
                            </div>
                          </button>

                          <!-- Option 4: Upload SRT / VTT -->
                          <button type="button"
                                  (click)="triggerSubtitleUpload()"
                                  class="w-full text-left px-2.5 py-2 rounded-lg hover:bg-white/10 flex items-center justify-between cursor-pointer transition gap-2"
                                  [class.bg-white/8]="subtitleMode() === 'uploaded'">
                            <div class="flex items-center gap-2 min-w-0">
                              <mat-icon class="!w-4 !h-4 !text-[16px] text-white/80">upload_file</mat-icon>
                              <div class="flex flex-col min-w-0">
                                <span class="font-semibold text-white">Upload .SRT / .VTT</span>
                                <span class="text-[10px] text-text-muted">Sync your own subtitle file</span>
                              </div>
                            </div>
                            @if (subtitleMode() === 'uploaded') {
                              <mat-icon class="!w-4 !h-4 !text-[15px] text-accent-red">check</mat-icon>
                            }
                          </button>

                          @if (voskService.captureError()) {
                            <div class="mt-1 px-2.5 py-2 rounded-lg bg-red-950/60 border border-red-500/30 text-[11px] text-red-200 leading-snug">
                              {{ voskService.captureError() }}
                            </div>
                          }

                          @if (subtitleService.captionStatus() === 'empty' && subtitleMode() === 'transcript') {
                            <div class="mt-1 px-2.5 py-2 rounded-lg bg-white/5 border border-white/10 text-[11px] text-text-muted leading-snug">
                              No transcript could be fetched for this video. Switch to <strong class="text-white">YouTube Native CC</strong>, start <strong class="text-white">Live Tab-Audio</strong>, or upload an .srt/.vtt file.
                            </div>
                          }
                        </div>
                      }

                      <!-- Playback Speed Popup Menu -->
                      @if (showSpeedMenu()) {
                        <div class="animate-popover-in absolute bottom-16 right-8 bg-[#121215]/96 backdrop-blur-md border border-white/12 rounded-xl py-1.5 px-1 shadow-2xl z-50 text-xs min-w-[128px] flex flex-col gap-0.5">
                          <div class="px-3 py-1.5 font-semibold text-text-muted text-[10px] uppercase tracking-wider border-b border-white/8 mb-1">
                            Speed
                          </div>
                          @for (spd of speedOptions; track spd) {
                            <button type="button"
                                    (click)="setSpeed(spd)"
                                    class="w-full text-left px-3 py-1.5 rounded-lg hover:bg-white/10 flex items-center justify-between cursor-pointer transition tabular-nums"
                                    [class.text-accent-red]="playbackSpeed() === spd"
                                    [class.font-semibold]="playbackSpeed() === spd">
                              <span>{{ spd }}x</span>
                              @if (playbackSpeed() === spd) {
                                <mat-icon class="!w-4 !h-4 !text-[15px]">check</mat-icon>
                              }
                            </button>
                          }
                        </div>
                      }

                      <!-- Custom Control Bar (ALWAYS auto-hides when idle, even with captions enabled) -->
                      <div (mousemove)="keepControlsAlive()"
                           class="absolute bottom-0 left-0 right-0 px-3 sm:px-4 pt-6 pb-2.5 sm:pb-3 bg-gradient-to-t from-black/95 via-black/75 to-transparent flex flex-col gap-2 transition-opacity duration-200 z-40"
                           [ngClass]="(showControls() || isPaused() || isBuffering() || showCaptionMenu() || showQualityMenu() || showSpeedMenu()) ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'">

                        <!-- Interactive Progress / Scrub Bar -->
                        <div class="w-full h-1 hover:h-2 bg-white/25 rounded-full cursor-pointer relative group/scrub transition-all"
                             role="slider"
                             tabindex="0"
                             aria-label="Seek video progress"
                             [attr.aria-valuenow]="currentTime()"
                             [attr.aria-valuemin]="0"
                             [attr.aria-valuemax]="totalDuration() || 100"
                             (click)="seekTo($event)"
                             (keydown)="handleScrubKeyDown($event)"
                             title="Seek">
                          <div class="h-full brand-gradient-bg rounded-full relative" [style.width.%]="progressPercentage()">
                            <div class="absolute right-0 top-1/2 -translate-y-1/2 w-3.5 h-3.5 bg-white rounded-full shadow-[0_0_12px_rgba(59,130,246,0.9)] opacity-0 group-hover/scrub:opacity-100 transition"></div>
                          </div>
                        </div>

                        <!-- Controls Row -->
                        <div class="flex items-center justify-between gap-2 sm:gap-4 text-white">
                          <div class="flex items-center gap-1.5 sm:gap-2.5 min-w-0">
                            <button type="button"
                                    (click)="toggleCleanPlay(); $event.stopPropagation()"
                                    class="w-9 h-9 flex items-center justify-center hover:bg-white/15 rounded-full transition cursor-pointer"
                                    title="Play/Pause (Space)">
                              <mat-icon class="!w-6 !h-6 !text-[24px]">{{ isPaused() ? 'play_arrow' : 'pause' }}</mat-icon>
                            </button>

                            <div class="flex items-center gap-1 group/vol" (mouseenter)="showVolumeSlider.set(true)" (mouseleave)="showVolumeSlider.set(false)">
                              <button type="button"
                                      (click)="toggleCleanMute(); $event.stopPropagation()"
                                      class="w-8 h-8 flex items-center justify-center hover:bg-white/15 rounded-full transition cursor-pointer"
                                      title="Mute/Unmute (M)">
                                <mat-icon class="!w-5 !h-5 !text-[20px]">{{ isMuted() || volumeLevel() === 0 ? 'volume_off' : (volumeLevel() < 50 ? 'volume_down' : 'volume_up') }}</mat-icon>
                              </button>

                              <div class="w-0 overflow-hidden group-hover/vol:w-20 transition-all duration-200 flex items-center">
                                <input type="range"
                                       min="0"
                                       max="100"
                                       aria-label="Volume"
                                       [value]="isMuted() ? 0 : volumeLevel()"
                                       (input)="onVolumeChange($event); $event.stopPropagation()"
                                       class="w-16 h-1 bg-white/30 rounded-lg appearance-none cursor-pointer accent-accent-red">
                              </div>
                            </div>

                            <span class="text-xs text-white/90 font-mono tabular-nums tracking-tight whitespace-nowrap">
                              {{ formatTime(currentTime()) }} <span class="text-white/45">/</span> {{ formatTime(totalDuration() || video()?.duration || 0) }}
                            </span>
                          </div>

                          <div class="flex items-center gap-1 sm:gap-1.5 shrink-0">
                            <!-- Subtitles / CC Control -->
                            <div class="relative flex items-center bg-white/10 hover:bg-white/18 rounded-lg transition overflow-hidden border border-white/10">
                              <button type="button"
                                      (click)="toggleCaptionsDirectly($event)"
                                      [class.text-accent-red]="captionsEnabled()"
                                      class="px-2 py-1.5 transition cursor-pointer flex items-center gap-1 text-xs font-semibold"
                                      title="Toggle Subtitles (C)">
                                <mat-icon class="!w-[18px] !h-[18px] !text-[18px]">closed_caption</mat-icon>
                              </button>
                              <button type="button"
                                      (click)="toggleCaptionMenu($event)"
                                      [class.bg-white/15]="showCaptionMenu()"
                                      class="px-2 py-1.5 transition cursor-pointer flex items-center gap-0.5 text-[11px] font-bold uppercase tracking-wider border-l border-white/12 whitespace-nowrap"
                                      title="Subtitle source & options">
                                <span>{{ ccButtonLabel() }}</span>
                                <mat-icon class="!w-3.5 !h-3.5 !text-[14px]">arrow_drop_down</mat-icon>
                              </button>
                            </div>

                            <!-- Quality Selector -->
                            <button type="button"
                                    (click)="toggleQualityMenu($event)"
                                    [class.bg-white/15]="showQualityMenu()"
                                    class="px-2 py-1.5 hover:bg-white/15 rounded-lg transition cursor-pointer hidden sm:flex items-center gap-1 text-xs font-semibold"
                                    title="Quality">
                              <mat-icon class="!w-[18px] !h-[18px] !text-[17px]">tune</mat-icon>
                              <span class="text-[11px] tabular-nums">{{ getQualityLabel(selectedQuality()) }}</span>
                            </button>

                            <!-- Speed Selector -->
                            <button type="button"
                                    (click)="toggleSpeedMenu($event)"
                                    [class.bg-white/15]="showSpeedMenu()"
                                    class="px-2 py-1.5 hover:bg-white/15 rounded-lg transition cursor-pointer text-xs font-semibold tabular-nums"
                                    title="Playback Speed">
                              {{ playbackSpeed() }}x
                            </button>

                            <!-- Fullscreen -->
                            <button type="button"
                                    (click)="toggleContainerFullscreen(); $event.stopPropagation()"
                                    class="w-8 h-8 flex items-center justify-center hover:bg-white/15 rounded-full transition cursor-pointer"
                                    title="Fullscreen (F)">
                              <mat-icon class="!w-5 !h-5 !text-[20px]">{{ isFullscreen() ? 'fullscreen_exit' : 'fullscreen' }}</mat-icon>
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  } @else {
                    <div class="w-full h-full flex flex-col items-center justify-center bg-bg-secondary text-text-muted gap-4">
                        <mat-icon class="!w-14 !h-14 !text-[56px] opacity-25">error_outline</mat-icon>
                        <p class="text-sm font-medium">Video could not be loaded</p>
                        <button type="button" (click)="loadVideo(videoId()!)" class="bg-bg-tertiary border border-border-color px-4 py-2 rounded-full text-xs font-semibold text-white hover:bg-zinc-700 transition cursor-pointer">Retry</button>
                    </div>
                  }
               } @else {
                  <div class="w-full h-full flex flex-col items-center justify-center bg-bg-secondary text-text-muted gap-4">
                     <mat-icon class="!w-14 !h-14 !text-[56px] opacity-25">videocam_off</mat-icon>
                     <p class="text-sm font-medium">Video not found</p>
                     <button type="button" (click)="location.back()" class="bg-bg-tertiary border border-border-color px-4 py-2 rounded-full text-xs font-semibold text-white hover:bg-zinc-700 transition cursor-pointer">Go Back</button>
                  </div>
               }
            } @else {
               <div class="w-full h-full flex flex-col items-center justify-center bg-[#0b0d10] text-text-muted gap-4">
                 <div class="w-11 h-11 rounded-full border-[3px] border-white/10 border-t-accent-red animate-spin"></div>
                 <p class="text-xs font-medium tracking-wide text-text-muted">Loading player...</p>
               </div>
            }
        </div>

        <!-- Clean Player Mode & Caption Quick Bar -->
        <div class="flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5 bg-bg-secondary border border-border-color rounded-xl mt-3 text-xs">
           <div class="flex items-center gap-2 flex-wrap">
             <span class="text-text-muted font-medium">Playback:</span>
             <div class="flex items-center gap-1 bg-bg-primary p-1 rounded-lg border border-border-color">
               <button type="button"
                       (click)="switchEngine('studio')"
                       [class.bg-bg-tertiary]="playerEngine() === 'studio'"
                       [class.text-white]="playerEngine() === 'studio'"
                       [class.text-text-muted]="playerEngine() !== 'studio'"
                       class="px-2.5 py-1 rounded-md font-medium transition cursor-pointer flex items-center gap-1.5 whitespace-nowrap">
                  <mat-icon class="!w-3.5 !h-3.5 !text-[14px] text-accent-red">smart_display</mat-icon>
                  Clean Player
               </button>

               <button type="button"
                       (click)="setSubtitleMode('native-yt')"
                       [class.bg-bg-tertiary]="subtitleMode() === 'native-yt'"
                       [class.text-white]="subtitleMode() === 'native-yt'"
                       [class.text-text-muted]="subtitleMode() !== 'native-yt'"
                       class="px-2.5 py-1 rounded-md font-medium transition cursor-pointer flex items-center gap-1.5 whitespace-nowrap">
                  <mat-icon class="!w-3.5 !h-3.5 !text-[14px] text-white/80">closed_caption</mat-icon>
                  Native CC
               </button>

               @if (video()?.videoUrl) {
                 <button type="button"
                         (click)="switchEngine('native')"
                         [class.bg-bg-tertiary]="playerEngine() === 'native'"
                         [class.text-white]="playerEngine() === 'native'"
                         [class.text-text-muted]="playerEngine() !== 'native'"
                         class="px-2.5 py-1 rounded-md font-medium transition cursor-pointer flex items-center gap-1.5 whitespace-nowrap">
                    <mat-icon class="!w-3.5 !h-3.5 !text-[14px] text-emerald-400">play_circle</mat-icon>
                    Direct Video
                 </button>
               }
             </div>
           </div>

           <div class="flex items-center gap-3 text-[11px] text-text-muted flex-wrap">
             @if (resumedFromSeconds() > 0 && !resumeToastDismissed()) {
               <div class="flex items-center gap-2 bg-accent-red/15 border border-accent-red/35 text-white px-2.5 py-1 rounded-full">
                 <mat-icon class="!w-3.5 !h-3.5 !text-[14px] text-accent-red">history</mat-icon>
                 <span class="font-medium tabular-nums">Resumed from {{ formatTime(resumedFromSeconds()) }}</span>
                 <button type="button"
                         (click)="startFromBeginning()"
                         class="font-bold text-accent-red hover:text-white cursor-pointer underline underline-offset-2 ml-0.5">
                   Start over
                 </button>
                 <button type="button"
                         (click)="resumeToastDismissed.set(true)"
                         aria-label="Dismiss resume notice"
                         class="text-white/60 hover:text-white cursor-pointer flex items-center">
                   <mat-icon class="!w-3.5 !h-3.5 !text-[14px]">close</mat-icon>
                 </button>
               </div>
             }
             <span class="flex items-center gap-1.5">
               <mat-icon class="!w-3.5 !h-3.5 !text-[14px] text-emerald-400">subtitles</mat-icon>
               <span>{{ subtitleStatusBadge() }}</span>
             </span>
             <button type="button"
                     (click)="triggerSubtitleUpload()"
                     class="text-white/80 hover:text-white font-medium underline underline-offset-2 cursor-pointer whitespace-nowrap">
               Import .SRT/.VTT
             </button>
           </div>
        </div>

        @if(video()) {
            <!-- Meta Information -->
            <div class="p-4 lg:p-0 lg:pt-4 flex flex-col gap-3">
                <h1 class="text-xl lg:text-2xl font-bold line-clamp-2 leading-tight tracking-tight">{{video()!.title}}</h1>
                
                <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4 py-2">
                  
                  <!-- Uploader & Subscribe -->
                  <div class="flex items-center gap-4">
                     <a [routerLink]="['/channel', video()!.uploaderId]" class="flex items-center gap-3 cursor-pointer group">
                        <div class="relative h-10 w-10 shrink-0 rounded-full overflow-hidden border border-white/10 shadow-sm bg-bg-tertiary flex items-center justify-center">
                           @if (video()!.uploaderPhoto) {
                             <img alt="Uploader" [src]="video()!.uploaderPhoto"
                                  referrerPolicy="no-referrer"
                                  class="w-full h-full object-cover">
                           } @else {
                             <span class="text-sm font-bold text-white/85 uppercase">{{ (video()!.uploaderName || 'C').slice(0, 1) }}</span>
                           }
                        </div>
                        <div class="flex flex-col min-w-0">
                           <span class="font-bold text-[15px] group-hover:text-accent-red transition-colors truncate">{{video()!.uploaderName || 'Creator'}}</span>
                           <span class="text-xs text-text-muted">{{formatCompact(video()!.subscriberCount || 0)}} subscribers</span>
                        </div>
                     </a>
                     
                     <button (click)="toggleSubscribe()" 
                             [ngClass]="isSubscribed() ? 'bg-zinc-800 text-white hover:bg-zinc-700' : 'bg-white text-black hover:bg-zinc-200'" 
                             class="ml-4 font-semibold px-5 py-2 rounded-full transition-all active:scale-95 shadow-lg shadow-black/20 cursor-pointer">
                        {{ isSubscribed() ? 'Subscribed' : 'Subscribe' }}
                     </button>
                  </div>

                  <!-- Actions -->
                  <div class="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1 sm:pb-0 shrink-0">
                     <div class="flex bg-bg-secondary rounded-full overflow-hidden shrink-0 border border-border-color items-center">
                        <button (click)="likeVideo()" 
                                class="flex items-center gap-2 px-4 py-2 hover:bg-bg-tertiary transition border-r border-border-color cursor-pointer"
                                [class.text-accent-red]="isLiked()">
                           <mat-icon class="!text-xl">{{ isLiked() ? 'thumb_up' : 'thumb_up_off_alt' }}</mat-icon>
                           <span class="font-medium text-sm">{{formatCompact(video()!.likes)}}</span>
                        </button>
                        <button (click)="dislikeVideo()" class="flex items-center px-4 py-2 hover:bg-bg-tertiary transition cursor-pointer"
                                [class.text-accent-red]="isDisliked()">
                           <mat-icon class="!text-xl">{{ isDisliked() ? 'thumb_down' : 'thumb_down_off_alt' }}</mat-icon>
                        </button>
                     </div>
                     <button (click)="share()" class="flex items-center gap-2 px-4 py-2 bg-bg-secondary border border-border-color rounded-full hover:bg-bg-tertiary transition shrink-0 cursor-pointer">
                        <mat-icon class="!text-xl">share</mat-icon>
                        <span class="font-medium text-sm">Share</span>
                     </button>
                     <button (click)="openSaveModal()" class="flex items-center gap-2 px-4 py-2 bg-bg-secondary border border-border-color rounded-full hover:bg-bg-tertiary transition shrink-0 cursor-pointer"
                             [class.text-accent-red]="isWatchLaterSaved()">
                        <mat-icon class="!text-xl">{{ isWatchLaterSaved() ? 'bookmark_added' : 'playlist_add' }}</mat-icon>
                        <span class="font-medium text-sm hidden lg:block">{{ isWatchLaterSaved() ? 'Saved' : 'Save' }}</span>
                     </button>
                  </div>
                </div>

                <!-- Toast Notification for Share / Copy -->
                @if (toastMessage()) {
                  <div class="bg-zinc-800 border border-zinc-700 text-white text-xs px-4 py-2 rounded-xl flex items-center gap-2 w-fit animate-in fade-in slide-in-from-top-2 duration-150">
                    <mat-icon class="!text-base text-emerald-400">check_circle</mat-icon>
                    <span>{{ toastMessage() }}</span>
                  </div>
                }

                <!-- Save to Playlist / Watch Later Modal -->
                @if (showSaveModal()) {
                  <div class="fixed inset-0 bg-black/60 backdrop-blur-xs flex items-center justify-center z-50 p-4" 
                       (click)="showSaveModal.set(false)"
                       (keydown.escape)="showSaveModal.set(false)"
                       tabindex="0"
                       role="dialog"
                       aria-modal="true">
                     <div class="bg-bg-secondary border border-border-color rounded-2xl w-full max-w-sm p-5 shadow-2xl flex flex-col gap-4 animate-in fade-in zoom-in-95 duration-150"
                          (click)="$event.stopPropagation()"
                          (keydown)="$event.stopPropagation()"
                          tabindex="0">
                        <div class="flex items-center justify-between pb-2 border-b border-border-color">
                           <div class="flex items-center gap-2">
                             <mat-icon class="text-accent-red">bookmark</mat-icon>
                             <h3 class="font-bold text-base text-text-main">Save video to...</h3>
                           </div>
                           <button (click)="showSaveModal.set(false)" class="p-1 hover:bg-bg-tertiary rounded-full text-text-muted hover:text-text-main cursor-pointer">
                              <mat-icon class="!text-xl">close</mat-icon>
                           </button>
                        </div>

                        <!-- Watch Later Quick Toggle -->
                        <button (click)="toggleWatchLater()" 
                                class="flex items-center justify-between p-3 rounded-xl hover:bg-bg-tertiary transition cursor-pointer text-left border border-border-color">
                           <div class="flex items-center gap-3">
                              <mat-icon [class.text-accent-red]="isWatchLaterSaved()">watch_later</mat-icon>
                              <span class="font-medium text-sm text-text-main">Watch Later</span>
                           </div>
                           <mat-icon class="!text-xl" [class.text-accent-red]="isWatchLaterSaved()">
                              {{ isWatchLaterSaved() ? 'check_box' : 'check_box_outline_blank' }}
                           </mat-icon>
                        </button>

                        <!-- Playlists List -->
                        <div class="flex flex-col gap-1 max-h-48 overflow-y-auto no-scrollbar">
                           <span class="text-xs font-semibold text-text-muted px-1 uppercase tracking-wider">Playlists</span>
                           @for (pl of userPlaylists(); track pl.id) {
                              <button (click)="togglePlaylistSave(pl.id)" 
                                      class="flex items-center justify-between p-2.5 rounded-xl hover:bg-bg-tertiary transition cursor-pointer text-left">
                                 <div class="flex items-center gap-3">
                                    <mat-icon class="text-text-muted !text-xl">queue_music</mat-icon>
                                    <span class="font-medium text-sm text-text-main line-clamp-1">{{pl.title}}</span>
                                 </div>
                                 <mat-icon class="!text-xl" [class.text-accent-red]="isPlaylistChecked(pl.id)">
                                    {{ isPlaylistChecked(pl.id) ? 'check_box' : 'check_box_outline_blank' }}
                                 </mat-icon>
                              </button>
                           }
                           @if (userPlaylists().length === 0) {
                              <p class="text-xs text-text-muted py-2 text-center">No custom playlists created yet.</p>
                           }
                        </div>

                        <!-- Create new playlist input -->
                        <div class="pt-2 border-t border-border-color flex flex-col gap-2">
                           @if (showNewPlaylistInput()) {
                              <div class="flex gap-2">
                                 <input type="text" [value]="newPlaylistTitle()" (input)="newPlaylistTitle.set($any($event.target).value)" 
                                        placeholder="Playlist title..." 
                                        class="flex-1 bg-bg-primary border border-border-color rounded-xl px-3 py-1.5 text-xs text-text-main outline-none focus:border-white">
                                 <button (click)="createAndSavePlaylist()" [disabled]="!newPlaylistTitle().trim()"
                                         class="bg-white text-black font-semibold px-3 py-1.5 rounded-xl text-xs disabled:opacity-40 hover:bg-zinc-200 transition cursor-pointer">Create</button>
                              </div>
                           } @else {
                              <button (click)="showNewPlaylistInput.set(true)" class="flex items-center gap-2 text-xs font-semibold text-text-muted hover:text-text-main py-1 cursor-pointer">
                                 <mat-icon class="!text-base">add</mat-icon> Create new playlist
                              </button>
                           }
                        </div>
                     </div>
                  </div>
                }

                <!-- Description Box -->
                <div class="bg-bg-secondary rounded-xl p-3 mt-1 hover:bg-bg-tertiary transition cursor-pointer text-sm border border-border-color overflow-hidden">
                   <div class="flex gap-2 font-semibold">
                      <span>{{formatCompact(video()!.views)}} views</span>
                      <span>{{timeAgo(video()!.createdAt)}}</span>
                   </div>
                   <p class="mt-2 whitespace-pre-wrap text-text-main leading-relaxed">
                      {{video()!.description || 'No description provided.'}}
                   </p>
                </div>
             </div>

             <!-- Comments Section -->
            <div class="p-4 lg:p-0 lg:pt-6 mt-4 lg:mt-4 text-text-main border-t border-white/5 lg:border-none">
                <div class="flex items-center justify-between flex-wrap gap-3 mb-6">
                    <div class="flex items-center flex-wrap gap-3">
                      <h2 class="text-xl font-bold tracking-tight tabular-nums">{{comments().length}}{{ commentsNextPageToken() ? '+' : '' }} Comments</h2>
                      @if (ytAuth.isConnected()) {
                        <span class="text-[11px] font-semibold text-emerald-400 flex items-center gap-1.5 bg-emerald-950/40 px-2.5 py-1 rounded-full border border-emerald-500/25">
                          <span class="w-1.5 h-1.5 rounded-full bg-emerald-400"></span>
                          Posts to YouTube as {{ ytAuth.ytChannel()?.title || ytAuth.user()?.displayName }}
                        </span>
                      } @else {
                        <span class="text-xs text-text-muted bg-bg-secondary px-2.5 py-1 rounded-full border border-border-color">Local only &middot; Sign in to post to YouTube</span>
                      }
                    </div>

                    <!-- Sort Toggle -->
                    @if (!video()?.videoUrl) {
                      <div class="flex items-center gap-1 bg-bg-secondary border border-border-color rounded-lg p-1 text-xs">
                        <button type="button"
                                (click)="setCommentsSort('relevance')"
                                class="px-3 py-1 rounded-md font-semibold cursor-pointer transition"
                                [ngClass]="commentsSortOrder() === 'relevance' ? 'bg-white text-black' : 'text-text-muted hover:text-white'">
                          Top
                        </button>
                        <button type="button"
                                (click)="setCommentsSort('time')"
                                class="px-3 py-1 rounded-md font-semibold cursor-pointer transition"
                                [ngClass]="commentsSortOrder() === 'time' ? 'bg-white text-black' : 'text-text-muted hover:text-white'">
                          Newest
                        </button>
                      </div>
                    }
                </div>

                <!-- Comment Input -->
                <div class="flex gap-4 mb-10 group/input">
                   <div class="relative h-10 w-10 shrink-0 rounded-full overflow-hidden border border-white/10 shadow-md bg-bg-tertiary flex items-center justify-center">
                      @if (ytAuth.ytChannel()?.avatar || ytAuth.user()?.photoURL || fb.userProfile()?.photoURL) {
                        <img alt="User"
                             [src]="ytAuth.ytChannel()?.avatar || ytAuth.user()?.photoURL || fb.userProfile()?.photoURL"
                             referrerPolicy="no-referrer"
                             class="w-full h-full object-cover">
                      } @else {
                        <span class="text-xs font-bold text-white uppercase">{{ (fb.userProfile()?.displayName || 'Y').slice(0, 1) }}</span>
                      }
                   </div>
                   <div class="flex flex-col w-full gap-2">
                       <input 
                          [(ngModel)]="newCommentText"
                          type="text" 
                          [placeholder]="ytAuth.isConnected() ? 'Add a public comment on YouTube...' : 'Add a local comment...'"
                          class="bg-transparent border-b border-white/10 focus:border-white text-text-main outline-none py-1.5 transition-all w-full placeholder:text-text-muted text-sm font-medium"
                          (focus)="commentInputFocused = true"
                       >
                       @if (commentInputFocused || newCommentText.trim()) {
                           <div class="flex justify-end gap-2 mt-2 animate-in fade-in slide-in-from-top-1 duration-200">
                               <button type="button" (click)="commentInputFocused = false; newCommentText = ''" class="px-5 py-2 rounded-full hover:bg-zinc-800 font-semibold text-sm transition-colors cursor-pointer">Cancel</button>
                               <button type="button" (click)="submitComment()" [disabled]="!newCommentText.trim()" 
                                       class="px-5 py-2 rounded-full bg-accent-red text-white font-semibold hover:bg-accent-red-hover disabled:opacity-30 disabled:bg-zinc-800 disabled:text-zinc-500 transition-all active:scale-95 text-sm shadow-lg shadow-accent-red/20 cursor-pointer"
                               >{{ ytAuth.isConnected() ? 'Post to YouTube' : 'Comment' }}</button>
                           </div>
                       }
                   </div>
                </div>

                <!-- Comment List -->
                @if (commentsLoading()) {
                  <div class="flex items-center justify-center py-12 text-text-muted gap-2 text-xs">
                    <div class="w-5 h-5 rounded-full border-2 border-white/15 border-t-accent-red animate-spin"></div>
                    <span>Loading comments...</span>
                  </div>
                } @else {
                <div class="flex flex-col gap-7">
                   @for (c of comments(); track c.id || $index) {
                       <div class="flex gap-4 group/comment animate-in fade-in duration-300">
                          <a [routerLink]="['/channel', c.authorId]" class="cursor-pointer shrink-0">
                             <div class="relative h-10 w-10 rounded-full overflow-hidden border border-white/5 shadow-sm bg-bg-tertiary flex items-center justify-center">
                                @if (c.authorPhoto) {
                                  <img alt="Author" [src]="c.authorPhoto" referrerPolicy="no-referrer" class="w-full h-full object-cover">
                                } @else {
                                  <span class="text-xs font-bold text-white/85 uppercase">{{ (c.authorName || 'U').slice(0, 1) }}</span>
                                }
                             </div>
                          </a>
                          <div class="flex flex-col w-full gap-1 min-w-0">
                              <div class="flex items-center flex-wrap gap-2">
                                 <a [routerLink]="['/channel', c.authorId]" class="font-bold text-[13px] hover:text-accent-red transition-colors cursor-pointer">{{c.authorName}}</a>
                                 <span class="text-[11px] text-text-muted font-medium">{{c.publishedTimeText || timeAgo(c.createdAt)}}</span>
                                 @if (c.syncedToYouTube) {
                                   <span class="text-[10px] font-semibold text-emerald-400">YouTube</span>
                                 }
                              </div>
                              <div class="text-[14px] leading-relaxed text-text-main whitespace-pre-wrap break-words">{{c.content}}</div>
                              
                              <div class="flex items-center gap-2 mt-1 -ml-1 text-text-muted text-xs">
                                  <button type="button" (click)="toggleCommentLike(c)" 
                                          class="p-1.5 hover:bg-zinc-800 rounded-full flex items-center gap-1.5 transition-all cursor-pointer"
                                          [class.text-accent-red]="isCommentLiked(c.id!)"
                                          [class.text-white]="!isCommentLiked(c.id!)">
                                     <mat-icon class="!text-[16px]">{{ isCommentLiked(c.id!) ? 'thumb_up' : 'thumb_up_off_alt' }}</mat-icon>
                                     @if(c.likes > 0) { <span class="font-bold tabular-nums">{{formatCompact(c.likes)}}</span> }
                                  </button>
                                  <button type="button" (click)="openReply(c.id!)"
                                          class="px-3.5 py-1.5 hover:bg-zinc-800 hover:text-white rounded-full font-bold transition-all cursor-pointer">
                                     Reply
                                  </button>
                              </div>

                              <!-- Inline Reply Composer -->
                              @if (replyingToId() === c.id) {
                                <div class="flex flex-col gap-2 mt-2 pl-2 border-l border-border-color">
                                  <input type="text"
                                         [(ngModel)]="replyText"
                                         [placeholder]="ytAuth.isConnected() ? 'Write a public reply on YouTube...' : 'Write a reply...'"
                                         class="bg-transparent border-b border-white/15 focus:border-white text-text-main outline-none py-1.5 text-sm placeholder:text-text-muted w-full">
                                  <div class="flex justify-end gap-2">
                                    <button type="button" (click)="cancelReply()" class="px-3.5 py-1.5 rounded-full hover:bg-zinc-800 text-xs font-semibold cursor-pointer">Cancel</button>
                                    <button type="button" (click)="submitReply(c)" [disabled]="!replyText.trim()"
                                            class="px-4 py-1.5 rounded-full bg-accent-red hover:bg-accent-red-hover disabled:opacity-40 text-white text-xs font-semibold cursor-pointer transition">
                                      Reply
                                    </button>
                                  </div>
                                </div>
                              }

                              <!-- Expandable Replies -->
                              @if ((c.replies && c.replies.length > 0) || (c.replyCount && c.replyCount > 0)) {
                                <div class="mt-1">
                                  <button type="button"
                                          (click)="toggleReplies(c.id!)"
                                          class="px-3 py-1 rounded-full hover:bg-sky-500/10 text-sky-400 text-xs font-semibold flex items-center gap-1 cursor-pointer transition w-fit">
                                    <mat-icon class="!w-4 !h-4 !text-[16px]">{{ isRepliesExpanded(c.id!) ? 'expand_less' : 'expand_more' }}</mat-icon>
                                    <span class="tabular-nums">{{ c.replyCount || c.replies?.length }} {{ (c.replyCount || c.replies?.length) === 1 ? 'reply' : 'replies' }}</span>
                                  </button>

                                  @if (isRepliesExpanded(c.id!) && c.replies && c.replies.length > 0) {
                                    <div class="flex flex-col gap-4 mt-3 pl-3 border-l border-white/10">
                                      @for (r of c.replies; track r.id || $index) {
                                        <div class="flex gap-3 items-start">
                                          @if (r.authorPhoto) {
                                            <img [src]="r.authorPhoto" alt="" referrerPolicy="no-referrer" class="w-7 h-7 rounded-full object-cover shrink-0 bg-bg-tertiary">
                                          } @else {
                                            <div class="w-7 h-7 rounded-full bg-bg-tertiary flex items-center justify-center text-[10px] font-bold text-white shrink-0 uppercase">
                                              {{ (r.authorName || 'U').slice(0, 1) }}
                                            </div>
                                          }
                                          <div class="flex flex-col gap-0.5 min-w-0">
                                            <div class="flex items-center gap-2 text-xs">
                                              <span class="font-bold text-white truncate">{{ r.authorName }}</span>
                                              <span class="text-[11px] text-text-muted">{{ timeAgo(r.createdAt) }}</span>
                                            </div>
                                            <p class="text-[13px] text-white/90 whitespace-pre-wrap break-words leading-snug">{{ r.content }}</p>
                                            @if (r.likes > 0) {
                                              <div class="flex items-center gap-1 text-[11px] text-text-muted mt-0.5">
                                                <mat-icon class="!w-3.5 !h-3.5 !text-[14px]">thumb_up</mat-icon>
                                                <span class="tabular-nums">{{ formatCompact(r.likes) }}</span>
                                              </div>
                                            }
                                          </div>
                                        </div>
                                      }
                                    </div>
                                  }
                                </div>
                              }
                          </div>
                       </div>
                   }
                   @if (commentsNextPageToken()) {
                     <div class="flex justify-center pt-2">
                       <button type="button"
                               (click)="loadMoreComments()"
                               [disabled]="commentsLoadingMore()"
                               class="px-6 py-2.5 rounded-full bg-bg-secondary hover:bg-bg-tertiary border border-border-color text-xs font-semibold text-white cursor-pointer transition flex items-center gap-2 disabled:opacity-60">
                         @if (commentsLoadingMore()) {
                           <mat-icon class="!w-4 !h-4 !text-[16px] animate-spin">sync</mat-icon>
                           <span>Loading more comments...</span>
                         } @else {
                           <span>Load more comments</span>
                         }
                       </button>
                     </div>
                   }
                   @if (comments().length === 0) {
                       <div class="flex flex-col items-center justify-center py-16 text-zinc-600 gap-4 bg-zinc-900/30 rounded-3xl border border-dashed border-white/5">
                           <div class="p-4 bg-zinc-800/50 rounded-full">
                             <mat-icon class="!text-4xl text-zinc-500">add_comment</mat-icon>
                           </div>
                           <div class="text-center">
                              <p class="text-base font-bold text-zinc-400">No comments yet</p>
                              <p class="text-xs">Be the first to join the conversation!</p>
                           </div>
                       </div>
                   }
                </div>
                }
            </div>
        }
      </div>

      <!-- Up Next / Recommended Sidebar -->
      <div class="w-full lg:w-[400px] shrink-0 flex flex-col gap-3 px-4 lg:px-0 text-text-main">
          <div class="flex items-center justify-between mb-1">
             <h3 class="font-bold text-lg hidden lg:block">Up Next</h3>
             <div class="flex items-center gap-2 text-xs text-text-muted">
                <span>Autoplay</span>
                <button type="button" (click)="toggleAutoplayNext()" 
                        class="w-9 h-5 rounded-full transition-colors relative cursor-pointer"
                        [class.bg-accent-red]="autoplayNext()"
                        [class.bg-zinc-700]="!autoplayNext()"
                        title="Autoplay next video">
                   <div class="w-3.5 h-3.5 rounded-full bg-white absolute top-[3px] transition-transform"
                        [class.translate-x-[18px]]="autoplayNext()"
                        [class.translate-x-[3px]]="!autoplayNext()"></div>
                </button>
             </div>
          </div>

          <!-- Recommendation Category Filter Bar -->
          <div class="flex items-center gap-2 overflow-x-auto no-scrollbar shrink-0 min-h-[38px] py-0.5">
             @for (filter of recFilters(); track filter) {
                <button type="button"
                        (click)="selectRecFilter(filter)"
                        class="px-3.5 py-1.5 rounded-lg text-xs font-semibold shrink-0 whitespace-nowrap transition-colors cursor-pointer"
                        [class.bg-white]="activeRecFilter() === filter"
                        [class.text-black]="activeRecFilter() === filter"
                        [class.bg-bg-secondary]="activeRecFilter() !== filter"
                        [class.text-text-main]="activeRecFilter() !== filter"
                        [class.border]="activeRecFilter() !== filter"
                        [class.border-border-color]="activeRecFilter() !== filter"
                        [class.hover:bg-bg-tertiary]="activeRecFilter() !== filter">
                   {{filter}}
                </button>
             }
          </div>

          <!-- Recommendations List -->
          @for (rec of displayedRecommendations(); track rec.id) {
             <a [routerLink]="['/watch', rec.id]" class="flex gap-2.5 group cursor-pointer shrink-0">
                <div class="relative w-40 aspect-video rounded-xl overflow-hidden bg-gradient-to-br from-bg-secondary to-bg-tertiary shrink-0 ring-1 ring-white/5">
                   <img alt="Recommendation"
                        [src]="rec.thumbnailUrl"
                        referrerPolicy="no-referrer"
                        class="w-full h-full object-cover group-hover:scale-105 transition duration-300">
                   @if (rec.duration) {
                      <span class="absolute bottom-1.5 right-1.5 bg-black/82 text-white text-[10px] font-semibold font-mono tabular-nums px-1.5 py-0.5 rounded">
                         {{formatDuration(rec.duration)}}
                      </span>
                   }
                </div>
                <div class="flex flex-col gap-1 min-w-0 flex-1 py-0.5">
                   <h4 class="font-semibold text-[13px] line-clamp-2 leading-snug group-hover:text-accent-red transition-colors">{{rec.title}}</h4>
                   <span class="text-xs text-text-muted truncate mt-0.5">{{rec.uploaderName}}</span>
                   <div class="text-[11px] text-text-muted/85 flex gap-1 items-center">
                      <span>{{formatCompact(rec.views)}} views</span>
                      <span>&middot;</span>
                      <span>{{timeAgo(rec.createdAt)}}</span>
                   </div>
                </div>
             </a>
          }
      </div>
    </div>
  `
})
export class WatchComponent implements OnInit, OnDestroy {
  @ViewChild('videoElement') videoElementRef?: ElementRef<HTMLVideoElement>;
  @ViewChild('playerContainer') playerContainerRef?: ElementRef<HTMLDivElement>;
  @ViewChild('streamIframe') streamIframeRef?: ElementRef<HTMLIFrameElement>;
  @ViewChild('subtitleFileInput') subtitleFileInputRef?: ElementRef<HTMLInputElement>;

  route = inject(ActivatedRoute);
  fb = inject(FirebaseService);
  ys = inject(YoutubeService);
  ytAuth = inject(YoutubeAuthService);
  location = inject(Location);
  sanitizer = inject(DomSanitizer);
  subtitleService = inject(SubtitleService);
  voskService = inject(VoskSubtitleService);

  videoId = signal<string | null>(null);
  video = signal<any>(null);
  loadingVideo = signal(false);
  isPaused = signal(true);
  videoError = signal<string | null>(null);
  isMuted = signal(false);
  isFullscreen = signal(false);
  playbackSpeed = signal(1);
  comments = signal<Comment[]>([]);
  commentsNextPageToken = signal('');
  commentsLoading = signal(false);
  commentsLoadingMore = signal(false);
  commentsSortOrder = signal<'relevance' | 'time'>('relevance');
  expandedReplyIds = signal<Set<string>>(new Set());
  replyingToId = signal<string | null>(null);
  replyText = '';
  recommendations = signal<any[]>([]);
  allRecommendations = signal<any[]>([]);
  activeRecFilter = signal<string>('All');
  autoplayNext = signal(true);
  toastMessage = signal<string | null>(null);

  // Pause backdrop high-res thumbnail with fallback ladder
  private backdropFallbackStep = signal<number>(0);
  pauseBackdropUrl = computed(() => {
    const v = this.video();
    const id = this.extractYoutubeId(v?.id || this.videoId() || '');
    const step = this.backdropFallbackStep();
    if (v?.videoUrl) return v.thumbnailUrl || '';
    if (id && step === 0) return `https://i.ytimg.com/vi/${id}/maxresdefault.jpg`;
    if (id && step === 1) return `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;
    if (v?.thumbnailUrl && step <= 2) return v.thumbnailUrl;
    return '';
  });

  // Player Engine Selection
  playerEngine = signal<PlayerEngine>(this.getInitialEngine());

  // Interactive Scrub Bar & Controls
  currentTime = signal(0);
  totalDuration = signal(0);
  resumedFromSeconds = signal(0);
  resumeToastDismissed = signal(false);
  showControls = signal(true);
  private initialStartSeconds = 0;
  private lastSavedProgressAt = 0;
  private pendingLocalSeek = false;
  private controlsTimeout?: any;
  private playbackTicker?: any;
  private boundMessageHandler = this.handlePostMessage.bind(this);
  private boundKeydownHandler = this.handleGlobalKeydown.bind(this);

  // State Tracking (-1: unstarted, 0: ended, 1: playing, 2: paused, 3: buffering)
  playerState = signal<number>(-1);
  isPlaying = computed(() => this.playerState() === 1 && !this.isPaused());
  isBuffering = computed(() => !this.isPaused() && this.playerState() === 3);

  // Quality Selector
  selectedQuality = signal<string>('auto');
  showQualityMenu = signal(false);
  readonly qualityOptions = [
    { value: 'auto', label: 'Auto' },
    { value: 'hd1080', label: '1080p HD' },
    { value: 'hd720', label: '720p HD' },
    { value: 'large', label: '480p' },
    { value: 'medium', label: '360p' },
    { value: 'small', label: '240p' }
  ];

  // Real Multi-Tier Subtitles Engine (no fabricated scripts)
  subtitleMode = signal<SubtitleMode>('native-yt');
  captionsEnabled = computed(() => this.subtitleMode() !== 'off');
  selectedCaption = signal<string>('en');
  showCaptionMenu = signal(false);
  captionLanguages = signal<{ value: string; label: string; kind?: string }[]>([]);

  ccButtonLabel = computed(() => {
    switch (this.subtitleMode()) {
      case 'off': return 'OFF';
      case 'native-yt': return 'YT CC';
      case 'live': return 'LIVE';
      case 'uploaded': return 'FILE';
      case 'transcript': return (this.selectedCaption() || 'EN').toUpperCase().slice(0, 5);
    }
  });

  subtitleStatusBadge = computed(() => {
    if (this.voskService.isTabCapturing()) return 'Live audio';
    switch (this.subtitleMode()) {
      case 'off': return 'Off';
      case 'native-yt': return 'Native YT CC';
      case 'uploaded': return 'Uploaded file';
      case 'live': return 'Live transcription';
      case 'transcript': {
        const src = this.subtitleService.captionSource();
        if (this.subtitleService.captionStatus() === 'loading') return 'Checking...';
        if (src === 'cache') return 'Cached transcript';
        if (src === 'timedtext') return 'Synced YT track';
        if (src === 'transcript') return 'Synced transcript';
        return 'No transcript';
      }
    }
  });

  // Real active subtitle text for transcript / live / uploaded overlays
  activeSubtitleText = computed(() => {
    const mode = this.subtitleMode();
    if (mode === 'off' || mode === 'native-yt') return '';

    if (mode === 'live') {
      const partial = this.voskService.streamingText();
      if (partial) return partial;
      const t = this.currentTime();
      const chunks = this.voskService.finalSubtitlesArray();
      const match = chunks.find(c => t >= c.timestamp[0] && t <= c.timestamp[1] + 0.6);
      if (match?.text) return match.text.trim();
      return chunks.length > 0 ? chunks[chunks.length - 1].text.trim() : '';
    }

    const t = this.currentTime();
    const chunks = this.subtitleService.subtitles();
    if (chunks.length > 0) {
      const match = chunks.find(c => t >= c.timestamp[0] && t <= c.timestamp[1]);
      if (match?.text) return match.text.trim();
    }

    // Fallback for uploaded local video live Vosk streaming
    if (this.video()?.videoUrl && this.voskService.streamingText()) {
      return this.voskService.streamingText();
    }

    return '';
  });

  // Volume slider
  volumeLevel = signal<number>(100);
  showVolumeSlider = signal(false);

  // Speed options
  showSpeedMenu = signal(false);
  readonly speedOptions = [0.5, 0.75, 1, 1.25, 1.5, 2];

  progressPercentage = computed(() => {
    const total = this.totalDuration() || this.video()?.duration || 0;
    if (!total) return 0;
    return Math.min(100, Math.max(0, (this.currentTime() / total) * 100));
  });

  recFilters = computed(() => {
    const v = this.video();
    const filters = ['All'];
    if (v?.uploaderName) {
      filters.push(v.uploaderName);
    }
    filters.push('Related');
    return filters;
  });

  displayedRecommendations = computed(() => {
    const all = this.allRecommendations();
    const filter = this.activeRecFilter();
    const v = this.video();
    if (filter === 'All') return all;
    if (v?.uploaderName && filter === v.uploaderName) {
      const byCreator = all.filter(r => r.uploaderName?.toLowerCase() === v.uploaderName?.toLowerCase());
      return byCreator.length > 0 ? byCreator : all;
    }
    if (filter === 'Related') {
      const byTopic = all.filter(r => !v?.uploaderName || r.uploaderName?.toLowerCase() !== v.uploaderName?.toLowerCase());
      return byTopic.length > 0 ? byTopic : all;
    }
    return all;
  });

  selectRecFilter(filter: string) {
    this.activeRecFilter.set(filter);
  }

  toggleAutoplayNext() {
    this.autoplayNext.update(v => !v);
  }
  
  newCommentText = '';
  commentInputFocused = false;
  isSubscribed = signal(false);
  isLiked = signal(false);
  isDisliked = signal(false);
  isWatchLaterSaved = signal(false);

  // Playlists and Save modal
  showSaveModal = signal(false);
  userPlaylists = signal<any[]>([]);
  savedPlaylistIds = signal<Set<string>>(new Set());
  showNewPlaylistInput = signal(false);
  newPlaylistTitle = signal('');
  
  currentStreamUrl = signal<SafeResourceUrl | null>(null);
  currentSafeLocalUrl = signal<any>(null);

  private currentLoadId = '';

  private getInitialEngine(): PlayerEngine {
    if (typeof window !== 'undefined' && window.localStorage) {
      const saved = localStorage.getItem('preferred_player_engine');
      if (saved === 'studio' || saved === 'cinema' || saved === 'native') {
        return saved;
      }
    }
    // Default to Studio Player (1.18x scaled frame with corner-shields for zero YouTube logo)
    return 'studio';
  }

  switchEngine(engine: PlayerEngine) {
    this.playerEngine.set(engine);
    if (typeof window !== 'undefined' && window.localStorage) {
      localStorage.setItem('preferred_player_engine', engine);
    }
    const id = this.videoId();
    if (id) {
      this.updateStreamUrl(id);
    }
  }

  private extractYoutubeId(rawId: string): string {
    if (!rawId || typeof rawId !== 'string') return '';
    if (/^[A-Za-z0-9_-]{11}$/.test(rawId)) return rawId;
    const match = rawId.match(/(?:v=|embed\/|watch\?v=|youtu\.be\/|v\/|vi\/|e\/|watch\?.+&v=)([^#&?]{11})/);
    return match ? match[1] : '';
  }

  onPauseBackdropError() {
    this.backdropFallbackStep.update(s => s + 1);
  }

  private updateStreamUrl(ytId: string, startSec = 0) {
    const origin = typeof window !== 'undefined' ? window.location.origin : 'https://localhost:3000';
    const ccPolicy = this.subtitleMode() === 'native-yt' ? '1' : '0';
    const langPref = encodeURIComponent(this.selectedCaption() || 'en');
    const startParam = startSec > 0 ? `&start=${Math.floor(startSec)}` : '';
    const url = `https://www.youtube-nocookie.com/embed/${ytId}?autoplay=1&controls=0&modestbranding=1&rel=0&iv_load_policy=3&disablekb=1&fs=0&playsinline=1&enablejsapi=1&cc_load_policy=${ccPolicy}&cc_lang_pref=${langPref}${startParam}&origin=${encodeURIComponent(origin)}`;
    this.currentStreamUrl.set(this.sanitizer.bypassSecurityTrustResourceUrl(url));
  }

  private persistCurrentProgress(force = false) {
    const id = this.videoId();
    if (!id) return;
    const t = this.currentTime();
    const dur = this.totalDuration() || this.video()?.duration || 0;
    if (t < 2) return;
    const now = Date.now();
    if (!force && now - this.lastSavedProgressAt < 5000) return;
    this.lastSavedProgressAt = now;
    this.fb.updateWatchProgress(id, t, dur);
  }

  startFromBeginning() {
    this.initialStartSeconds = 0;
    this.resumedFromSeconds.set(0);
    this.resumeToastDismissed.set(true);
    this.currentTime.set(0);
    const id = this.videoId();
    if (this.videoElementRef?.nativeElement) {
      this.videoElementRef.nativeElement.currentTime = 0;
    } else if (this.currentStreamUrl()) {
      this.sendPlayerCommand('seekTo', [0, true]);
    }
    if (id) {
      this.fb.updateWatchProgress(id, 0, this.totalDuration() || this.video()?.duration || 0);
    }
  }

  ngOnInit() {
    this.route.paramMap.subscribe(params => {
      const id = params.get('id');
      if (id) {
         // Persist previous video's progress before switching
         this.persistCurrentProgress(true);
         this.loadVideo(id);
      }
    });

    if (typeof window !== 'undefined') {
      window.addEventListener('message', this.boundMessageHandler);
      window.addEventListener('keydown', this.boundKeydownHandler);
      document.addEventListener('fullscreenchange', () => {
        this.isFullscreen.set(!!document.fullscreenElement);
      });

      this.playbackTicker = setInterval(() => {
        if (!this.isPaused() && !this.loadingVideo() && this.currentStreamUrl()) {
          const total = this.totalDuration() || this.video()?.duration || 0;
          this.currentTime.update(t => {
            if (total > 0 && t >= total) return t;
            return +(t + 0.5).toFixed(1);
          });
          this.persistCurrentProgress(false);
        }
        this.pingIframe();
      }, 500);
    }
  }

  ngOnDestroy() {
    this.persistCurrentProgress(true);
    if (typeof window !== 'undefined') {
      window.removeEventListener('message', this.boundMessageHandler);
      window.removeEventListener('keydown', this.boundKeydownHandler);
    }
    if (this.playbackTicker) {
      clearInterval(this.playbackTicker);
    }
    if (this.controlsTimeout) {
      clearTimeout(this.controlsTimeout);
    }
    this.subtitleService.disconnectAudioStream();
    this.voskService.disconnectAudioStream();
  }

  private handleGlobalKeydown(event: KeyboardEvent) {
    const target = event.target as HTMLElement | null;
    if (target) {
      const tag = target.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable) {
        return;
      }
    }

    if (event.metaKey || event.ctrlKey || event.altKey) return;

    const key = event.key.toLowerCase();
    if (key === ' ' || key === 'k') {
      event.preventDefault();
      if (this.videoElementRef?.nativeElement) {
        this.togglePlay(this.videoElementRef.nativeElement);
      } else if (this.currentStreamUrl()) {
        this.toggleCleanPlay();
      }
    } else if (key === 'm') {
      event.preventDefault();
      this.toggleCleanMute();
    } else if (key === 'f') {
      event.preventDefault();
      this.toggleContainerFullscreen();
    } else if (key === 'c') {
      event.preventDefault();
      this.toggleCaptionsDirectly(event);
    } else if (key === 'arrowleft') {
      event.preventDefault();
      const targetTime = Math.max(0, this.currentTime() - 5);
      this.currentTime.set(targetTime);
      this.sendPlayerCommand('seekTo', [targetTime, true]);
    } else if (key === 'arrowright') {
      event.preventDefault();
      const maxTime = this.totalDuration() || this.video()?.duration || 100;
      const targetTime = Math.min(maxTime, this.currentTime() + 5);
      this.currentTime.set(targetTime);
      this.sendPlayerCommand('seekTo', [targetTime, true]);
    }
  }

  onVideoElementPlay(videoEl: HTMLVideoElement) {
    this.isPaused.set(false);
    const id = this.videoId();
    if (id && this.captionsEnabled() && this.subtitleMode() !== 'uploaded') {
      this.voskService.connectVideoElement(videoEl, id);
    }
  }

  onVideoElementMetadata(videoEl: HTMLVideoElement) {
    if (videoEl && this.pendingLocalSeek && this.initialStartSeconds > 0) {
      this.pendingLocalSeek = false;
      try {
        videoEl.currentTime = this.initialStartSeconds;
        this.currentTime.set(this.initialStartSeconds);
      } catch { /* ignore */ }
    }
  }

  onVideoElementPause() {
    this.isPaused.set(true);
    this.persistCurrentProgress(true);
  }

  onVideoElementTimeUpdate(videoEl: HTMLVideoElement) {
    if (videoEl) {
      this.currentTime.set(videoEl.currentTime);
      if (videoEl.duration && !isNaN(videoEl.duration)) {
        this.totalDuration.set(videoEl.duration);
      }
      this.persistCurrentProgress(false);
    }
  }

  onIframeLoad() {
    this.loadingVideo.set(false);
    this.pingIframe();
    this.syncIframeCaptionMode();
    this.resetControlsTimeout();
  }

  syncIframeCaptionMode() {
    if (this.subtitleMode() === 'native-yt') {
      this.enableNativeYtCaptions(this.selectedCaption() || 'en');
    } else {
      this.suppressNativeYtCaptions();
    }
  }

  enableNativeYtCaptions(lang = 'en') {
    const iframe = this.streamIframeRef?.nativeElement;
    if (iframe?.contentWindow) {
      try {
        iframe.contentWindow.postMessage(JSON.stringify({ event: 'command', func: 'loadModule', args: ['captions'] }), '*');
        iframe.contentWindow.postMessage(JSON.stringify({ event: 'command', func: 'setOption', args: ['captions', 'track', { languageCode: lang }] }), '*');
        iframe.contentWindow.postMessage(JSON.stringify({ event: 'command', func: 'setOption', args: ['captions', 'fontSize', 0] }), '*');
      } catch {
        // Cross-window postMessage ignore
      }
    }
  }

  suppressNativeYtCaptions() {
    const iframe = this.streamIframeRef?.nativeElement;
    if (iframe?.contentWindow) {
      try {
        iframe.contentWindow.postMessage(JSON.stringify({ event: 'command', func: 'unloadModule', args: ['captions'] }), '*');
        iframe.contentWindow.postMessage(JSON.stringify({ event: 'command', func: 'unloadModule', args: ['cc'] }), '*');
        iframe.contentWindow.postMessage(JSON.stringify({ event: 'command', func: 'setOption', args: ['captions', 'track', {}] }), '*');
      } catch {
        // Cross-window postMessage ignore
      }
    }
  }

  pingIframe() {
    const iframe = this.streamIframeRef?.nativeElement;
    if (iframe?.contentWindow) {
      try {
        iframe.contentWindow.postMessage(JSON.stringify({ event: 'listening' }), '*');
        iframe.contentWindow.postMessage(JSON.stringify({ event: 'command', func: 'addEventListener', args: ['onStateChange'] }), '*');
      } catch {
        // Cross-window postMessage ignore
      }
    }
  }

  private handlePostMessage(event: MessageEvent) {
    try {
      const data = typeof event.data === 'string' ? JSON.parse(event.data) : event.data;
      if (data?.event === 'infoDelivery' && data?.info) {
        if (typeof data.info.currentTime === 'number') {
          this.currentTime.set(Math.floor(data.info.currentTime));
        }
        if (typeof data.info.duration === 'number' && data.info.duration > 0) {
          this.totalDuration.set(Math.floor(data.info.duration));
        }
        if (typeof data.info.playerState === 'number') {
          const state = data.info.playerState;
          this.playerState.set(state);
          if (state === 1) {
            this.isPaused.set(false);
            this.loadingVideo.set(false);
            this.syncIframeCaptionMode();
          } else if (state === 2) {
            this.isPaused.set(true);
            this.persistCurrentProgress(true);
          } else if (state === 0) {
            this.isPaused.set(true);
            this.persistCurrentProgress(true);
            if (this.autoplayNext()) {
              this.playNextVideo();
            }
          }
        }
        if (typeof data.info.muted === 'boolean') {
          this.isMuted.set(data.info.muted);
        }
        if (typeof data.info.volume === 'number') {
          this.volumeLevel.set(data.info.volume);
        }
        if (typeof data.info.playbackQuality === 'string' && data.info.playbackQuality) {
          this.selectedQuality.set(data.info.playbackQuality);
        }
      }
    } catch {
      // Non-JSON message, safely ignore
    }
  }

  async loadVideo(id: string) {
    this.currentLoadId = id;
    this.loadingVideo.set(true);
    this.playerState.set(-1);
    this.videoError.set(null);
    this.videoId.set(id);
    this.video.set(null);
    this.currentStreamUrl.set(null);
    this.currentSafeLocalUrl.set(null);
    this.backdropFallbackStep.set(0);
    this.isPaused.set(false);
    this.currentTime.set(0);
    this.totalDuration.set(0);
    this.resumedFromSeconds.set(0);
    this.resumeToastDismissed.set(false);
    this.lastSavedProgressAt = 0;

    // Resolve resume position: explicit ?t= query param first, else local history progress
    const rawT = this.route.snapshot.queryParamMap.get('t');
    const queryT = rawT ? parseInt(rawT, 10) : 0;
    const savedProgress = (!isNaN(queryT) && queryT > 0) ? queryT : this.fb.getWatchProgress(id);
    this.initialStartSeconds = savedProgress > 0 ? savedProgress : 0;
    this.pendingLocalSeek = this.initialStartSeconds > 0;
    if (this.initialStartSeconds > 0) {
      this.currentTime.set(this.initialStartSeconds);
      this.resumedFromSeconds.set(this.initialStartSeconds);
    }

    this.subtitleMode.set('off');
    this.selectedCaption.set('en');
    this.captionLanguages.set([]);
    this.showQualityMenu.set(false);
    this.showCaptionMenu.set(false);
    this.showSpeedMenu.set(false);
    this.isLiked.set(false);
    this.isDisliked.set(false);
    this.isWatchLaterSaved.set(false);
    this.voskService.stopTabAudioTranscription(false);
    this.subtitleService.clearSubtitles();

    setTimeout(() => {
      if (this.currentLoadId === id && this.loadingVideo()) {
        this.loadingVideo.set(false);
      }
    }, 1800);
    // Safety fallback if autoplay is blocked by the browser so the shield never stalls
    setTimeout(() => {
      if (this.currentLoadId === id && this.playerState() === -1 && !this.isPaused()) {
        this.isPaused.set(true);
      }
    }, 3200);
    this.comments.set([]);
    this.commentsNextPageToken.set('');
    this.expandedReplyIds.set(new Set());
    this.replyingToId.set(null);
    this.replyText = '';
    this.recommendations.set([]);
    this.allRecommendations.set([]);
    this.activeRecFilter.set('All');
    this.isSubscribed.set(false);
    
    if (typeof window !== 'undefined') {
      window.scrollTo({top: 0, behavior: 'instant'});
    }
    
    try {
        let v: any = null;
        if (id.length === 11) {
            v = await this.ys.getVideoDetails(id);
            if (!v) v = await this.fb.getVideo(id);
        } else {
            v = await this.fb.getVideo(id);
            if (!v) v = await this.ys.getVideoDetails(id);
        }

        if (this.currentLoadId !== id) return;

        if (v) {
            if (v.videoUrl) {
                this.currentSafeLocalUrl.set(this.sanitizer.bypassSecurityTrustUrl(v.videoUrl));
                this.currentStreamUrl.set(null);
            } else {
                this.currentSafeLocalUrl.set(null);
                let ytId = '';
                const rawId = v.id || v.videoId || id || '';
                if (typeof rawId === 'string') {
                    if (rawId.length === 11) ytId = rawId;
                    else {
                        const match = rawId.match(/(?:v=|embed\/|watch\?v=|youtu\.be\/|v\/|vi\/|e\/|watch\?.+&v=)([^#&?]{11})/);
                        if (match) ytId = match[1];
                    }
                }
                if (ytId) {
                    this.updateStreamUrl(ytId, this.initialStartSeconds);
                } else {
                    this.currentStreamUrl.set(null);
                }
            }

            this.video.set(v);
            this.loadRealCaptionsForVideo(id);
            
            // Local state check
            this.fb.isVideoLiked(id).then(liked => this.isLiked.set(liked));
            this.fb.isInWatchLater(id).then(saved => this.isWatchLaterSaved.set(saved));
            
            // Save to local private history (zero sync to YouTube)
            this.fb.addToWatchHistory(v);
            
            if (v.uploaderId) {
                this.fb.checkSubscription(v.uploaderId).then(sub => this.isSubscribed.set(sub));
            }
            
            const isYoutube = !v.videoUrl;
            if (isYoutube) {
                this.ys.getRelatedVideos(id, 20).then(related => {
                  const clean = related.filter(r => r.id !== id);
                  this.allRecommendations.set(clean);
                  this.recommendations.set(clean);
                }).catch(() => this.loadRecommendations());

                // Fetch paginated comments & replies from resilient server endpoint + merge local comments
                this.loadComments(id, true);
            } else {
                this.loadRecommendations();
                this.fb.getComments(id).then(localComments => this.comments.set(localComments));
            }
        }
    } catch (e: any) {
        this.videoError.set(e?.message || 'Failed to load video.');
    } finally {
        this.loadingVideo.set(false);
    }
  }

  async loadRecommendations() {
      try {
          const recs = await this.ys.getHomeVideos(15);
          const filtered = recs.filter(r => r.id !== this.videoId());
          this.allRecommendations.set(filtered);
          this.recommendations.set(filtered);
      } catch (e) {
          console.error("Error loading recommendations", e);
      }
  }

  async toggleSubscribe() {
     const v = this.video();
     if (!v) return;
     const success = await this.fb.toggleSubscription(v.uploaderId, v.uploaderName, v.uploaderPhoto);
     this.isSubscribed.set(success);
     this.video.update(vid => vid ? {
        ...vid,
        subscriberCount: Math.max(0, (vid.subscriberCount || 0) + (success ? 1 : -1))
     } : null);

     if (this.ytAuth.isConnected() && v.uploaderId?.startsWith('UC')) {
       const res = await this.ytAuth.syncSubscription(v.uploaderId, success);
       if (res.ok) {
         this.showToast(success ? 'Subscribed on YouTube' : 'Unsubscribed on YouTube');
       } else if (res.error) {
         this.showToast(res.error);
       }
     }
  }

  async loadComments(id: string, reset = false) {
    if (!id) return;
    if (reset) {
      this.commentsLoading.set(true);
      this.commentsNextPageToken.set('');
    } else {
      this.commentsLoadingMore.set(true);
    }

    try {
      const token = reset ? '' : this.commentsNextPageToken();
      const page = await this.ys.getCommentsPage(id, 50, token, this.commentsSortOrder());
      if (this.currentLoadId !== id) return;

      this.commentsNextPageToken.set(page.nextPageToken || '');

      if (reset) {
        const localComments = await this.fb.getComments(id);
        const merged = [...localComments, ...(page.comments || [])];
        if (this.commentsSortOrder() === 'time') {
          merged.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
        }
        this.comments.set(merged);
      } else if (page.comments?.length) {
        const existingIds = new Set(this.comments().map(c => c.id));
        const fresh = page.comments.filter((c: any) => !existingIds.has(c.id));
        this.comments.update(curr => [...curr, ...fresh]);
      }
    } catch {
      if (reset) {
        const localComments = await this.fb.getComments(id);
        this.comments.set(localComments);
      }
    } finally {
      this.commentsLoading.set(false);
      this.commentsLoadingMore.set(false);
    }
  }

  async setCommentsSort(order: 'relevance' | 'time') {
    if (this.commentsSortOrder() === order || !this.videoId()) return;
    this.commentsSortOrder.set(order);
    await this.loadComments(this.videoId()!, true);
  }

  async loadMoreComments() {
    const id = this.videoId();
    if (!id || !this.commentsNextPageToken() || this.commentsLoadingMore()) return;
    await this.loadComments(id, false);
  }

  toggleReplies(commentId: string) {
    if (!commentId) return;
    const next = new Set(this.expandedReplyIds());
    if (next.has(commentId)) next.delete(commentId);
    else next.add(commentId);
    this.expandedReplyIds.set(next);
  }

  isRepliesExpanded(commentId: string): boolean {
    return !!commentId && this.expandedReplyIds().has(commentId);
  }

  openReply(commentId: string) {
    if (!commentId) return;
    this.replyingToId.set(commentId);
    this.replyText = '';
  }

  cancelReply() {
    this.replyingToId.set(null);
    this.replyText = '';
  }

  async submitReply(comment: Comment) {
    const text = this.replyText.trim();
    if (!text || !comment.id) return;
    this.replyText = '';
    this.replyingToId.set(null);

    if (this.ytAuth.isConnected() && /^[A-Za-z0-9_-]{11}$/.test(this.videoId() || '')) {
      const parentId = comment.id;
      const res = await this.ytAuth.postReply(parentId, text);
      if (res.ok && res.reply) {
        this.comments.update(list =>
          list.map(item =>
            item.id === comment.id
              ? {
                  ...item,
                  replyCount: (item.replyCount || item.replies?.length || 0) + 1,
                  replies: [...(item.replies || []), res.reply],
                }
              : item
          )
        );
        const expanded = new Set(this.expandedReplyIds());
        expanded.add(comment.id);
        this.expandedReplyIds.set(expanded);
        this.showToast('Reply posted to YouTube');
        return;
      }
      this.showToast(res.error || 'Could not post reply to YouTube');
      return;
    }

    const localReply: Comment = {
      id: 'local_r_' + Date.now(),
      videoId: this.videoId() || '',
      authorId: this.fb.currentUser()?.uid || 'you',
      authorName: this.fb.currentUser()?.displayName || 'You',
      authorPhoto: this.fb.currentUser()?.photoURL || '',
      content: text,
      likes: 0,
      createdAt: Date.now(),
    };
    this.comments.update(list =>
      list.map(item =>
        item.id === comment.id
          ? {
              ...item,
              replyCount: (item.replyCount || item.replies?.length || 0) + 1,
              replies: [...(item.replies || []), localReply],
            }
          : item
      )
    );
    const expanded = new Set(this.expandedReplyIds());
    expanded.add(comment.id);
    this.expandedReplyIds.set(expanded);
    this.showToast('Reply added locally');
  }

  async submitComment() {
      if (!this.newCommentText.trim() || !this.videoId()) return;
      const content = this.newCommentText.trim();
      const vid = this.videoId()!;
      this.newCommentText = '';
      this.commentInputFocused = false;

      if (this.ytAuth.isConnected() && /^[A-Za-z0-9_-]{11}$/.test(vid)) {
        const res = await this.ytAuth.postComment(vid, content);
        if (res.ok && res.comment) {
          this.comments.update(list => [res.comment, ...list]);
          this.showToast('Comment posted to YouTube');
          return;
        } else {
          this.showToast(res.error || 'Saved locally — YouTube comment failed');
        }
      }

      await this.fb.addComment(vid, content);

      const newComment: Comment = {
        id: 'local_c_' + Date.now(),
        videoId: vid,
        authorId: this.fb.currentUser()?.uid || 'you',
        authorName: this.fb.currentUser()?.displayName || 'You',
        authorPhoto: this.fb.currentUser()?.photoURL || '',
        content,
        likes: 0,
        createdAt: Date.now()
      };

      this.comments.update(list => [newComment, ...list]);
  }

  async likeVideo() {
       const v = this.video();
       if (!v) return;
       const current = this.isLiked();
       const newStatus = !current;
       this.isLiked.set(newStatus);
       if (newStatus && this.isDisliked()) {
         this.isDisliked.set(false);
       }
       this.video.update(vid => vid ? {
         ...vid,
         likes: Math.max(0, (vid.likes || 0) + (newStatus ? 1 : -1))
       } : null);
       await this.fb.toggleLikeVideo(v);

       if (this.ytAuth.isConnected() && this.videoId()) {
         const res = await this.ytAuth.rateVideo(this.videoId()!, newStatus ? 'like' : 'none');
         if (res.ok) {
           this.showToast(newStatus ? 'Like synced to YouTube' : 'Like removed on YouTube');
         } else if (res.error && res.error !== 'Local video') {
           this.showToast(res.error);
         }
       }
  }

  async dislikeVideo() {
       const v = this.video();
       if (!v) return;
       const current = this.isDisliked();
       const nextDislike = !current;
       this.isDisliked.set(nextDislike);
       if (nextDislike && this.isLiked()) {
         this.isLiked.set(false);
         this.video.update(vid => vid ? {...vid, likes: Math.max(0, (vid.likes || 0) - 1)} : null);
         await this.fb.toggleLikeVideo(v);
       }

       if (this.ytAuth.isConnected() && this.videoId()) {
         const res = await this.ytAuth.rateVideo(this.videoId()!, nextDislike ? 'dislike' : 'none');
         if (res.ok) {
           this.showToast(nextDislike ? 'Dislike synced to YouTube' : 'Rating cleared on YouTube');
         } else if (res.error && res.error !== 'Local video') {
           this.showToast(res.error);
         }
       }
  }

  async openSaveModal() {
      const v = this.video();
      if (!v) return;
      const [playlists, inWatchLater] = await Promise.all([
          this.fb.getPlaylists(),
          this.fb.isInWatchLater(v.id!)
      ]);
      this.userPlaylists.set(playlists);
      this.isWatchLaterSaved.set(inWatchLater);

      const checkedIds = new Set<string>();
      playlists.forEach(pl => {
          if (pl.videos?.some((vid: any) => vid.id === v.id)) {
              checkedIds.add(pl.id);
          }
      });
      this.savedPlaylistIds.set(checkedIds);
      this.showSaveModal.set(true);
  }

  async toggleWatchLater() {
      const v = this.video();
      if (!v) return;
      const saved = await this.fb.toggleWatchLater(v);
      this.isWatchLaterSaved.set(saved);
  }

  isPlaylistChecked(plId: string): boolean {
      return this.savedPlaylistIds().has(plId);
  }

  async togglePlaylistSave(plId: string) {
      const v = this.video();
      if (!v) return;
      const current = new Set(this.savedPlaylistIds());
      if (current.has(plId)) {
          current.delete(plId);
          this.savedPlaylistIds.set(current);
          await this.fb.removeVideoFromPlaylist(plId, v.id!);
      } else {
          current.add(plId);
          this.savedPlaylistIds.set(current);
          await this.fb.addVideoToPlaylist(plId, v);
      }
  }

  async createAndSavePlaylist() {
      const title = this.newPlaylistTitle().trim();
      const v = this.video();
      if (!title || !v) return;

      const newPl = await this.fb.createPlaylist(title, v);
      this.newPlaylistTitle.set('');
      this.showNewPlaylistInput.set(false);

      this.userPlaylists.update(list => [newPl, ...list]);
      const current = new Set(this.savedPlaylistIds());
      current.add(newPl.id);
      this.savedPlaylistIds.set(current);
  }

  isCommentLiked(commentId: string): boolean {
      return this.fb.isCommentLiked(commentId);
  }

  async toggleCommentLike(comment: Comment) {
      if (!comment.id || !this.videoId()) return;
      const liked = await this.fb.toggleLikeComment(comment.id, this.videoId()!);
      comment.likes = Math.max(0, (comment.likes || 0) + (liked ? 1 : -1));
  }

  async share() {
      const v = this.video();
      if (!v) return;
      try {
          if (typeof navigator !== 'undefined' && navigator.share) {
              await navigator.share({
                  title: v.title,
                  url: window.location.href
              });
          } else if (typeof navigator !== 'undefined' && navigator.clipboard) {
              await navigator.clipboard.writeText(window.location.href);
              this.showToast('Video link copied to clipboard!');
          }
      } catch {
          if (typeof navigator !== 'undefined' && navigator.clipboard) {
              await navigator.clipboard.writeText(window.location.href);
              this.showToast('Video link copied to clipboard!');
          }
      }
  }

  showToast(message: string) {
    this.toastMessage.set(message);
    setTimeout(() => this.toastMessage.set(null), 3500);
  }

  // --- Clean Player Custom Controls (postMessage) ---
  private sendPlayerCommand(command: string, args: any[] = []) {
    if (this.streamIframeRef?.nativeElement?.contentWindow) {
      this.streamIframeRef.nativeElement.contentWindow.postMessage(
        JSON.stringify({ event: 'command', func: command, args }),
        '*'
      );
    }
  }

  toggleCleanPlay() {
    this.loadingVideo.set(false);
    const paused = this.isPaused();
    const nextPaused = !paused;
    this.isPaused.set(nextPaused);
    this.sendPlayerCommand(nextPaused ? 'pauseVideo' : 'playVideo');
    if (!nextPaused) {
      if (this.isMuted()) {
        this.sendPlayerCommand('unMute');
        this.isMuted.set(false);
      }
      this.showControls.set(true);
      this.resetControlsTimeout();
    } else {
      this.showControls.set(true);
      if (this.controlsTimeout) {
        clearTimeout(this.controlsTimeout);
      }
    }
  }

  toggleCleanMute() {
    const muted = this.isMuted();
    this.isMuted.set(!muted);
    if (!muted) {
      this.sendPlayerCommand('mute');
    } else {
      this.sendPlayerCommand('unMute');
      this.sendPlayerCommand('setVolume', [this.volumeLevel() || 100]);
    }
  }

  onVolumeChange(event: Event) {
    const input = event.target as HTMLInputElement;
    const vol = parseInt(input.value, 10);
    this.volumeLevel.set(vol);
    if (vol === 0) {
      this.isMuted.set(true);
      this.sendPlayerCommand('mute');
    } else {
      if (this.isMuted()) {
        this.isMuted.set(false);
        this.sendPlayerCommand('unMute');
      }
      this.sendPlayerCommand('setVolume', [vol]);
    }
  }

  getQualityLabel(val: string): string {
    return this.qualityOptions.find(o => o.value === val)?.label || 'Auto';
  }

  toggleQualityMenu(event: Event) {
    event.stopPropagation();
    this.showQualityMenu.update(v => !v);
    this.showCaptionMenu.set(false);
    this.showSpeedMenu.set(false);
  }

  setQuality(quality: string) {
    this.selectedQuality.set(quality);
    this.showQualityMenu.set(false);
    this.sendPlayerCommand('setPlaybackQuality', [quality]);
    this.sendPlayerCommand('setPlaybackQualityRange', [quality, quality]);
    this.showToast(`Quality: ${this.getQualityLabel(quality)}`);
  }

  toggleCaptionMenu(event: Event) {
    event.stopPropagation();
    this.showCaptionMenu.update(v => !v);
    this.showQualityMenu.set(false);
    this.showSpeedMenu.set(false);
  }

  toggleCaptionsDirectly(event: Event) {
    event.stopPropagation();
    if (this.subtitleMode() !== 'off') {
      this.setSubtitleMode('off');
    } else if (this.subtitleService.subtitles().length > 0) {
      this.setSubtitleMode(this.subtitleService.captionSource() === 'uploaded' ? 'uploaded' : 'transcript');
    } else {
      this.setSubtitleMode('native-yt');
    }
  }

  async setSubtitleMode(mode: SubtitleMode) {
    this.subtitleMode.set(mode);
    this.showCaptionMenu.set(false);

    if (mode !== 'live' && this.voskService.isTabCapturing()) {
      this.voskService.stopTabAudioTranscription(true);
    }

    if (mode === 'off') {
      this.suppressNativeYtCaptions();
      this.showToast('Subtitles turned off');
      return;
    }

    if (mode === 'native-yt') {
      this.enableNativeYtCaptions(this.selectedCaption() || 'en');
      this.showToast('YouTube native captions enabled');
      return;
    }

    if (mode === 'transcript') {
      this.suppressNativeYtCaptions();
      const id = this.videoId();
      if (id && this.subtitleService.subtitles().length === 0) {
        const res = await this.subtitleService.loadRealSubtitles(id, this.selectedCaption() || 'en');
        if (res.languages.length > 0) {
          this.captionLanguages.set(res.languages);
        }
        if (res.cues.length === 0) {
          this.showToast('No transcript found — try Native CC or Live Tab-Audio');
        } else {
          this.showToast(`Loaded ${res.cues.length} real caption cues`);
        }
      }
      return;
    }

    if (mode === 'uploaded') {
      this.suppressNativeYtCaptions();
      if (this.subtitleService.subtitles().length === 0) {
        this.triggerSubtitleUpload();
      }
    }
  }

  async selectCaptionLanguage(langCode: string) {
    this.selectedCaption.set(langCode);
    this.showCaptionMenu.set(false);

    if (this.subtitleMode() === 'native-yt') {
      this.enableNativeYtCaptions(langCode);
      this.showToast(`YouTube CC: ${this.getCaptionLabel(langCode)}`);
      return;
    }

    const id = this.videoId();
    if (!id) return;
    this.subtitleMode.set('transcript');
    this.suppressNativeYtCaptions();
    const res = await this.subtitleService.loadRealSubtitles(id, langCode, true);
    if (res.languages.length > 0) {
      this.captionLanguages.set(res.languages);
    }
    if (res.cues.length > 0) {
      this.showToast(`Captions: ${this.getCaptionLabel(langCode)}`);
    } else {
      this.subtitleMode.set('native-yt');
      this.enableNativeYtCaptions(langCode);
      this.showToast(`Switched to YouTube native CC (${langCode.toUpperCase()})`);
    }
  }

  async startLiveTabCaptions() {
    const id = this.videoId() || 'live';
    this.suppressNativeYtCaptions();
    const started = await this.voskService.startTabAudioTranscription(id, () => this.currentTime());
    if (started) {
      this.subtitleMode.set('live');
      this.showCaptionMenu.set(false);
      this.showToast('Live tab-audio captions active');
    }
  }

  stopLiveTabCaptions() {
    this.voskService.stopTabAudioTranscription(true);
    if (this.subtitleMode() === 'live') {
      this.subtitleMode.set(this.subtitleService.subtitles().length > 0 ? 'transcript' : 'native-yt');
      this.syncIframeCaptionMode();
    }
    this.showToast('Live captions stopped');
  }

  triggerSubtitleUpload() {
    this.showCaptionMenu.set(false);
    this.subtitleFileInputRef?.nativeElement?.click();
  }

  async onSubtitleFileSelected(event: Event) {
    const input = event.target as HTMLInputElement;
    const file = input?.files?.[0];
    if (!file) return;

    try {
      const content = await file.text();
      const parsed = this.voskService.parseSubtitleFile(content);
      if (parsed.length === 0) {
        this.showToast('Could not read cues from that subtitle file.');
        return;
      }
      const id = this.videoId() || '';
      await this.subtitleService.setUploadedSubtitles(id, parsed, !!id);
      this.subtitleMode.set('uploaded');
      this.suppressNativeYtCaptions();
      this.showToast(`Loaded ${parsed.length} captions from ${file.name}`);
    } catch {
      this.showToast('Failed to read subtitle file.');
    } finally {
      input.value = '';
    }
  }

  private async loadRealCaptionsForVideo(id: string) {
    try {
      const res = await this.subtitleService.loadRealSubtitles(id, 'en');
      if (this.currentLoadId !== id) return;
      if (res.languages.length > 0) {
        this.captionLanguages.set(res.languages);
      }
      if (res.cues.length > 0) {
        this.subtitleMode.set('transcript');
        this.suppressNativeYtCaptions();
      } else {
        // Auto-fallback to YouTube's real native captions (never fabricated text)
        this.subtitleMode.set('native-yt');
        this.enableNativeYtCaptions(this.selectedCaption() || 'en');
      }
    } catch {
      if (this.currentLoadId === id) {
        this.subtitleMode.set('native-yt');
        this.enableNativeYtCaptions('en');
      }
    }
  }

  getCaptionLabel(code: string): string {
    const opt = this.captionLanguages().find(o => o.value === code);
    return opt ? opt.label : code.toUpperCase();
  }

  toggleSpeedMenu(event: Event) {
    event.stopPropagation();
    this.showSpeedMenu.update(v => !v);
    this.showQualityMenu.set(false);
    this.showCaptionMenu.set(false);
  }

  setSpeed(speed: number) {
    this.playbackSpeed.set(speed);
    this.showSpeedMenu.set(false);
    this.sendPlayerCommand('setPlaybackRate', [speed]);
    this.showToast(`Playback speed: ${speed}x`);
  }

  closeAllMenus() {
    this.showQualityMenu.set(false);
    this.showCaptionMenu.set(false);
    this.showSpeedMenu.set(false);
  }

  playNextVideo() {
    const next = this.displayedRecommendations()[0];
    if (next && next.id) {
      this.loadVideo(next.id);
    }
  }

  setPlaybackSpeed(speed: number) {
    this.playbackSpeed.set(speed);
    this.sendPlayerCommand('setPlaybackRate', [speed]);
  }

  seekTo(event: MouseEvent) {
    event.stopPropagation();
    const bar = event.currentTarget as HTMLElement;
    const rect = bar.getBoundingClientRect();
    const clickX = event.clientX - rect.left;
    const pct = Math.max(0, Math.min(1, clickX / rect.width));
    const total = this.totalDuration() || this.video()?.duration || 100;
    const targetTime = Math.round(pct * total);
    this.currentTime.set(targetTime);
    this.sendPlayerCommand('seekTo', [targetTime, true]);
    this.resetControlsTimeout();
  }

  handleScrubKeyDown(event: KeyboardEvent) {
    event.stopPropagation();
    if (event.key === 'ArrowRight' || event.key === 'ArrowUp') {
      event.preventDefault();
      const target = Math.min((this.totalDuration() || 100), this.currentTime() + 5);
      this.currentTime.set(target);
      this.sendPlayerCommand('seekTo', [target, true]);
      this.resetControlsTimeout();
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowDown') {
      event.preventDefault();
      const target = Math.max(0, this.currentTime() - 5);
      this.currentTime.set(target);
      this.sendPlayerCommand('seekTo', [target, true]);
      this.resetControlsTimeout();
    }
  }

  startInitialPlayback() {
    this.playerState.set(3);
    this.isPaused.set(false);
    this.sendPlayerCommand('playVideo', []);
    this.resetControlsTimeout();
  }

  onVideoSurfaceClick() {
    // If any open menu is shown, clicking closes menus
    if (this.showQualityMenu() || this.showCaptionMenu() || this.showSpeedMenu()) {
      this.closeAllMenus();
      return;
    }

    if (this.playerState() === 0) {
      this.currentTime.set(0);
      this.playerState.set(3);
      this.isPaused.set(false);
      this.sendPlayerCommand('seekTo', [0, true]);
      this.sendPlayerCommand('playVideo', []);
      this.resetControlsTimeout();
      return;
    }

    if (this.isPaused()) {
      // If paused, clicking resumes playback and controls will auto-hide like normal
      this.toggleCleanPlay();
      return;
    }

    // Video is currently PLAYING:
    if (!this.showControls()) {
      // 1st click: show UI while video continues playing!
      this.showControls.set(true);
      this.resetControlsTimeout();
    } else {
      // 2nd click: UI was already showing, so pause the video!
      this.toggleCleanPlay();
    }
  }

  resetControlsTimeout() {
    if (this.controlsTimeout) {
      clearTimeout(this.controlsTimeout);
    }
    if (!this.isPaused()) {
      this.controlsTimeout = setTimeout(() => {
        if (!this.showQualityMenu() && !this.showCaptionMenu() && !this.showSpeedMenu()) {
          this.showControls.set(false);
        }
      }, 3500);
    }
  }

  keepControlsAlive() {
    // Only resets timeout if controls are ALREADY open (never opens them from mouse movement)
    if (this.showControls()) {
      this.resetControlsTimeout();
    }
  }

  onMouseLeavePlayer() {
    if (!this.isPaused() && !this.showQualityMenu() && !this.showCaptionMenu() && !this.showSpeedMenu()) {
      this.showControls.set(false);
    }
  }

  formatTime(sec: number): string {
    if (!sec || isNaN(sec)) return '0:00';
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return `${m}:${s < 10 ? '0' : ''}${s}`;
  }

  toggleContainerFullscreen() {
    const container = this.playerContainerRef?.nativeElement;
    if (!container || typeof document === 'undefined') return;

    if (!document.fullscreenElement) {
      container.requestFullscreen().catch(err => {
        console.warn('Fullscreen request failed:', err);
      });
    } else {
      document.exitFullscreen().catch(err => {
        console.warn('Exit fullscreen failed:', err);
      });
    }
  }

  formatTimeDisplay(): string {
    const dur = this.video()?.duration;
    if (dur) {
      return this.formatDuration(dur);
    }
    return 'HD';
  }

  togglePlay(video: HTMLVideoElement) {
      if (video.paused) {
          video.play().catch(e => {
              console.warn("Play failed", e);
              this.isPaused.set(true);
          });
      } else {
          video.pause();
      }
  }

  unmute(event: Event) {
      event.stopPropagation();
      this.isMuted.set(false);
  }

  formatCompact(num: number) {
      if(!num) return '0';
      if (num >= 1000000) return (num / 1000000).toFixed(1) + 'M';
      if (num >= 1000) return (num / 1000).toFixed(1) + 'K';
      return num.toString();
  }

  formatDuration(seconds: number): string {
    if(!seconds) return '';
    const m = Math.floor(seconds / 60);
    const s = Math.floor(seconds % 60);
    return `${m}:${s < 10 ? '0' : ''}${s}`;
  }

  timeAgo(timestamp: number) {
      if(!timestamp) return '';
      try { return formatDistanceToNow(timestamp, { addSuffix: true }).replace('about ', ''); }
      catch { return 'recently'; }
  }
}
