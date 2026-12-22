/* eslint-disable @typescript-eslint/no-explicit-any */
import { Component, inject, signal, ElementRef, ViewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router, RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { MatIconModule } from '@angular/material/icon';
import { FirebaseService } from './firebase.service';
import { YoutubeAuthService } from './youtube-auth.service';

@Component({
  selector: 'app-upload',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, MatIconModule],
  template: `
    <div class="p-4 sm:p-6 md:p-8 max-w-6xl mx-auto w-full flex flex-col gap-7 text-text-main pb-24 animate-page-in">

      <!-- Studio Header -->
      <div class="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-6 border-b border-white/[0.08]">
        <div>
          <p class="text-xs font-medium text-blue-400 mb-1.5">Creator Studio</p>
          <h1 class="text-2xl sm:text-3xl font-bold tracking-tight text-white">
            Publish a video
          </h1>
          <p class="text-sm text-text-muted mt-1 max-w-lg">
            Upload straight to your connected YouTube channel or save a private copy in this browser.
          </p>
        </div>

        <div class="flex flex-col items-start md:items-end gap-3 shrink-0">
          <!-- Segmented Destination Switcher -->
          <div class="inline-flex items-center gap-1 p-1 bg-[#13161b] border border-white/[0.1] rounded-xl">
            <button type="button"
                    (click)="destination.set('youtube')"
                    class="px-3.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer press-scale whitespace-nowrap"
                    [ngClass]="destination() === 'youtube' ? 'brand-gradient-bg text-white shadow-sm' : 'text-text-muted hover:text-white'">
              <mat-icon class="!w-4 !h-4 !text-[16px]">public</mat-icon>
              <span>YouTube</span>
            </button>
            <button type="button"
                    (click)="destination.set('local')"
                    class="px-3.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer press-scale whitespace-nowrap"
                    [ngClass]="destination() === 'local' ? 'bg-white/14 text-white shadow-sm' : 'text-text-muted hover:text-white'">
              <mat-icon class="!w-4 !h-4 !text-[16px]">computer</mat-icon>
              <span>Local Only</span>
            </button>
          </div>

          @if (destination() === 'youtube' && ytAuth.isConnected()) {
            <div class="flex items-center gap-2 text-xs text-text-muted">
              <img [src]="ytAuth.ytChannel()?.avatar || ytAuth.user()?.photoURL || ''"
                   referrerPolicy="no-referrer"
                   alt="Connected channel"
                   class="w-5 h-5 rounded-md object-cover bg-bg-tertiary ring-1 ring-white/10">
              <span class="font-medium text-white/90">{{ ytAuth.ytChannel()?.title || ytAuth.user()?.displayName || 'Connected' }}</span>
              <span class="opacity-40">&middot;</span>
              <span [ngClass]="ytAuth.isVerifyingChannel() ? 'text-text-muted' : (ytAuth.connectionWarning() || !ytAuth.hasUploadPermission() ? 'text-amber-400' : 'text-emerald-400')">
                {{ ytAuth.isVerifyingChannel() ? 'Checking channel' : (ytAuth.connectionWarning() || !ytAuth.hasUploadPermission() ? 'Permission needed' : 'Ready to upload') }}
              </span>
            </div>
          }
        </div>
      </div>

      <!-- Subtle 3-Step Workflow Rail -->
      @if (!uploadResult()) {
        <div class="flex items-center gap-3 sm:gap-6 text-xs overflow-x-auto no-scrollbar">
          <div class="flex items-center gap-2 shrink-0" [ngClass]="selectedVideoFile ? 'text-emerald-400' : 'text-blue-300'">
            <span class="w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold border"
                  [ngClass]="selectedVideoFile ? 'bg-emerald-500/15 border-emerald-400/50 text-emerald-300' : 'bg-blue-500/15 border-blue-400/60 text-blue-200'">
              @if (selectedVideoFile) {
                <mat-icon class="!w-3 !h-3 !text-[13px]">check</mat-icon>
              } @else {
                1
              }
            </span>
            <span class="font-semibold">Select media</span>
          </div>
          <div class="h-px flex-1 bg-white/[0.08] min-w-[20px]"></div>
          <div class="flex items-center gap-2 shrink-0" [ngClass]="title.trim() ? 'text-emerald-400' : (selectedVideoFile ? 'text-blue-300' : 'text-text-muted')">
            <span class="w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold border"
                  [ngClass]="title.trim() ? 'bg-emerald-500/15 border-emerald-400/50 text-emerald-300' : (selectedVideoFile ? 'bg-blue-500/15 border-blue-400/60 text-blue-200' : 'border-white/15 text-text-muted')">
              @if (title.trim()) {
                <mat-icon class="!w-3 !h-3 !text-[13px]">check</mat-icon>
              } @else {
                2
              }
            </span>
            <span class="font-semibold">Details &amp; thumbnail</span>
          </div>
          <div class="h-px flex-1 bg-white/[0.08] min-w-[20px]"></div>
          <div class="flex items-center gap-2 shrink-0" [ngClass]="isSubmitting() ? 'text-blue-300' : 'text-text-muted'">
            <span class="w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold border"
                  [ngClass]="isSubmitting() ? 'bg-blue-500/15 border-blue-400/60 text-blue-200' : 'border-white/15 text-text-muted'">
              3
            </span>
            <span class="font-semibold">Publish</span>
          </div>
        </div>
      }

      <!-- Success State -->
      @if (uploadResult()) {
        <div class="bg-[#13161b] border border-emerald-500/30 rounded-3xl p-8 sm:p-12 flex flex-col items-center text-center gap-4 animate-modal-in">
          <div class="w-16 h-16 rounded-2xl bg-emerald-500/12 border border-emerald-400/30 flex items-center justify-center text-emerald-400">
            <mat-icon class="!w-8 !h-8 !text-[34px]">check_circle</mat-icon>
          </div>
          <h2 class="text-2xl font-bold text-white">
            {{ uploadResult()!.isYouTube ? 'Published to YouTube' : 'Saved to this browser' }}
          </h2>
          <p class="text-sm text-text-muted max-w-md leading-relaxed">
            {{ uploadResult()!.isYouTube
              ? 'Your video is now processing on YouTube. HD playback and auto-captions will appear shortly.'
              : 'Your video is stored privately on this device for instant offline playback.' }}
          </p>
          @if (uploadResult()!.warning) {
            <p class="text-xs text-amber-200 bg-amber-950/40 border border-amber-500/30 px-4 py-2 rounded-xl">
              {{ uploadResult()!.warning }}
            </p>
          }
          <div class="flex flex-wrap items-center justify-center gap-3 mt-3">
            <a [routerLink]="['/watch', uploadResult()!.id]"
               class="px-6 py-2.5 rounded-xl brand-gradient-bg text-white text-sm font-bold press-scale hover:brightness-110 flex items-center gap-1.5 shadow-[0_6px_20px_rgba(37,99,235,0.28)]">
              <mat-icon class="!w-4 !h-4 !text-[18px]">play_arrow</mat-icon>
              <span>Watch on Streamly</span>
            </a>
            @if (uploadResult()!.youtubeUrl) {
              <a [href]="uploadResult()!.youtubeUrl"
                 target="_blank"
                 rel="noopener noreferrer"
                 class="px-5 py-2.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.1] text-white text-sm font-semibold press-scale flex items-center gap-1.5">
                <mat-icon class="!w-4 !h-4 !text-[18px]">open_in_new</mat-icon>
                <span>Open on YouTube</span>
              </a>
            }
            <button type="button"
                    (click)="resetForm()"
                    class="px-5 py-2.5 rounded-xl border border-white/[0.1] hover:bg-white/[0.06] text-text-muted hover:text-white text-sm font-semibold cursor-pointer press-scale">
              Upload another
            </button>
          </div>
        </div>
      } @else {
        <!-- Connection / Permission Notice -->
        @if (destination() === 'youtube' && !ytAuth.isConnected()) {
          <div class="bg-[#13161b] border border-blue-400/25 rounded-2xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 animate-panel-in">
            <div class="flex items-start gap-3">
              <mat-icon class="!w-5 !h-5 !text-[22px] text-blue-400 shrink-0 mt-0.5">account_circle</mat-icon>
              <div class="flex flex-col gap-1">
                <h2 class="font-semibold text-base text-white">
                  {{ ytAuth.sessionPaused() ? 'Resume your YouTube session' : 'Connect Google to upload' }}
                </h2>
                <p class="text-xs text-text-muted max-w-lg leading-relaxed">
                  @if (ytAuth.sessionPaused()) {
                    Signed in as <strong class="text-white">{{ ytAuth.user()?.email }}</strong>. Refresh your token in one click without re-entering your email.
                  } @else {
                    Sign in with Google to publish straight to YouTube. Your watch history stays private on this device.
                  }
                </p>
                @if (ytAuth.authError()) {
                  <p class="text-xs text-red-400 mt-1">{{ ytAuth.authError() }}</p>
                }
              </div>
            </div>
            <button type="button"
                    (click)="ytAuth.signInWithGoogle()"
                    [disabled]="ytAuth.isSigningIn()"
                    class="h-11 px-5 rounded-xl bg-white hover:bg-zinc-100 disabled:opacity-60 text-[#18181b] font-bold text-sm flex items-center justify-center gap-2.5 shadow-md cursor-pointer press-scale shrink-0">
              <svg viewBox="0 0 48 48" class="w-4 h-4 shrink-0" aria-hidden="true">
                <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"></path>
                <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"></path>
                <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"></path>
                <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"></path>
              </svg>
              <span>{{ ytAuth.isSigningIn() ? 'Connecting...' : (ytAuth.sessionPaused() ? 'Resume Session' : 'Sign in with Google') }}</span>
            </button>
          </div>
        } @else if (destination() === 'youtube' && !ytAuth.isVerifyingChannel() && (ytAuth.connectionWarning() || !ytAuth.hasUploadPermission())) {
          <div class="bg-amber-950/30 border border-amber-500/35 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 animate-panel-in">
            <div class="flex items-start gap-3">
              <mat-icon class="!w-5 !h-5 !text-[20px] text-amber-400 shrink-0 mt-0.5">warning</mat-icon>
              <div class="flex flex-col gap-1">
                <h2 class="font-semibold text-sm text-amber-200">Upload permission needed</h2>
                <p class="text-xs text-amber-100/80 leading-relaxed max-w-xl">
                  {{ ytAuth.connectionWarning() || 'Make sure your Google account has a YouTube channel and all YouTube permission boxes are checked.' }}
                </p>
              </div>
            </div>
            <button type="button"
                    (click)="reconnectYouTube()"
                    [disabled]="ytAuth.isSigningIn()"
                    class="h-10 px-4 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-60 text-[#0b0d10] font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer press-scale shrink-0">
              <mat-icon class="!w-4 !h-4 !text-[16px]">refresh</mat-icon>
              <span>{{ ytAuth.isSigningIn() ? 'Connecting...' : 'Grant Permissions' }}</span>
            </button>
          </div>
        }

        <!-- Main Studio 2-Column Workspace -->
        <div class="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">

          <!-- Left Column: Media & Details -->
          <div class="lg:col-span-7 flex flex-col gap-6">

            <!-- Drag & Drop Video Zone -->
            <div class="flex flex-col gap-2">
              <span class="text-xs font-semibold text-text-muted">Video file</span>
              <div (dragover)="onDragOver($event)"
                   (dragleave)="isDragging.set(false)"
                   (drop)="onDropVideo($event)"
                   (click)="videoInput.click()"
                   (keydown.enter)="videoInput.click()"
                   tabindex="0"
                   role="button"
                   class="group relative border border-dashed rounded-2xl p-7 text-center cursor-pointer transition-all duration-200 flex flex-col items-center gap-2.5 overflow-hidden"
                   [ngClass]="isDragging()
                     ? 'border-blue-400 bg-blue-500/10 scale-[1.01]'
                     : (selectedVideoFile
                         ? 'border-emerald-400/45 bg-[#13161b] hover:border-emerald-400/70'
                         : 'border-white/[0.16] bg-[#13161b] hover:border-blue-400/50 hover:bg-[#171b22]')">
                <input #videoInput type="file" accept="video/*" (change)="onVideoSelected($event)" class="hidden">
                <div class="w-12 h-12 rounded-2xl flex items-center justify-center transition-transform duration-200 group-hover:scale-105"
                     [ngClass]="selectedVideoFile ? 'bg-emerald-500/15 text-emerald-400' : 'bg-blue-500/14 text-blue-300'">
                  <mat-icon class="!w-7 !h-7 !text-[28px]">
                    {{ selectedVideoFile ? 'video_file' : 'cloud_upload' }}
                  </mat-icon>
                </div>
                @if (selectedVideoFile) {
                  <span class="text-sm font-semibold text-white truncate max-w-full px-4">{{ selectedVideoFile.name }}</span>
                  <div class="flex items-center gap-2 text-xs text-text-muted tabular-nums">
                    <span>{{ formatFileSize(selectedVideoFile.size) }}</span>
                    <span class="opacity-40">&middot;</span>
                    <span>{{ selectedVideoFile.type || 'Video' }}</span>
                    <span class="opacity-40">&middot;</span>
                    <span class="text-blue-300 font-medium">Click to replace</span>
                  </div>
                } @else {
                  <span class="text-sm font-semibold text-white">Drop a video file here, or click to browse</span>
                  <span class="text-xs text-text-muted">Supports MP4, MOV, WebM, and MKV</span>
                }
              </div>
            </div>

            <!-- Title -->
            <div class="flex flex-col gap-1.5">
              <div class="flex justify-between items-center">
                <label for="titleInput" class="text-xs font-semibold text-text-muted">Title</label>
                <span class="text-[11px] text-text-muted tabular-nums font-mono">{{ title.length }}/100</span>
              </div>
              <input id="titleInput" [(ngModel)]="title" maxlength="100" type="text"
                     class="bg-[#13161b] text-white border border-white/[0.1] rounded-xl outline-none px-4 py-3 text-sm focus:border-blue-400/60 focus:bg-[#171b22] transition w-full"
                     placeholder="Give your video a clear, memorable title">
            </div>

            <!-- Description -->
            <div class="flex flex-col gap-1.5">
              <div class="flex justify-between items-center">
                <label for="descInput" class="text-xs font-semibold text-text-muted">Description</label>
                <span class="text-[11px] text-text-muted tabular-nums font-mono">{{ description.length }}/5000</span>
              </div>
              <textarea id="descInput" [(ngModel)]="description" maxlength="5000" rows="4"
                        class="bg-[#13161b] text-white border border-white/[0.1] rounded-xl outline-none px-4 py-3 text-sm focus:border-blue-400/60 focus:bg-[#171b22] transition w-full resize-none leading-relaxed"
                        placeholder="Share context, links, or chapters for your viewers..."></textarea>
            </div>

            <!-- Custom Thumbnail Picker -->
            <div class="flex flex-col gap-2 pt-2 border-t border-white/[0.07]">
              <span class="text-xs font-semibold text-text-muted">Custom thumbnail</span>
              <div class="flex items-center gap-4">
                <button type="button" (click)="thumbInput.click()"
                        class="w-36 aspect-video rounded-xl border border-dashed border-white/[0.18] hover:border-blue-400/60 bg-[#13161b] overflow-hidden flex flex-col items-center justify-center gap-1 cursor-pointer press-scale shrink-0 group">
                  @if (thumbnailPreviewUrl) {
                    <img [src]="thumbnailPreviewUrl" alt="Selected thumbnail" class="w-full h-full object-cover">
                  } @else {
                    <mat-icon class="!w-5 !h-5 !text-[20px] text-text-muted group-hover:text-blue-300 transition">add_photo_alternate</mat-icon>
                    <span class="text-[11px] text-text-muted group-hover:text-white transition">Upload image</span>
                  }
                </button>
                <input #thumbInput type="file" accept="image/jpeg,image/png,image/webp" (change)="onThumbnailSelected($event)" class="hidden">
                <div class="flex flex-col gap-1 min-w-0">
                  <p class="text-xs font-medium text-white truncate">
                    {{ selectedThumbnailFile ? selectedThumbnailFile.name : 'Optional 16:9 cover image' }}
                  </p>
                  <p class="text-[11px] text-text-muted leading-relaxed">
                    JPG, PNG, or WebP. If skipped, YouTube or your browser will pick a frame automatically.
                  </p>
                  @if (selectedThumbnailFile) {
                    <button type="button" (click)="clearThumbnail()" class="w-fit text-[11px] text-red-400 hover:text-red-300 font-medium cursor-pointer mt-0.5">
                      Remove thumbnail
                    </button>
                  }
                </div>
              </div>
            </div>

            <!-- YouTube Publishing Options -->
            @if (destination() === 'youtube') {
              <div class="flex flex-col gap-5 pt-4 border-t border-white/[0.07] animate-panel-in">
                <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div class="flex flex-col gap-1.5">
                    <label for="privacySelect" class="text-xs font-semibold text-text-muted">Visibility</label>
                    <select id="privacySelect" [(ngModel)]="privacyStatus"
                            class="bg-[#13161b] text-white border border-white/[0.1] rounded-xl px-3.5 py-2.5 text-sm outline-none focus:border-blue-400/60 transition">
                      <option value="public">Public — anyone can watch</option>
                      <option value="unlisted">Unlisted — link only</option>
                      <option value="private">Private — only you</option>
                    </select>
                  </div>

                  <div class="flex flex-col gap-1.5">
                    <label for="catSelect" class="text-xs font-semibold text-text-muted">Category</label>
                    <select id="catSelect" [(ngModel)]="categoryId"
                            class="bg-[#13161b] text-white border border-white/[0.1] rounded-xl px-3.5 py-2.5 text-sm outline-none focus:border-blue-400/60 transition">
                      @for (cat of categories; track cat.id) {
                        <option [value]="cat.id">{{ cat.name }}</option>
                      }
                    </select>
                  </div>
                </div>

                <!-- Interactive Tag Builder -->
                <div class="flex flex-col gap-2">
                  <label for="tagEntryInput" class="text-xs font-semibold text-text-muted">Tags (press Enter or comma)</label>
                  <div class="bg-[#13161b] border border-white/[0.1] focus-within:border-blue-400/60 rounded-xl px-3 py-2 flex flex-wrap items-center gap-2 transition">
                    @for (tag of tagList(); track tag) {
                      <span class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/[0.08] text-xs font-medium text-white animate-soft-in">
                        <span>{{ tag }}</span>
                        <button type="button" (click)="removeTag(tag)" aria-label="Remove tag" class="text-text-muted hover:text-blue-300 cursor-pointer flex items-center">
                          <mat-icon class="!w-3.5 !h-3.5 !text-[14px]">close</mat-icon>
                        </button>
                      </span>
                    }
                    <input id="tagEntryInput"
                           type="text"
                           [(ngModel)]="tagDraft"
                           (keydown)="onTagKeydown($event)"
                           (blur)="commitTagDraft()"
                           placeholder="Add tags like gaming, tutorial..."
                           class="flex-1 min-w-[140px] bg-transparent outline-none text-sm text-white placeholder:text-text-muted/65 py-1">
                  </div>
                </div>

                <label class="flex items-center gap-2.5 text-xs text-text-muted cursor-pointer select-none w-fit">
                  <input type="checkbox" [(ngModel)]="madeForKids" class="accent-blue-500 w-4 h-4 rounded">
                  <span>Made for kids (COPPA audience setting)</span>
                </label>
              </div>
            }
          </div>

          <!-- Right Column: Live Preview & Publish Card -->
          <div class="lg:col-span-5 flex flex-col gap-5 lg:sticky lg:top-6">
            <div class="bg-[#13161b] border border-white/[0.09] rounded-2xl p-5 flex flex-col gap-5">
              <!-- Live Video Preview -->
              <div class="flex flex-col gap-2">
                <div class="flex items-center justify-between text-xs">
                  <span class="font-semibold text-text-muted">Video preview</span>
                  @if (selectedVideoFile) {
                    <span class="text-emerald-400 font-medium">Loaded</span>
                  }
                </div>
                <div class="w-full aspect-video bg-[#0b0d10] rounded-xl overflow-hidden ring-1 ring-white/[0.08] flex items-center justify-center relative">
                  @if (videoPreviewUrl) {
                    <video #videoPreview [src]="videoPreviewUrl" class="w-full h-full object-contain pointer-events-auto" controls></video>
                  } @else {
                    <div class="flex flex-col items-center gap-2 text-text-muted/45">
                      <mat-icon class="!w-10 !h-10 !text-[40px]">movie</mat-icon>
                      <span class="text-xs">Select a video to preview</span>
                    </div>
                  }
                </div>
              </div>

              <!-- Live Feed Card Mockup -->
              <div class="flex flex-col gap-2 pt-4 border-t border-white/[0.08]">
                <span class="text-xs font-semibold text-text-muted">How it appears on Streamly</span>
                <div class="flex flex-col gap-2.5">
                  <div class="relative w-full aspect-video rounded-xl overflow-hidden bg-[#1b1f27] ring-1 ring-white/[0.07]">
                    @if (thumbnailPreviewUrl) {
                      <img [src]="thumbnailPreviewUrl" alt="Card preview thumbnail" class="w-full h-full object-cover">
                    } @else {
                      <div class="w-full h-full flex items-center justify-center text-text-muted/40 text-xs">
                        Auto-selected thumbnail
                      </div>
                    }
                    <div class="absolute bottom-2 right-2 bg-black/80 px-1.5 py-0.5 rounded text-[10px] font-mono font-semibold text-white tabular-nums uppercase">
                      {{ destination() === 'youtube' ? privacyStatus : 'LOCAL' }}
                    </div>
                  </div>
                  <div class="flex gap-2.5 items-start">
                    <img [src]="ytAuth.ytChannel()?.avatar || ytAuth.user()?.photoURL || fb.userProfile()?.photoURL || 'https://api.dicebear.com/7.x/bottts/svg?seed=creator'"
                         referrerPolicy="no-referrer"
                         alt=""
                         class="w-8 h-8 rounded-full object-cover bg-bg-tertiary shrink-0">
                    <div class="min-w-0">
                      <p class="text-sm font-semibold text-white leading-snug line-clamp-2">
                        {{ title.trim() || 'Your video title will appear here' }}
                      </p>
                      <p class="text-[11px] text-text-muted mt-0.5">
                        {{ ytAuth.ytChannel()?.title || fb.userProfile()?.displayName || 'Your Channel' }} &middot; Just now
                      </p>
                    </div>
                  </div>
                </div>
              </div>

              <!-- Progress -->
              @if (isSubmitting()) {
                <div class="flex flex-col gap-2 pt-3 border-t border-white/[0.08] animate-panel-in">
                  <div class="flex justify-between text-xs font-semibold text-white">
                    <span>{{ destination() === 'youtube' ? 'Uploading to YouTube...' : 'Saving locally...' }}</span>
                    <span class="tabular-nums font-mono text-blue-300">{{ uploadProgress() | number:'1.0-0' }}%</span>
                  </div>
                  <div class="w-full bg-white/[0.08] rounded-full h-2 overflow-hidden">
                    <div class="animate-progress-shimmer h-full rounded-full transition-all duration-300" [style.width.%]="uploadProgress()"></div>
                  </div>
                  @if (progressBytesLabel()) {
                    <span class="text-[11px] text-text-muted tabular-nums font-mono">{{ progressBytesLabel() }}</span>
                  }
                </div>
              }

              @if (uploadError()) {
                <div class="p-3 bg-red-950/50 border border-red-500/35 text-red-200 text-xs rounded-xl leading-snug">
                  {{ uploadError() }}
                </div>
              }

              <!-- Publish Button -->
              <div class="pt-3 border-t border-white/[0.08]">
                <button type="button"
                        [disabled]="isSubmitting() || !title.trim() || !selectedVideoFile || (destination() === 'youtube' && !ytAuth.isConnected())"
                        (click)="onSubmitClick()"
                        class="w-full py-3 rounded-xl brand-gradient-bg text-white hover:brightness-110 disabled:opacity-35 disabled:cursor-not-allowed font-bold text-sm press-scale flex items-center justify-center gap-2 cursor-pointer shadow-[0_8px_24px_rgba(37,99,235,0.28)]">
                  @if (isSubmitting()) {
                    <mat-icon class="!w-4 !h-4 !text-[18px] animate-spin">sync</mat-icon>
                    <span>Uploading...</span>
                  } @else {
                    <mat-icon class="!w-5 !h-5 !text-[20px]">{{ destination() === 'youtube' ? 'cloud_upload' : 'save' }}</mat-icon>
                    <span>{{ destination() === 'youtube' ? 'Publish to YouTube' : 'Save Locally' }}</span>
                  }
                </button>
              </div>
            </div>
          </div>
        </div>
      }

      <!-- Confirmation Modal before live YouTube upload -->
      @if (showConfirmUpload()) {
        <div class="fixed inset-0 bg-black/78 backdrop-blur-md flex items-center justify-center z-50 p-4 animate-modal-backdrop"
             role="dialog" aria-modal="true" aria-label="Confirm YouTube upload"
             (click)="showConfirmUpload.set(false)"
             (keydown.escape)="showConfirmUpload.set(false)"
             tabindex="0">
          <div class="bg-[#13161b] border border-white/[0.1] rounded-3xl max-w-md w-full p-6 flex flex-col gap-4 shadow-2xl animate-modal-in"
               (click)="$event.stopPropagation()" (keydown)="$event.stopPropagation()" tabindex="0">
            <h3 class="text-lg font-bold text-white">Ready to publish on YouTube?</h3>
            <p class="text-sm text-text-muted leading-relaxed">
              Publishing <strong class="text-white">"{{ title.trim() }}"</strong> to
              <strong class="text-white">{{ ytAuth.ytChannel()?.title || 'your YouTube channel' }}</strong>
              as <strong class="text-blue-300 uppercase">{{ privacyStatus }}</strong>.
            </p>
            <div class="flex justify-end gap-2 mt-2">
              <button type="button" (click)="showConfirmUpload.set(false)" class="px-4 py-2 rounded-xl bg-white/[0.06] text-white text-xs font-semibold cursor-pointer hover:bg-white/[0.12] press-scale">Cancel</button>
              <button type="button" (click)="confirmAndUpload()" class="px-5 py-2 rounded-xl brand-gradient-bg hover:brightness-110 text-white text-xs font-bold cursor-pointer press-scale">Confirm publish</button>
            </div>
          </div>
        </div>
      }
    </div>
  `
})
export class UploadComponent {
  fb = inject(FirebaseService);
  ytAuth = inject(YoutubeAuthService);
  router = inject(Router);

