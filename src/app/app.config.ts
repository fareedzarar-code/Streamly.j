import {
  ApplicationConfig,
  ErrorHandler,
  provideBrowserGlobalErrorListeners,
} from '@angular/core';
import {provideRouter} from '@angular/router';

import {routes} from './app.routes';

const CHUNK_ERROR_RE =
  /Failed to fetch dynamically imported module|Importing a module script failed|ChunkLoadError|Loading chunk [\w-]+ failed/i;

function tryRecoverChunkError(error: unknown): boolean {
  if (typeof window === 'undefined' || !window.sessionStorage) return false;
  const msg = error instanceof Error ? `${error.name}: ${error.message}` : String(error ?? '');
  if (!CHUNK_ERROR_RE.test(msg)) return false;

  try {
    const key = 'streamly_chunk_reload_at';
    const last = Number(sessionStorage.getItem(key) || '0');
    const now = Date.now();
    if (now - last > 15_000) {
      sessionStorage.setItem(key, String(now));
      window.location.reload();
      return true;
    }
  } catch {
    // ignore storage restriction
  }
  return false;
}

class ChunkRecoveryErrorHandler implements ErrorHandler {
  handleError(error: unknown): void {
    if (tryRecoverChunkError(error)) {
      return;
    }
    console.error(error);
  }
}

if (typeof window !== 'undefined') {
  window.addEventListener('unhandledrejection', (event) => {
    if (tryRecoverChunkError(event.reason)) {
      event.preventDefault();
    }
  });
}

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(routes),
    {provide: ErrorHandler, useClass: ChunkRecoveryErrorHandler},
  ],
};