  destination = signal<'youtube' | 'local'>('youtube');
  isDragging = signal(false);

  title = '';
  description = '';
  tagDraft = '';
  tagList = signal<string[]>([]);
  privacyStatus: 'public' | 'unlisted' | 'private' = 'unlisted';
  categoryId = '22';
  madeForKids = false;

  categories = [
    { id: '22', name: 'People & Blogs' },
    { id: '20', name: 'Gaming' },
    { id: '24', name: 'Entertainment' },
    { id: '28', name: 'Science & Technology' },
    { id: '27', name: 'Education' },
    { id: '10', name: 'Music' },
    { id: '23', name: 'Comedy' },
    { id: '17', name: 'Sports' },
    { id: '26', name: 'Howto & Style' },
    { id: '25', name: 'News & Politics' },
  ];

  selectedVideoFile: File | null = null;
  videoPreviewUrl: string | null = null;

  selectedThumbnailFile: File | null = null;
  thumbnailPreviewUrl: string | null = null;

  isSubmitting = signal(false);
  uploadProgress = signal(0);
  progressBytesLabel = signal('');
  uploadError = signal<string | null>(null);
  showConfirmUpload = signal(false);
  uploadResult = signal<{ id: string; isYouTube: boolean; youtubeUrl?: string; warning?: string } | null>(null);

  @ViewChild('videoPreview') videoPreview?: ElementRef<HTMLVideoElement>;

  onTagKeydown(event: KeyboardEvent) {
    if (event.key === 'Enter' || event.key === ',') {
      event.preventDefault();
      this.commitTagDraft();
    } else if (event.key === 'Backspace' && !this.tagDraft && this.tagList().length > 0) {
      this.tagList.update(list => list.slice(0, -1));
    }
  }

  commitTagDraft() {
    const pieces = this.tagDraft
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);
    if (pieces.length === 0) return;
    this.tagList.update((curr) => {
      const merged = [...curr];
      for (const p of pieces) {
        if (!merged.includes(p) && merged.length < 25) merged.push(p);
      }
      return merged;
    });
    this.tagDraft = '';
  }

  removeTag(tag: string) {
    this.tagList.update(list => list.filter(t => t !== tag));
  }

  onDragOver(ev: DragEvent) {
    ev.preventDefault();
    this.isDragging.set(true);
  }

  onDropVideo(ev: DragEvent) {
    ev.preventDefault();
    this.isDragging.set(false);
    const file = ev.dataTransfer?.files?.[0];
    if (file && file.type.startsWith('video/')) {
      this.assignVideoFile(file);
    }
  }

  onVideoSelected(event: Event) {
    const file = (event.target as HTMLInputElement).files?.[0];
    if (file) this.assignVideoFile(file);
  }

  private assignVideoFile(file: File) {
    this.selectedVideoFile = file;
    if (this.videoPreviewUrl) URL.revokeObjectURL(this.videoPreviewUrl);
    this.videoPreviewUrl = URL.createObjectURL(file);
    if (!this.title.trim()) {
      this.title = file.name.replace(/\.[^/.]+$/, '').replace(/[_-]+/g, ' ').slice(0, 100);
    }
  }

  onThumbnailSelected(event: Event) {
    const file = (event.target as HTMLInputElement).files?.[0];
    if (file) {
      this.selectedThumbnailFile = file;
      if (this.thumbnailPreviewUrl) URL.revokeObjectURL(this.thumbnailPreviewUrl);
      this.thumbnailPreviewUrl = URL.createObjectURL(file);
    }
  }

  clearThumbnail() {
    this.selectedThumbnailFile = null;
    if (this.thumbnailPreviewUrl) URL.revokeObjectURL(this.thumbnailPreviewUrl);
    this.thumbnailPreviewUrl = null;
  }

  private captureThumbnail(): string | null {
    if (this.selectedThumbnailFile || !this.videoPreview?.nativeElement) return null;
    const video = this.videoPreview.nativeElement;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth || 640;
    canvas.height = video.videoHeight || 360;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.82);
  }

  onSubmitClick() {
    this.commitTagDraft();
    if (!this.title.trim() || !this.selectedVideoFile) return;
    if (this.destination() === 'youtube') {
      this.showConfirmUpload.set(true);
    } else {
      this.uploadLocal();
    }
  }

  async confirmAndUpload() {
    this.showConfirmUpload.set(false);
    await this.uploadToYouTube();
  }

  private async uploadToYouTube() {
    if (!this.selectedVideoFile) return;
    this.isSubmitting.set(true);
    this.uploadError.set(null);
    this.uploadProgress.set(0);
    this.progressBytesLabel.set('');

    try {
      const res = await this.ytAuth.uploadVideoToYouTube(
        {
          file: this.selectedVideoFile,
          title: this.title,
          description: this.description,
          tags: this.tagList(),
          privacyStatus: this.privacyStatus,
          categoryId: this.categoryId,
          madeForKids: this.madeForKids,
          thumbnailFile: this.selectedThumbnailFile,
        },
        (pct, loaded, total) => {
          this.uploadProgress.set(pct);
          this.progressBytesLabel.set(`${this.formatFileSize(loaded)} / ${this.formatFileSize(total)}`);
        }
      );

      this.uploadResult.set({
        id: res.videoId,
        isYouTube: true,
        youtubeUrl: res.url,
        warning: res.thumbnailWarning,
      });
    } catch (e: any) {
      this.uploadError.set(e?.message || 'Upload to YouTube failed.');
    } finally {
      this.isSubmitting.set(false);
    }
  }

  async reconnectYouTube() {
    await this.ytAuth.signInWithGoogle({ forceConsent: true });
  }

  private async uploadLocal() {
    if (!this.selectedVideoFile) return;
    this.isSubmitting.set(true);
    this.uploadError.set(null);
    this.uploadProgress.set(0);

    try {
      const videoUrl = await this.fb.uploadFile(this.selectedVideoFile, 'videos', (p) => {
        this.uploadProgress.set(p * 0.8);
      });

      let thumbnailUrl = '';
      if (this.selectedThumbnailFile) {
        thumbnailUrl = await this.fb.uploadFile(this.selectedThumbnailFile, 'thumbnails', (p) => {
          this.uploadProgress.set(80 + p * 0.15);
        });
      } else {
        const captured = this.captureThumbnail();
        if (captured) thumbnailUrl = captured;
      }

      const duration = this.videoPreview?.nativeElement?.duration || 0;
      const id = await this.fb.createVideo(this.title.trim(), this.description.trim(), videoUrl, thumbnailUrl, duration);
      this.uploadProgress.set(100);
      this.uploadResult.set({ id, isYouTube: false });
    } catch (e: any) {
      this.uploadError.set(e?.message || 'Local save failed.');
    } finally {
      this.isSubmitting.set(false);
    }
  }

  resetForm() {
    this.uploadResult.set(null);
    this.title = '';
    this.description = '';
    this.tagDraft = '';
    this.tagList.set([]);
    this.selectedVideoFile = null;
    this.selectedThumbnailFile = null;
    if (this.videoPreviewUrl) URL.revokeObjectURL(this.videoPreviewUrl);
    if (this.thumbnailPreviewUrl) URL.revokeObjectURL(this.thumbnailPreviewUrl);
    this.videoPreviewUrl = null;
    this.thumbnailPreviewUrl = null;
    this.uploadProgress.set(0);
    this.progressBytesLabel.set('');
    this.uploadError.set(null);
  }

  formatFileSize(bytes: number): string {
    if (!bytes) return '0 B';
    if (bytes >= 1024 * 1024 * 1024) return (bytes / (1024 * 1024 * 1024)).toFixed(2) + ' GB';
    if (bytes >= 1024 * 1024) return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
    return Math.round(bytes / 1024) + ' KB';
  }
}
