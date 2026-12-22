/* eslint-disable @typescript-eslint/no-explicit-any */
import {
  AngularNodeAppEngine,
  createNodeRequestHandler,
  isMainModule,
  writeResponseToNodeResponse,
} from '@angular/ssr/node';
import express from 'express';
import {join} from 'node:path';
import {spawn} from 'node:child_process';
import {YoutubeTranscript} from 'youtube-transcript';

const browserDistFolder = join(import.meta.dirname, '../browser');

const app = express();
const angularApp = new AngularNodeAppEngine({
  allowedHosts: [
    'localhost',
    '127.0.0.1',
    '*.run.app',
    'ais-dev-yqynbi6llbpn7bnlxkifih-648135667850.asia-east1.run.app',
    'ais-pre-yqynbi6llbpn7bnlxkifih-648135667850.asia-east1.run.app',
  ],
});

app.use(express.json());

const YT_HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
  'Accept-Language': 'en-US,en;q=0.9',
};

interface CachedChannelMeta {
  photo: string;
  subs: number;
  handle?: string;
  ts: number;
}
const channelAvatarCache = new Map<string, CachedChannelMeta>();
const CHANNEL_CACHE_TTL = 1000 * 60 * 60; // 1 hour

function isValidChannelId(id: string): boolean {
  return /^UC[a-zA-Z0-9_-]{20,28}$/.test(id) || /^@[a-zA-Z0-9._-]{2,40}$/.test(id);
}

function channelBaseUrl(id: string): string {
  return id.startsWith('@')
    ? `https://www.youtube.com/${encodeURIComponent(id)}`
    : `https://www.youtube.com/channel/${encodeURIComponent(id)}`;
}

function parseCompactCount(text: string): number {
  if (!text) return 0;
  const clean = text.replace(/,/g, '').toUpperCase();
  const match = clean.match(/([\d.]+)\s*([KMB])?/);
  if (!match) return 0;
  const num = parseFloat(match[1]);
  const suffix = match[2];
  if (suffix === 'B') return Math.round(num * 1_000_000_000);
  if (suffix === 'M') return Math.round(num * 1_000_000);
  if (suffix === 'K') return Math.round(num * 1_000);
  return Math.round(num);
}

function extractBalancedJson(text: string, marker: string, openChar: '{' | '['): any | null {
  const idx = text.indexOf(marker);
  if (idx === -1) return null;
  const start = text.indexOf(openChar, idx + marker.length);
  if (start === -1) return null;
  const closeChar = openChar === '{' ? '}' : ']';

  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = start; i < text.length; i++) {
    const ch = text[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') inString = true;
    else if (ch === openChar) depth++;
    else if (ch === closeChar) {
      depth--;
      if (depth === 0) {
        try {
          return JSON.parse(text.slice(start, i + 1));
        } catch {
          return null;
        }
      }
    }
  }
  return null;
}

async function fetchChannelAvatarsBatch(rawIds: string[], apiKey: string): Promise<Record<string, { photo: string; subs: number; handle?: string }>> {
  const uniqueIds = Array.from(new Set(rawIds.map((id) => (id || '').trim()).filter((id) => isValidChannelId(id))));
  const result: Record<string, { photo: string; subs: number; handle?: string }> = {};
  if (uniqueIds.length === 0) return result;

  const now = Date.now();
  const missing: string[] = [];

  for (const id of uniqueIds) {
    const cached = channelAvatarCache.get(id);
    if (cached && now - cached.ts < CHANNEL_CACHE_TTL && cached.photo) {
      result[id] = { photo: cached.photo, subs: cached.subs, handle: cached.handle };
    } else {
      missing.push(id);
    }
  }

  // Tier 1: YouTube Data API v3 batch lookup (only for UC... IDs)
  const ucMissing = missing.filter((id) => id.startsWith('UC'));
  for (let i = 0; i < ucMissing.length; i += 50) {
    const chunk = ucMissing.slice(i, i + 50);
    try {
      const apiRes = await fetch(
        `https://www.googleapis.com/youtube/v3/channels?part=snippet,statistics&id=${chunk.join(',')}&key=${apiKey}`,
        { signal: AbortSignal.timeout(4500) }
      );
      if (apiRes.ok) {
        const data = await apiRes.json();
        for (const item of data.items || []) {
          const photo =
            item.snippet?.thumbnails?.medium?.url ||
            item.snippet?.thumbnails?.default?.url ||
            item.snippet?.thumbnails?.high?.url ||
            '';
          const subs = parseInt(item.statistics?.subscriberCount || '0', 10);
          const handle = item.snippet?.customUrl || '';
          if (item.id && photo) {
            const meta = { photo, subs, handle, ts: now };
            channelAvatarCache.set(item.id, meta);
            result[item.id] = { photo, subs, handle };
          }
        }
      }
    } catch {
      // Fallback to HTML scrape below
    }
  }

  // Tier 2: Scrape og:image from channel page for any still-missing IDs (capped to 10)
  const stillMissing = missing.filter((id) => !result[id]).slice(0, 10);
  if (stillMissing.length > 0) {
    await Promise.allSettled(
      stillMissing.map(async (id) => {
        try {
          const pageRes = await fetch(channelBaseUrl(id), {
            headers: YT_HEADERS,
            signal: AbortSignal.timeout(4000),
          });
          if (!pageRes.ok) return;
          const html = await pageRes.text();
          const ogMatch = html.match(/<meta\s+property="og:image"\s+content="([^"]+)"/i) ||
            html.match(/<link\s+rel="image_src"\s+href="([^"]+)"/i);
          if (ogMatch && ogMatch[1]) {
            const photo = ogMatch[1].replace(/&amp;/g, '&');
            const subMatch = html.match(/"subscriberCountText":\{"simpleText":"([^"]+)"/);
            const subs = subMatch ? parseCompactCount(subMatch[1]) : 0;
            channelAvatarCache.set(id, { photo, subs, ts: now });
            result[id] = { photo, subs };
          }
        } catch {
          // ignore individual failure
        }
      })
    );
  }

  return result;
}

function getRunsText(node: any): string {
  if (!node) return '';
  if (typeof node === 'string') return node;
  if (typeof node.simpleText === 'string') return node.simpleText;
  if (Array.isArray(node.runs)) return node.runs.map((r: any) => r?.text || '').join('');
  if (typeof node.content === 'string') return node.content;
  return '';
}

function parseDurationStr(durationStr: string): number {
  if (!durationStr) return 0;
  const parts = durationStr.split(':').map(Number);
  if (parts.some((n) => Number.isNaN(n))) return 0;
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return parts[0] || 0;
}

function parseRelativeTimeApprox(text: string): number {
  if (!text) return Date.now() - 86400000 * 3;
  const lower = text.toLowerCase();
  const numMatch = lower.match(/(\d+)/);
  const n = numMatch ? parseInt(numMatch[1], 10) : 1;
  const hour = 3600_000;
  const day = 86400_000;
  if (lower.includes('minute')) return Date.now() - n * 60_000;
  if (lower.includes('hour')) return Date.now() - n * hour;
  if (lower.includes('day')) return Date.now() - n * day;
  if (lower.includes('week')) return Date.now() - n * 7 * day;
  if (lower.includes('month')) return Date.now() - n * 30 * day;
  if (lower.includes('year')) return Date.now() - n * 365 * day;
  return Date.now() - day * 2;
}

function extractVideoRenderer(v: any, fallbackChannel?: { id: string; name: string; photo: string }): any | null {
  if (!v || !v.videoId) return null;
  const durationStr = getRunsText(v.lengthText) || '';
  const viewText = getRunsText(v.viewCountText) || getRunsText(v.shortViewCountText) || '';
  const isLive =
    (v.badges || []).some((b: any) => (b?.metadataBadgeRenderer?.style || '').includes('LIVE') || getRunsText(b?.metadataBadgeRenderer?.label).toUpperCase() === 'LIVE') ||
    viewText.toLowerCase().includes('watching');
  const thumbs = v.thumbnail?.thumbnails || [];
  const bestThumb = thumbs[thumbs.length - 1]?.url || `https://i.ytimg.com/vi/${v.videoId}/hqdefault.jpg`;
  const publishedText = getRunsText(v.publishedTimeText);
  const ownerRun = v.ownerText?.runs?.[0] || v.shortBylineText?.runs?.[0];
  return {
    id: v.videoId,
    title: getRunsText(v.title) || 'Video',
    description: getRunsText(v.descriptionSnippet) || '',
    thumbnailUrl: bestThumb,
    uploaderId: ownerRun?.navigationEndpoint?.browseEndpoint?.browseId || fallbackChannel?.id || '',
    uploaderName: ownerRun?.text || fallbackChannel?.name || 'Creator',
    uploaderPhoto: v.channelThumbnailSupportedRenderers?.channelThumbnailWithLinkRenderer?.thumbnail?.thumbnails?.[0]?.url || fallbackChannel?.photo || '',
    views: parseCompactCount(viewText),
    likes: 0,
    duration: parseDurationStr(durationStr),
    durationString: isLive ? 'LIVE' : durationStr,
    isLive,
    publishedText,
    createdAt: parseRelativeTimeApprox(publishedText),
  };
}

function collectNodesByKey(obj: any, targetKeys: Set<string>, out: { key: string; value: any }[], maxDepth = 16) {
  if (!obj || typeof obj !== 'object' || maxDepth <= 0) return;
  if (Array.isArray(obj)) {
    for (const item of obj) collectNodesByKey(item, targetKeys, out, maxDepth - 1);
    return;
  }
  for (const key of Object.keys(obj)) {
    if (targetKeys.has(key)) {
      out.push({ key, value: obj[key] });
    } else {
      collectNodesByKey(obj[key], targetKeys, out, maxDepth - 1);
    }
  }
}

// Helper: Map sort/type filters to YouTube search `sp` query parameter
function buildYoutubeSearchSp(order: string, typeFilter: string): string {
  if (typeFilter === 'channel') return 'EgIQAg%3D%3D';
  if (typeFilter === 'shorts') return 'EgIYAQ%3D%3D';
  if (order === 'date') return 'CAI%3D';
  if (order === 'viewCount') return 'CAM%3D';
  if (order === 'rating') return 'CAE%3D';
  if (typeFilter === 'video') return 'EgIQAQ%3D%3D';
  return '';
}

function extractChannelRenderer(c: any): any | null {
  if (!c || !c.channelId) return null;
  const thumbs = c.thumbnail?.thumbnails || [];
  let avatar = thumbs[thumbs.length - 1]?.url || '';
  if (avatar.startsWith('//')) avatar = 'https:' + avatar;
  const handle = getRunsText(c.subscriberCountText).startsWith('@')
    ? getRunsText(c.subscriberCountText)
    : (c.navigationEndpoint?.browseEndpoint?.canonicalBaseUrl || '').replace(/^\//, '');
  const subText = getRunsText(c.videoCountText).includes('subscriber')
    ? getRunsText(c.videoCountText)
    : (getRunsText(c.subscriberCountText).includes('subscriber') ? getRunsText(c.subscriberCountText) : '');
  const vidText = getRunsText(c.videoCountText).includes('video') ? getRunsText(c.videoCountText) : '';
  return {
    id: c.channelId,
    title: getRunsText(c.title) || 'Channel',
    handle,
    description: getRunsText(c.descriptionSnippet) || '',
    avatar,
    subscriberText: subText,
    subscriberCount: parseCompactCount(subText),
    videoCountText: vidText,
  };
}

function tokenizeSearchQuery(query: string): string[] {
  return (query || '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2);
}

function scoreSearchItemRelevance(
  title: string,
  creator: string,
  description: string,
  query: string,
  tokens: string[],
  originalIndex: number
): number {
  const qLow = (query || '').toLowerCase().trim();
  const tLow = (title || '').toLowerCase();
  const cLow = (creator || '').toLowerCase();
  const dLow = (description || '').toLowerCase();

  let score = 0;
  if (qLow && tLow.includes(qLow)) score += 60;
  if (qLow && cLow.includes(qLow)) score += 35;
  if (qLow && dLow.includes(qLow)) score += 10;

  let matchedTitleTokens = 0;
  let matchedAnyTokens = 0;
  for (const tok of tokens) {
    const inTitle = tLow.includes(tok);
    const inCreator = cLow.includes(tok);
    const inDesc = dLow.includes(tok);
    if (inTitle) {
      score += 18;
      matchedTitleTokens++;
    }
    if (inCreator) score += 12;
    if (inDesc) score += 3;
    if (inTitle || inCreator || inDesc) matchedAnyTokens++;
  }

  // Reward covering all/most query words
  if (tokens.length > 0) {
    const coverage = matchedAnyTokens / tokens.length;
    if (coverage === 1) score += 30;
    else if (coverage >= 0.5) score += 12;
    else if (coverage === 0) score -= 40;
    if (matchedTitleTokens === tokens.length) score += 20;
  }

  // Slight tie-break preserving YouTube's original top ordering
  score += Math.max(0, 10 - originalIndex * 0.35);
  return score;
}

function rankSearchResultsByRelevance(
  videos: any[],
  channels: any[],
  query: string
): { videos: any[]; channels: any[] } {
  const tokens = tokenizeSearchQuery(query);
  if (!query || tokens.length === 0) return { videos, channels };

  const rankedVideos = videos
    .map((v, idx) => ({
      v,
      score: scoreSearchItemRelevance(v.title, v.uploaderName, v.description, query, tokens, idx),
    }))
    .sort((a, b) => b.score - a.score);

  // Drop completely irrelevant zero-match noise when we have plenty of real matches
  const strongMatches = rankedVideos.filter((item) => item.score > 5);
  const finalVideos = (strongMatches.length >= 6 ? strongMatches : rankedVideos).map((item) => item.v);

  const rankedChannels = channels
    .map((c, idx) => ({
      c,
      score: scoreSearchItemRelevance(c.title, c.handle, c.description, query, tokens, idx),
    }))
    .sort((a, b) => b.score - a.score)
    .map((item) => item.c);

  return { videos: finalVideos, channels: rankedChannels };
}

function parseSearchInitialData(data: any, maxResults: number): { videos: any[]; channels: any[]; continuation: string } {
  const videos: any[] = [];
  const channels: any[] = [];
  const seenVid = new Set<string>();
  const seenCh = new Set<string>();

  // Prefer YouTube's exact primary search results list so unrelated shelf/recommended nodes don't leak in
  const primarySections =
    data?.contents?.twoColumnSearchResultsRenderer?.primaryContents?.sectionListRenderer?.contents ||
    data?.onResponseReceivedCommands?.[0]?.appendContinuationItemsAction?.continuationItems ||
    [];

  if (Array.isArray(primarySections) && primarySections.length > 0) {
    for (const sec of primarySections) {
      const items = sec?.itemSectionRenderer?.contents;
      if (!Array.isArray(items)) continue;
      for (const entry of items) {
        if (entry?.channelRenderer && channels.length < 6) {
          const ch = extractChannelRenderer(entry.channelRenderer);
          if (ch && !seenCh.has(ch.id)) {
            seenCh.add(ch.id);
            channels.push(ch);
          }
        } else if (entry?.videoRenderer && videos.length < maxResults) {
          const v = extractVideoRenderer(entry.videoRenderer);
          if (v && !seenVid.has(v.id)) {
            seenVid.add(v.id);
            videos.push(v);
          }
        }
      }
    }
  }

  // Fallback recursive scan only if primary section path yielded nothing
  if (videos.length === 0 && channels.length === 0) {
    const chFound: { key: string; value: any }[] = [];
    collectNodesByKey(data, new Set(['channelRenderer']), chFound, 14);
    for (const entry of chFound) {
      const ch = extractChannelRenderer(entry.value);
      if (!ch || seenCh.has(ch.id)) continue;
      seenCh.add(ch.id);
      channels.push(ch);
      if (channels.length >= 6) break;
    }

    const vidFound: { key: string; value: any }[] = [];
    collectNodesByKey(data, new Set(['videoRenderer']), vidFound, 16);
    for (const entry of vidFound) {
      const v = extractVideoRenderer(entry.value);
      if (!v || seenVid.has(v.id)) continue;
      seenVid.add(v.id);
      videos.push(v);
      if (videos.length >= maxResults) break;
    }
  }

  const cont = extractContinuationToken(data);
  return { videos, channels, continuation: cont };
}

async function executeYouTubeSearch(opts: {
  query: string;
  maxResults: number;
  order: string;
  typeFilter: string;
  pageToken: string;
  apiKey: string;
}): Promise<{ videos: any[]; channels: any[]; nextPageToken: string }> {
  const { query, maxResults, order, typeFilter, pageToken, apiKey } = opts;

  // Continuation via zero-quota Innertube search
  if (pageToken.startsWith('yt_cont:')) {
    try {
      const nextRes = await fetch('https://www.youtube.com/youtubei/v1/search?prettyPrint=false', {
        method: 'POST',
        headers: { ...YT_HEADERS, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          context: { client: { clientName: 'WEB', clientVersion: '2.20250101.00.00', hl: 'en', gl: 'US' } },
          continuation: pageToken.slice('yt_cont:'.length),
        }),
        signal: AbortSignal.timeout(8000),
      });
      if (nextRes.ok) {
        const parsed = parseSearchInitialData(await nextRes.json(), maxResults);
        const missingIds = parsed.videos.filter((v) => !v.uploaderPhoto && v.uploaderId).map((v) => v.uploaderId);
        if (missingIds.length > 0) {
          const avatarMap = await fetchChannelAvatarsBatch(missingIds, apiKey);
          for (const v of parsed.videos) {
            if (!v.uploaderPhoto && avatarMap[v.uploaderId]) v.uploaderPhoto = avatarMap[v.uploaderId].photo;
          }
        }
        const final = order === 'relevance'
          ? rankSearchResultsByRelevance(parsed.videos, parsed.channels, query)
          : { videos: parsed.videos, channels: parsed.channels };
        return {
          videos: final.videos,
          channels: final.channels,
          nextPageToken: parsed.continuation ? `yt_cont:${parsed.continuation}` : '',
        };
      }
    } catch { /* fall through */ }
    return { videos: [], channels: [], nextPageToken: '' };
  }

  // Strategy 1: YouTube Data API v3 (supports accurate query, sort order, pageToken, channels)
  const effectiveQuery = typeFilter === 'shorts' && !query.toLowerCase().includes('#shorts') ? `${query} #shorts` : query;
  try {
    const apiType = typeFilter === 'channel' ? 'channel' : (typeFilter === 'video' || typeFilter === 'shorts' ? 'video' : 'video,channel');
    const ptParam = pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : '';
    const durParam = typeFilter === 'shorts' ? '&videoDuration=short' : '';
    const apiSearchRes = await fetch(
      `https://www.googleapis.com/youtube/v3/search?part=snippet&maxResults=${Math.min(maxResults, 25)}&q=${encodeURIComponent(effectiveQuery)}&type=${apiType}&order=${encodeURIComponent(order)}${durParam}${ptParam}&key=${apiKey}`,
      { signal: AbortSignal.timeout(5500) }
    );

    if (apiSearchRes.ok) {
      const searchData = await apiSearchRes.json();
      const rawItems = searchData.items || [];
      const vidItems = rawItems.filter((i: any) => i.id?.videoId);
      const chItems = rawItems.filter((i: any) => i.id?.channelId);

      let videos: any[] = [];
      if (vidItems.length > 0) {
        const videoIds = vidItems.map((i: any) => i.id.videoId).join(',');
        try {
          const detailRes = await fetch(
            `https://www.googleapis.com/youtube/v3/videos?part=snippet,statistics,contentDetails&id=${videoIds}&key=${apiKey}`,
            { signal: AbortSignal.timeout(5000) }
          );
          if (detailRes.ok) {
            const detailData = await detailRes.json();
            const mapById = new Map<string, any>();
            for (const item of detailData.items || []) mapById.set(item.id, item);
            // Preserve YouTube's relevance order from search response
            videos = vidItems
              .map((si: any) => {
                const item = mapById.get(si.id.videoId);
                if (!item) return null;
                const sn = item.snippet || si.snippet;
                const durSec = parseIsoDurationSec(item.contentDetails?.duration || '');
                const liveStatus = sn?.liveBroadcastContent;
                return {
                  id: item.id,
                  title: sn?.title || '',
                  description: sn?.description || '',
                  thumbnailUrl: sn?.thumbnails?.high?.url || sn?.thumbnails?.medium?.url || `https://i.ytimg.com/vi/${item.id}/hqdefault.jpg`,
                  uploaderId: sn?.channelId || '',
                  uploaderName: sn?.channelTitle || 'Creator',
                  uploaderPhoto: '',
                  views: parseInt(item.statistics?.viewCount || '0', 10),
                  likes: parseInt(item.statistics?.likeCount || '0', 10),
                  createdAt: new Date(sn?.publishedAt || Date.now()).getTime(),
                  duration: durSec,
                  durationString: liveStatus === 'live' ? 'LIVE' : formatDurationSec(durSec),
                  isLive: liveStatus === 'live',
                };
              })
              .filter(Boolean);
          }
        } catch { /* fallback below */ }

        if (videos.length === 0) {
          videos = vidItems.map((i: any) => ({
            id: i.id.videoId,
            title: i.snippet?.title || '',
            description: i.snippet?.description || '',
            thumbnailUrl: i.snippet?.thumbnails?.high?.url || i.snippet?.thumbnails?.medium?.url || `https://i.ytimg.com/vi/${i.id.videoId}/hqdefault.jpg`,
            uploaderId: i.snippet?.channelId || '',
            uploaderName: i.snippet?.channelTitle || 'Creator',
            uploaderPhoto: '',
            views: 0,
            likes: 0,
            createdAt: new Date(i.snippet?.publishedAt || Date.now()).getTime(),
            duration: 0,
            durationString: '',
          }));
        }

        const avatarMap = await fetchChannelAvatarsBatch(videos.map((v: any) => v.uploaderId), apiKey);
        videos = videos.map((v: any) => {
          const meta = avatarMap[v.uploaderId];
          return meta ? { ...v, uploaderPhoto: meta.photo, subscriberCount: meta.subs } : v;
        });
      }

      let channels: any[] = [];
      if (chItems.length > 0) {
        const chIds = chItems.map((c: any) => c.id.channelId).slice(0, 6).join(',');
        try {
          const cRes = await fetch(
            `https://www.googleapis.com/youtube/v3/channels?part=snippet,statistics&id=${chIds}&key=${apiKey}`,
            { signal: AbortSignal.timeout(4500) }
          );
          if (cRes.ok) {
            const cData = await cRes.json();
            channels = (cData.items || []).map((c: any) => {
              const subs = parseInt(c.statistics?.subscriberCount || '0', 10);
              return {
                id: c.id,
                title: c.snippet?.title || 'Channel',
                handle: c.snippet?.customUrl || '',
                description: c.snippet?.description || '',
                avatar: c.snippet?.thumbnails?.medium?.url || c.snippet?.thumbnails?.default?.url || '',
                subscriberCount: subs,
                subscriberText: subs ? `${subs.toLocaleString()} subscribers` : '',
                videoCountText: c.statistics?.videoCount ? `${parseInt(c.statistics.videoCount, 10).toLocaleString()} videos` : '',
              };
            });
          }
        } catch { /* ignore */ }
      }

      if (videos.length > 0 || channels.length > 0) {
        const final = order === 'relevance'
          ? rankSearchResultsByRelevance(videos, channels, query)
          : { videos, channels };
        return { videos: final.videos, channels: final.channels, nextPageToken: searchData.nextPageToken || '' };
      }
    }
  } catch (apiErr) {
    console.warn('Primary YouTube API search failed or timed out:', apiErr);
  }

  // Strategy 2: Zero-Quota YouTube Web Search using balanced JSON extraction + exact `sp` sort/type params
  try {
    const sp = buildYoutubeSearchSp(order, typeFilter);
    const spParam = sp ? `&sp=${sp}` : '';
    const webRes = await fetch(
      `https://www.youtube.com/results?search_query=${encodeURIComponent(effectiveQuery)}${spParam}`,
      { headers: YT_HEADERS, signal: AbortSignal.timeout(8000) }
    );

    if (webRes.ok) {
      const html = await webRes.text();
      const data = extractBalancedJson(html, 'var ytInitialData = ', '{');
      if (data) {
        const parsed = parseSearchInitialData(data, maxResults);
        const missingIds = parsed.videos.filter((v) => !v.uploaderPhoto && v.uploaderId).map((v) => v.uploaderId);
        if (missingIds.length > 0) {
          const avatarMap = await fetchChannelAvatarsBatch(missingIds, apiKey);
          for (const v of parsed.videos) {
            if (!v.uploaderPhoto && avatarMap[v.uploaderId]) {
              v.uploaderPhoto = avatarMap[v.uploaderId].photo;
            }
          }
        }
        const final = order === 'relevance'
          ? rankSearchResultsByRelevance(parsed.videos, parsed.channels, query)
          : { videos: parsed.videos, channels: parsed.channels };
        return {
          videos: final.videos,
          channels: final.channels,
          nextPageToken: parsed.continuation ? `yt_cont:${parsed.continuation}` : '',
        };
      }
    }
  } catch (webErr) {
    console.warn('YouTube Web Search Scraper fallback failed:', webErr);
  }

  return { videos: [], channels: [], nextPageToken: '' };
}

// Legacy array search endpoint (used by Home / Recommendations / Shorts)
app.get('/api/youtube/search', async (req, res) => {
  const query = ((req.query['q'] as string) || '').trim();
  const maxResults = Math.min(Math.max(parseInt((req.query['maxResults'] as string) || '20', 10), 1), 50);
  const order = (req.query['order'] as string) || 'relevance';
  const apiKey = process.env['YOUTUBE_API_KEY'] || 'AIzaSyCiA1OKOBg9NQYaQ9jQJmBVgUVCdwuJhQM';
  if (!query) {
    res.json([]);
    return;
  }
  const result = await executeYouTubeSearch({ query, maxResults, order, typeFilter: 'video', pageToken: '', apiKey });
  res.json(result.videos);
});

// Full YouTube-style search endpoint with videos, channels, filters, and infinite pagination
app.get('/api/youtube/search-v2', async (req, res) => {
  const query = ((req.query['q'] as string) || '').trim();
  const maxResults = Math.min(Math.max(parseInt((req.query['maxResults'] as string) || '24', 10), 1), 50);
  const order = (req.query['order'] as string) || 'relevance';
  const typeFilter = ((req.query['type'] as string) || 'all').toLowerCase();
  const pageToken = ((req.query['pageToken'] as string) || '').trim();
  const apiKey = process.env['YOUTUBE_API_KEY'] || 'AIzaSyCiA1OKOBg9NQYaQ9jQJmBVgUVCdwuJhQM';
  if (!query && !pageToken) {
    res.json({ videos: [], channels: [], nextPageToken: '' });
    return;
  }
  const result = await executeYouTubeSearch({ query, maxResults, order, typeFilter, pageToken, apiKey });
  res.json(result);
});

// Real YouTube Search Autocomplete suggestions endpoint
app.get('/api/youtube/suggest', async (req, res) => {
  const q = ((req.query['q'] as string) || '').trim();
  if (q.length < 1) {
    res.json([]);
    return;
  }
  try {
    const sgRes = await fetch(
      `https://suggestqueries.google.com/complete/search?client=firefox&ds=yt&q=${encodeURIComponent(q)}`,
      { signal: AbortSignal.timeout(3000) }
    );
    if (sgRes.ok) {
      const data = await sgRes.json();
      const list = Array.isArray(data?.[1]) ? data[1].slice(0, 8) : [];
      res.setHeader('Cache-Control', 'public, max-age=120');
      res.json(list);
      return;
    }
  } catch { /* ignore */ }
  res.json([]);
});

// Batch Channel Avatars endpoint for Home / Feed / Search hydration
app.get('/api/youtube/channel-avatars', async (req, res) => {
  const rawIds = ((req.query['ids'] as string) || '').split(',').map((s) => s.trim()).filter(Boolean).slice(0, 60);
  if (rawIds.length === 0) {
    res.json({});
    return;
  }
  const apiKey = process.env['YOUTUBE_API_KEY'] || 'AIzaSyCiA1OKOBg9NQYaQ9jQJmBVgUVCdwuJhQM';
  try {
    const avatars = await fetchChannelAvatarsBatch(rawIds, apiKey);
    res.setHeader('Cache-Control', 'public, max-age=1800');
    res.json(avatars);
  } catch {
    res.json({});
  }
});

// Helper to fetch and parse YouTube channel tab HTML into ytInitialData
async function fetchChannelPageData(channelId: string, subPath: string): Promise<any | null> {
  const suffix = subPath ? `/${subPath}` : '';
  const url = `${channelBaseUrl(channelId)}${suffix}`;
  try {
    const pageRes = await fetch(url, {
      headers: YT_HEADERS,
      signal: AbortSignal.timeout(8000),
    });
    if (!pageRes.ok) return null;
    const html = await pageRes.text();
    return extractBalancedJson(html, 'var ytInitialData = ', '{');
  } catch {
    return null;
  }
}

function parseChannelMetaFromInitialData(data: any, channelId: string): any | null {
  if (!data) return null;
  const header = data.header?.pageHeaderRenderer || data.header?.c4TabbedHeaderRenderer;
  const meta = data.metadata?.channelMetadataRenderer;
  const vm = header?.content?.pageHeaderViewModel;

  const title =
    meta?.title ||
    header?.title ||
    vm?.title?.dynamicTextViewModel?.text?.content ||
    '';
  if (!title && !meta) return null;

  const avatarThumbs =
    meta?.avatar?.thumbnails ||
    header?.avatar?.thumbnails ||
    vm?.image?.decoratedAvatarViewModel?.avatar?.avatarViewModel?.image?.sources ||
    [];
  const avatar = avatarThumbs[avatarThumbs.length - 1]?.url || '';

  const bannerThumbs =
    header?.banner?.thumbnails ||
    vm?.banner?.imageBannerViewModel?.image?.sources ||
    [];
  const banner = bannerThumbs[bannerThumbs.length - 1]?.url || '';

  let handle = header?.channelHandleText?.runs?.[0]?.text || '';
  let subText = getRunsText(header?.subscriberCountText) || '';
  let videoCountText = getRunsText(header?.videosCountText) || '';

  const metadataRows = vm?.metadata?.contentMetadataViewModel?.metadataRows || [];
  for (const row of metadataRows) {
    for (const part of row?.metadataParts || []) {
      const txt = getRunsText(part?.text);
      if (!txt) continue;
      if (txt.startsWith('@') && !handle) handle = txt;
      else if (/subscriber/i.test(txt) && !subText) subText = txt;
      else if (/video/i.test(txt) && !videoCountText) videoCountText = txt;
    }
  }

  return {
    id: meta?.externalId || channelId,
    title,
    description: meta?.description || '',
    handle,
    avatar,
    banner,
    subscriberCount: parseCompactCount(subText),
    subscriberText: subText || '',
    videoCount: parseCompactCount(videoCountText),
    videoCountText: videoCountText || '',
    joinedDate: '',
    keywords: meta?.keywords || '',
  };
}

function parseShortsFromData(data: any, channelMeta: any): any[] {
  const found: { key: string; value: any }[] = [];
  collectNodesByKey(data, new Set(['reelItemRenderer', 'shortsLockupViewModel']), found);
  const seen = new Set<string>();
  const shorts: any[] = [];
  for (const entry of found) {
    const v = entry.value;
    if (entry.key === 'reelItemRenderer') {
      const id = v.videoId;
      if (!id || seen.has(id)) continue;
      seen.add(id);
      const thumbs = v.thumbnail?.thumbnails || [];
      shorts.push({
        id,
        title: getRunsText(v.headline) || 'Short',
        thumbnailUrl: thumbs[thumbs.length - 1]?.url || `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
        views: parseCompactCount(getRunsText(v.viewCountText)),
        viewText: getRunsText(v.viewCountText),
        uploaderId: channelMeta?.id || '',
        uploaderName: channelMeta?.title || 'Creator',
        uploaderPhoto: channelMeta?.avatar || '',
        duration: 45,
        durationString: 'Short',
      });
    } else if (entry.key === 'shortsLockupViewModel') {
      const id =
        v.onTap?.innertubeCommand?.reelWatchEndpoint?.videoId ||
        (v.entityId || '').replace(/^shorts-shelf-item-/, '');
      if (!id || seen.has(id) || id.length !== 11) continue;
      seen.add(id);
      const sources = v.thumbnail?.sources || [];
      const title =
        v.overlayMetadata?.primaryText?.content ||
        v.accessibilityText?.split(',')[0] ||
        'Short';
      const viewText = v.overlayMetadata?.secondaryText?.content || '';
      shorts.push({
        id,
        title,
        thumbnailUrl: sources[sources.length - 1]?.url || `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
        views: parseCompactCount(viewText),
        viewText,
        uploaderId: channelMeta?.id || '',
        uploaderName: channelMeta?.title || 'Creator',
        uploaderPhoto: channelMeta?.avatar || '',
        duration: 45,
        durationString: 'Short',
      });
    }
    if (shorts.length >= 40) break;
  }
  return shorts;
}

function parsePlaylistsFromData(data: any, channelMeta: any): any[] {
  const found: { key: string; value: any }[] = [];
  collectNodesByKey(data, new Set(['gridPlaylistRenderer', 'playlistRenderer', 'lockupViewModel']), found);
  const seen = new Set<string>();
  const playlists: any[] = [];
  for (const entry of found) {
    const v = entry.value;
    if (entry.key === 'lockupViewModel') {
      if (v.contentType !== 'LOCKUP_CONTENT_TYPE_PLAYLIST') continue;
      const id = v.contentId;
      if (!id || seen.has(id)) continue;
      seen.add(id);
      const sources = v.contentImage?.collectionThumbnailViewModel?.primaryThumbnail?.thumbnailViewModel?.image?.sources || [];
      const badges = v.contentImage?.collectionThumbnailViewModel?.primaryThumbnail?.thumbnailViewModel?.overlays?.[0]?.thumbnailOverlayBadgeViewModel?.thumbnailBadges || [];
      const countText = badges[0]?.thumbnailBadgeViewModel?.text || '';
      playlists.push({
        id,
        title: v.metadata?.lockupMetadataViewModel?.title?.content || 'Playlist',
        thumbnailUrl: sources[sources.length - 1]?.url || '',
        videoCountText: countText,
        videoCount: parseCompactCount(countText),
        uploaderName: channelMeta?.title || 'Creator',
        uploaderId: channelMeta?.id || '',
      });
    } else {
      const id = v.playlistId;
      if (!id || seen.has(id)) continue;
      seen.add(id);
      const thumbs = v.thumbnail?.thumbnails || v.thumbnails?.[0]?.thumbnails || [];
      const countText = getRunsText(v.videoCountText) || getRunsText(v.videoCountShortText) || '';
      playlists.push({
        id,
        title: getRunsText(v.title) || 'Playlist',
        thumbnailUrl: thumbs[thumbs.length - 1]?.url || '',
        videoCountText: countText || (v.videoCount ? `${v.videoCount} videos` : ''),
        videoCount: parseCompactCount(countText || String(v.videoCount || 0)),
        uploaderName: channelMeta?.title || 'Creator',
        uploaderId: channelMeta?.id || '',
      });
    }
    if (playlists.length >= 30) break;
  }
  return playlists;
}

function parseCommunityFromData(data: any, channelMeta: any): any[] {
  const found: { key: string; value: any }[] = [];
  collectNodesByKey(data, new Set(['backstagePostRenderer']), found);
  const seen = new Set<string>();
  const posts: any[] = [];
  for (const entry of found) {
    const p = entry.value;
    const id = p.postId || '';
    if (id && seen.has(id)) continue;
    if (id) seen.add(id);

    const text = getRunsText(p.contentText);
    const authorThumbs = p.authorThumbnail?.thumbnails || [];
    const images: string[] = [];

    const att = p.backstageAttachment;
    if (att?.backstageImageRenderer?.image?.thumbnails) {
      const t = att.backstageImageRenderer.image.thumbnails;
      if (t.length) images.push(t[t.length - 1].url);
    }
    if (att?.postMultiImageRenderer?.images) {
      for (const im of att.postMultiImageRenderer.images) {
        const t = im?.backstageImageRenderer?.image?.thumbnails || [];
        if (t.length) images.push(t[t.length - 1].url);
      }
    }

    const attachedVideo = att?.videoRenderer
      ? extractVideoRenderer(att.videoRenderer, { id: channelMeta?.id || '', name: channelMeta?.title || '', photo: channelMeta?.avatar || '' })
      : null;

    const pollChoices = (att?.pollRenderer?.choices || []).map((c: any) => getRunsText(c.text)).filter(Boolean);

    if (!text && images.length === 0 && !attachedVideo && pollChoices.length === 0) continue;

    posts.push({
      id: id || `post_${posts.length}`,
      authorName: getRunsText(p.authorText) || channelMeta?.title || 'Creator',
      authorPhoto: authorThumbs[authorThumbs.length - 1]?.url || channelMeta?.avatar || '',
      publishedTimeText: getRunsText(p.publishedTimeText),
      text,
      voteCountText: getRunsText(p.voteCount) || '0',
      images,
      attachedVideo,
      pollChoices,
    });
    if (posts.length >= 25) break;
  }
  return posts;
}

function sortVideosList(videos: any[], sort: string): any[] {
  const copy = [...videos];
  if (sort === 'popular') {
    copy.sort((a, b) => (b.views || 0) - (a.views || 0));
  } else if (sort === 'oldest') {
    copy.sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
  } else {
    copy.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  }
  return copy;
}

// Extract first continuation token inside a YouTube renderer tree
function extractContinuationToken(node: any): string {
  const found: { key: string; value: any }[] = [];
  collectNodesByKey(node, new Set(['continuationItemRenderer']), found, 18);
  for (const entry of found) {
    const token = entry.value?.continuationEndpoint?.continuationCommand?.token;
    if (typeof token === 'string' && token.length > 8) return token;
  }
  return '';
}

function parseApiErrorDetails(status: number, errJson: any): string {
  const firstErr = errJson?.error?.errors?.[0];
  const reason = firstErr?.reason || '';
  const msg = errJson?.error?.message || '';
  if (reason === 'accessNotConfigured' || msg.includes('has not been used in project') || msg.includes('is disabled')) {
    return 'YouTube Data API v3 is not enabled yet for this Google Cloud project. Enable "YouTube Data API v3" in Google Cloud Console.';
  }
  if (reason === 'youtubeSignupRequired' || msg.toLowerCase().includes('youtube account')) {
    return 'This Google account does not have a YouTube channel yet. Create one on YouTube first, then retry.';
  }
  if (reason === 'insufficientPermissions' || status === 403 && msg.toLowerCase().includes('insufficient')) {
    return 'YouTube permissions were not granted. Sign out and sign back in, making sure to check the YouTube boxes.';
  }
  if (reason === 'quotaExceeded') {
    return 'YouTube API daily quota has been reached for this project. Try again later.';
  }
  if (reason === 'commentsDisabled') {
    return 'Comments are turned off for this video.';
  }
  if (status === 401) {
    return 'Your YouTube sign-in expired. Please click Sign in with Google again.';
  }
  return msg || `YouTube request failed (HTTP ${status}).`;
}

function getBearerToken(req: express.Request): string | null {
  const authHeader = String(req.headers['authorization'] || '');
  if (!authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7).trim();
  return token.length > 10 ? token : null;
}

function parseIsoDurationSec(dur: string): number {
  const m = (dur || '').match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/);
  if (!m) return 0;
  return parseInt(m[1] || '0', 10) * 3600 + parseInt(m[2] || '0', 10) * 60 + parseInt(m[3] || '0', 10);
}

function formatDurationSec(sec: number): string {
  if (!sec) return '';
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  if (h > 0) return `${h}:${m < 10 ? '0' : ''}${m}:${s < 10 ? '0' : ''}${s}`;
  return `${m}:${s < 10 ? '0' : ''}${s}`;
}

// Fetch a paginated batch of YouTube videos via a channel's uploads playlist (returns ALL uploads!)
async function fetchUploadsPlaylistPage(
  uploadsPlaylistId: string,
  pageToken: string,
  apiKey: string,
  channelMeta: any
): Promise<{ videos: any[]; nextPageToken: string }> {
  const ptParam = pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : '';
  const plRes = await fetch(
    `https://www.googleapis.com/youtube/v3/playlistItems?part=snippet,contentDetails&playlistId=${encodeURIComponent(uploadsPlaylistId)}&maxResults=50${ptParam}&key=${apiKey}`,
    { signal: AbortSignal.timeout(7000) }
  );
  if (!plRes.ok) return { videos: [], nextPageToken: '' };
  const plData = await plRes.json();
  const items = (plData.items || []).filter((i: any) => i.contentDetails?.videoId || i.snippet?.resourceId?.videoId);
  if (items.length === 0) return { videos: [], nextPageToken: '' };

  const videoIds = items.map((i: any) => i.contentDetails?.videoId || i.snippet?.resourceId?.videoId);
  const detailMap = new Map<string, any>();

  try {
    const vRes = await fetch(
      `https://www.googleapis.com/youtube/v3/videos?part=snippet,statistics,contentDetails&id=${videoIds.join(',')}&key=${apiKey}`,
      { signal: AbortSignal.timeout(7000) }
    );
    if (vRes.ok) {
      const vData = await vRes.json();
      for (const v of vData.items || []) detailMap.set(v.id, v);
    }
  } catch { /* fallback to snippet below */ }

  const videos = items.map((item: any) => {
    const id = item.contentDetails?.videoId || item.snippet?.resourceId?.videoId;
    const d = detailMap.get(id);
    const sn = d?.snippet || item.snippet;
    const dur = parseIsoDurationSec(d?.contentDetails?.duration || '');
    const liveStatus = sn?.liveBroadcastContent;
    return {
      id,
      title: sn?.title || 'Video',
      description: sn?.description || '',
      thumbnailUrl: sn?.thumbnails?.maxres?.url || sn?.thumbnails?.high?.url || sn?.thumbnails?.medium?.url || `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
      uploaderId: channelMeta?.id || sn?.channelId || '',
      uploaderName: channelMeta?.title || sn?.channelTitle || 'Creator',
      uploaderPhoto: channelMeta?.avatar || '',
      views: parseInt(d?.statistics?.viewCount || '0', 10),
      likes: parseInt(d?.statistics?.likeCount || '0', 10),
      duration: dur,
      durationString: liveStatus === 'live' ? 'LIVE' : formatDurationSec(dur),
      isLive: liveStatus === 'live',
      createdAt: new Date(sn?.publishedAt || Date.now()).getTime(),
    };
  });

  return { videos, nextPageToken: plData.nextPageToken || '' };
}

// Fetch YouTube Innertube browse continuation for zero-quota infinite channel scrolling
async function fetchBrowseContinuation(token: string): Promise<any | null> {
  try {
    const res = await fetch('https://www.youtube.com/youtubei/v1/browse?prettyPrint=false', {
      method: 'POST',
      headers: {
        ...YT_HEADERS,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        context: {
          client: {
            clientName: 'WEB',
            clientVersion: '2.20250101.00.00',
            hl: 'en',
            gl: 'US',
          },
        },
        continuation: token,
      }),
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

// Full Creator Channel endpoint with working tabs + full pagination (supports UC... & @handles)
app.get('/api/youtube/channel', async (req, res) => {
  const channelId = ((req.query['id'] as string) || '').trim();
  const tab = ((req.query['tab'] as string) || 'home').toLowerCase();
  const sort = ((req.query['sort'] as string) || 'latest').toLowerCase();
  const pageToken = ((req.query['pageToken'] as string) || '').trim();
  const apiKey = process.env['YOUTUBE_API_KEY'] || 'AIzaSyCiA1OKOBg9NQYaQ9jQJmBVgUVCdwuJhQM';

  if (!channelId || !isValidChannelId(channelId)) {
    res.status(400).json({ error: 'Invalid channel id' });
    return;
  }

  let channelMeta: any = null;
  let uploadsPlaylistId = '';

  // Fetch metadata + uploads playlist ID from Data API v3 (supports both UC... ID and @handle!)
  try {
    const idParam = channelId.startsWith('@')
      ? `forHandle=${encodeURIComponent(channelId.slice(1))}`
      : `id=${encodeURIComponent(channelId)}`;
    const apiRes = await fetch(
      `https://www.googleapis.com/youtube/v3/channels?part=snippet,statistics,brandingSettings,contentDetails&${idParam}&key=${apiKey}`,
      { signal: AbortSignal.timeout(5000) }
    );
    if (apiRes.ok) {
      const data = await apiRes.json();
      const item = data.items?.[0];
      if (item) {
        uploadsPlaylistId = item.contentDetails?.relatedPlaylists?.uploads || '';
        const subs = parseInt(item.statistics?.subscriberCount || '0', 10);
        const vids = parseInt(item.statistics?.videoCount || '0', 10);
        channelMeta = {
          id: item.id,
          title: item.snippet?.title || 'Creator',
          description: item.snippet?.description || '',
          handle: item.snippet?.customUrl || '',
          avatar: item.snippet?.thumbnails?.high?.url || item.snippet?.thumbnails?.medium?.url || item.snippet?.thumbnails?.default?.url || '',
          banner: item.brandingSettings?.image?.bannerExternalUrl || '',
          subscriberCount: subs,
          subscriberText: subs ? `${subs.toLocaleString()} subscribers` : '',
          videoCount: vids,
          videoCountText: vids ? `${vids.toLocaleString()} videos` : '',
          joinedDate: item.snippet?.publishedAt || '',
          viewCount: parseInt(item.statistics?.viewCount || '0', 10),
        };
        if (channelMeta.avatar) {
          channelAvatarCache.set(item.id, {
            photo: channelMeta.avatar,
            subs: channelMeta.subscriberCount,
            handle: channelMeta.handle,
            ts: Date.now(),
          });
        }
      }
    }
  } catch {
    // will fall back to ytInitialData
  }

  const extractVideosFromData = (data: any): any[] => {
    const found: { key: string; value: any }[] = [];
    collectNodesByKey(data, new Set(['videoRenderer', 'gridVideoRenderer']), found);
    const seen = new Set<string>();
    const list: any[] = [];
    const fallbackCh = { id: channelMeta?.id || channelId, name: channelMeta?.title || 'Creator', photo: channelMeta?.avatar || '' };
    for (const entry of found) {
      const parsed = extractVideoRenderer(entry.value, fallbackCh);
      if (!parsed || seen.has(parsed.id)) continue;
      seen.add(parsed.id);
      list.push(parsed);
      if (list.length >= 60) break;
    }
    return list;
  };

  try {
    // Handle continuation token pagination requests cleanly
    if (pageToken.startsWith('yt_cont:')) {
      const contData = await fetchBrowseContinuation(pageToken.slice('yt_cont:'.length));
      const nextCont = contData ? extractContinuationToken(contData) : '';
      const outToken = nextCont ? `yt_cont:${nextCont}` : '';
      if (tab === 'shorts') {
        res.json({ channel: channelMeta, videos: [], shorts: parseShortsFromData(contData, channelMeta), live: [], playlists: [], community: [], nextPageToken: outToken });
      } else if (tab === 'live') {
        res.json({ channel: channelMeta, videos: [], shorts: [], live: extractVideosFromData(contData), playlists: [], community: [], nextPageToken: outToken });
      } else {
        res.json({ channel: channelMeta, videos: extractVideosFromData(contData), shorts: [], live: [], playlists: [], community: [], nextPageToken: outToken });
      }
      return;
    }

    if (pageToken.startsWith('pl:') && uploadsPlaylistId) {
      const page = await fetchUploadsPlaylistPage(uploadsPlaylistId, pageToken.slice(3), apiKey, channelMeta);
      res.json({
        channel: channelMeta,
        videos: page.videos,
        shorts: [],
        live: [],
        playlists: [],
        community: [],
        nextPageToken: page.nextPageToken ? `pl:${page.nextPageToken}` : '',
      });
      return;
    }

    if (tab === 'home') {
      const [homeData, videosData, shortsData, playlistsData] = await Promise.all([
        fetchChannelPageData(channelId, ''),
        fetchChannelPageData(channelId, 'videos'),
        fetchChannelPageData(channelId, 'shorts'),
        fetchChannelPageData(channelId, 'playlists'),
      ]);

      const scrapedMeta = parseChannelMetaFromInitialData(homeData || videosData, channelId);
      if (!channelMeta) {
        channelMeta = scrapedMeta;
      } else if (scrapedMeta) {
        channelMeta.banner = channelMeta.banner || scrapedMeta.banner;
        channelMeta.handle = channelMeta.handle || scrapedMeta.handle;
        channelMeta.avatar = channelMeta.avatar || scrapedMeta.avatar;
        channelMeta.description = channelMeta.description || scrapedMeta.description;
      }

      let videos: any[] = [];
      let nextPageToken = '';
      if (uploadsPlaylistId) {
        const up = await fetchUploadsPlaylistPage(uploadsPlaylistId, '', apiKey, channelMeta);
        videos = up.videos;
        nextPageToken = up.nextPageToken ? `pl:${up.nextPageToken}` : '';
      }
      if (videos.length === 0) {
        videos = extractVideosFromData(videosData);
        if (videos.length === 0) videos = extractVideosFromData(homeData);
        const cont = extractContinuationToken(videosData || homeData);
        if (cont) nextPageToken = `yt_cont:${cont}`;
      }

      const shorts = parseShortsFromData(shortsData, channelMeta);
      const playlists = parsePlaylistsFromData(playlistsData, channelMeta);

      res.json({
        channel: channelMeta,
        videos: sortVideosList(videos, sort),
        shorts,
        playlists,
        live: [],
        community: [],
        nextPageToken,
      });
      return;
    }

    const subPathMap: Record<string, string> = {
      videos: 'videos',
      shorts: 'shorts',
      live: 'streams',
      playlists: 'playlists',
      community: 'community',
      about: 'about',
    };
    const subPath = subPathMap[tab] ?? 'videos';
    const pageData = await fetchChannelPageData(channelId, subPath);

    const scrapedMeta = parseChannelMetaFromInitialData(pageData, channelId);
    if (!channelMeta) {
      channelMeta = scrapedMeta;
    } else if (scrapedMeta) {
      channelMeta.banner = channelMeta.banner || scrapedMeta.banner;
      channelMeta.handle = channelMeta.handle || scrapedMeta.handle;
      channelMeta.avatar = channelMeta.avatar || scrapedMeta.avatar;
      channelMeta.description = channelMeta.description || scrapedMeta.description;
    }

    let videos: any[] = [];
    let shorts: any[] = [];
    let live: any[] = [];
    let playlists: any[] = [];
    let community: any[] = [];
    let nextPageToken = '';

    if (tab === 'videos') {
      // Prefer official uploads playlist (50 videos/page with full stats + true pagination!)
      if (uploadsPlaylistId && sort !== 'popular') {
        const up = await fetchUploadsPlaylistPage(uploadsPlaylistId, '', apiKey, channelMeta);
        if (up.videos.length > 0) {
          videos = sort === 'oldest' ? [...up.videos].reverse() : up.videos;
          nextPageToken = up.nextPageToken ? `pl:${up.nextPageToken}` : '';
        }
      }
      if (videos.length === 0) {
        videos = sortVideosList(extractVideosFromData(pageData), sort);
        const cont = extractContinuationToken(pageData);
        if (cont) nextPageToken = `yt_cont:${cont}`;
      }
      if (videos.length === 0 && (channelMeta?.id || channelId).startsWith('UC')) {
        try {
          const resolvedId = channelMeta?.id || channelId;
          const order = sort === 'popular' ? 'viewCount' : 'date';
          const sRes = await fetch(
            `https://www.googleapis.com/youtube/v3/search?part=snippet&channelId=${encodeURIComponent(resolvedId)}&maxResults=50&order=${order}&type=video&key=${apiKey}`,
            { signal: AbortSignal.timeout(6000) }
          );
          if (sRes.ok) {
            const sData = await sRes.json();
            videos = (sData.items || [])
              .filter((i: any) => i.id?.videoId)
              .map((i: any) => ({
                id: i.id.videoId,
                title: i.snippet?.title || 'Video',
                description: i.snippet?.description || '',
                thumbnailUrl: i.snippet?.thumbnails?.high?.url || i.snippet?.thumbnails?.medium?.url || `https://i.ytimg.com/vi/${i.id.videoId}/hqdefault.jpg`,
                uploaderId: resolvedId,
                uploaderName: channelMeta?.title || i.snippet?.channelTitle || 'Creator',
                uploaderPhoto: channelMeta?.avatar || '',
                views: 0,
                duration: 0,
                durationString: '',
                createdAt: new Date(i.snippet?.publishedAt || Date.now()).getTime(),
              }));
          }
        } catch { /* ignore */ }
      }
    } else if (tab === 'shorts') {
      shorts = parseShortsFromData(pageData, channelMeta);
      const cont = extractContinuationToken(pageData);
      if (cont) nextPageToken = `yt_cont:${cont}`;
    } else if (tab === 'live') {
      live = extractVideosFromData(pageData);
      const cont = extractContinuationToken(pageData);
      if (cont) nextPageToken = `yt_cont:${cont}`;
    } else if (tab === 'playlists') {
      playlists = parsePlaylistsFromData(pageData, channelMeta);
      if (playlists.length === 0 && (channelMeta?.id || channelId).startsWith('UC')) {
        try {
          const resolvedId = channelMeta?.id || channelId;
          const pRes = await fetch(
            `https://www.googleapis.com/youtube/v3/playlists?part=snippet,contentDetails&channelId=${encodeURIComponent(resolvedId)}&maxResults=50&key=${apiKey}`,
            { signal: AbortSignal.timeout(5000) }
          );
          if (pRes.ok) {
            const pData = await pRes.json();
            playlists = (pData.items || []).map((p: any) => ({
              id: p.id,
              title: p.snippet?.title || 'Playlist',
              thumbnailUrl: p.snippet?.thumbnails?.high?.url || p.snippet?.thumbnails?.medium?.url || '',
              videoCount: p.contentDetails?.itemCount || 0,
              videoCountText: `${p.contentDetails?.itemCount || 0} videos`,
              uploaderName: channelMeta?.title || 'Creator',
              uploaderId: resolvedId,
            }));
          }
        } catch { /* ignore */ }
      }
    } else if (tab === 'community') {
      community = parseCommunityFromData(pageData, channelMeta);
    }

    res.json({ channel: channelMeta, videos, shorts, live, playlists, community, nextPageToken });
  } catch (err) {
    console.warn('Channel endpoint error:', err);
    res.json({ channel: channelMeta, videos: [], shorts: [], live: [], playlists: [], community: [], nextPageToken: '' });
  }
});

// Helper to parse Innertube comment renderers (zero-quota fallback)
function parseInnertubeComments(data: any, videoId: string): { comments: any[]; continuation: string } {
  const comments: any[] = [];
  const found: { key: string; value: any }[] = [];
  collectNodesByKey(data, new Set(['commentEntityPayload', 'commentRenderer']), found, 20);
  const seen = new Set<string>();

  for (const entry of found) {
    if (entry.key === 'commentEntityPayload') {
      const p = entry.value;
      const cid = p.properties?.commentId;
      if (!cid || seen.has(cid)) continue;
      seen.add(cid);
      const author = p.author || {};
      const toolbar = p.toolbar || {};
      comments.push({
        id: cid,
        videoId,
        authorId: author.channelId || '',
        authorName: author.displayName || 'Viewer',
        authorPhoto: author.avatarThumbnailUrl || '',
        content: p.properties?.content?.content || '',
        likes: parseCompactCount(toolbar.likeCountNotliked || toolbar.likeCountLiked || '0'),
        createdAt: parseRelativeTimeApprox(p.properties?.publishedTime || ''),
        publishedTimeText: p.properties?.publishedTime || '',
        replyCount: parseCompactCount(toolbar.replyCount || '0'),
        replies: [],
      });
    } else if (entry.key === 'commentRenderer') {
      const c = entry.value;
      const cid = c.commentId;
      if (!cid || seen.has(cid)) continue;
      seen.add(cid);
      const thumbs = c.authorThumbnail?.thumbnails || [];
      comments.push({
        id: cid,
        videoId,
        authorId: c.authorEndpoint?.browseEndpoint?.browseId || '',
        authorName: getRunsText(c.authorText) || 'Viewer',
        authorPhoto: thumbs[thumbs.length - 1]?.url || '',
        content: getRunsText(c.contentText),
        likes: parseCompactCount(getRunsText(c.voteCount) || '0'),
        createdAt: parseRelativeTimeApprox(getRunsText(c.publishedTimeText) || ''),
        publishedTimeText: getRunsText(c.publishedTimeText) || '',
        replyCount: c.replyCount || 0,
        replies: [],
      });
    }
  }

  let continuation = '';
  const contItems: { key: string; value: any }[] = [];
  collectNodesByKey(data, new Set(['continuationItemRenderer']), contItems, 18);
  for (const ci of contItems) {
    const tok = ci.value?.continuationEndpoint?.continuationCommand?.token;
    if (typeof tok === 'string' && tok.length > 10) {
      continuation = tok;
      break;
    }
  }

  return { comments, continuation };
}

// Resilient Comments endpoint: YouTube Data API v3 (with replies & pagination) -> Innertube Zero-Quota fallback
app.get('/api/youtube/comments', async (req, res) => {
  const videoId = ((req.query['videoId'] as string) || '').trim();
  const pageToken = ((req.query['pageToken'] as string) || '').trim();
  const order = (req.query['order'] as string) === 'time' ? 'time' : 'relevance';
  const maxResults = Math.min(Math.max(parseInt((req.query['maxResults'] as string) || '50', 10), 1), 100);
  const apiKey = process.env['YOUTUBE_API_KEY'] || 'AIzaSyCiA1OKOBg9NQYaQ9jQJmBVgUVCdwuJhQM';

  if (!/^[A-Za-z0-9_-]{11}$/.test(videoId)) {
    res.status(400).json({ comments: [], nextPageToken: '' });
    return;
  }

  // Continuation via zero-quota Innertube
  if (pageToken.startsWith('yt_cont:')) {
    try {
      const nextRes = await fetch('https://www.youtube.com/youtubei/v1/next?prettyPrint=false', {
        method: 'POST',
        headers: { ...YT_HEADERS, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          context: { client: { clientName: 'WEB', clientVersion: '2.20250101.00.00', hl: 'en', gl: 'US' } },
          continuation: pageToken.slice('yt_cont:'.length),
        }),
        signal: AbortSignal.timeout(8000),
      });
      if (nextRes.ok) {
        const parsed = parseInnertubeComments(await nextRes.json(), videoId);
        res.json({
          comments: parsed.comments,
          nextPageToken: parsed.continuation ? `yt_cont:${parsed.continuation}` : '',
          source: 'innertube',
        });
        return;
      }
    } catch { /* fall through */ }
    res.json({ comments: [], nextPageToken: '' });
    return;
  }

  // Tier 1: YouTube Data API v3 (includes real replies & plainText formatting!)
  try {
    const ptParam = pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : '';
    const apiRes = await fetch(
      `https://www.googleapis.com/youtube/v3/commentThreads?part=snippet,replies&videoId=${encodeURIComponent(videoId)}&maxResults=${maxResults}&order=${order}&textFormat=plainText${ptParam}&key=${apiKey}`,
      { signal: AbortSignal.timeout(7000) }
    );
    if (apiRes.ok) {
      const data = await apiRes.json();
      const comments = (data.items || []).map((item: any) => {
        const top = item.snippet?.topLevelComment;
        const s = top?.snippet || {};
        const replies = (item.replies?.comments || []).map((r: any) => {
          const rs = r.snippet || {};
          return {
            id: r.id,
            authorId: rs.authorChannelId?.value || '',
            authorName: rs.authorDisplayName || 'Viewer',
            authorPhoto: rs.authorProfileImageUrl || '',
            content: rs.textDisplay || rs.textOriginal || '',
            likes: rs.likeCount || 0,
            createdAt: rs.publishedAt ? new Date(rs.publishedAt).getTime() : Date.now(),
          };
        });
        return {
          id: top?.id || item.id,
          threadId: item.id,
          videoId: s.videoId || videoId,
          authorId: s.authorChannelId?.value || '',
          authorName: s.authorDisplayName || 'Viewer',
          authorPhoto: s.authorProfileImageUrl || '',
          content: s.textDisplay || s.textOriginal || '',
          likes: s.likeCount || 0,
          createdAt: s.publishedAt ? new Date(s.publishedAt).getTime() : Date.now(),
          replyCount: item.snippet?.totalReplyCount || replies.length,
          replies,
        };
      });
      res.json({ comments, nextPageToken: data.nextPageToken || '', source: 'api' });
      return;
    }
  } catch {
    // Fallback to zero-quota Innertube scraper below
  }

  // Tier 2: Zero-quota watch page + Innertube /next comments extractor
  try {
    const htmlRes = await fetch(`https://www.youtube.com/watch?v=${videoId}`, {
      headers: YT_HEADERS,
      signal: AbortSignal.timeout(8000),
    });
    if (htmlRes.ok) {
      const html = await htmlRes.text();
      const initial = extractBalancedJson(html, 'var ytInitialData = ', '{');
      if (initial) {
        const sectionFound: { key: string; value: any }[] = [];
        collectNodesByKey(initial, new Set(['itemSectionRenderer']), sectionFound, 16);
        let commentToken = '';
        for (const sec of sectionFound) {
          const idAttr = sec.value?.sectionIdentifier || sec.value?.targetId || '';
          if (idAttr.includes('comment')) {
            commentToken = extractContinuationToken(sec.value);
            if (commentToken) break;
          }
        }
        if (commentToken) {
          const nextRes = await fetch('https://www.youtube.com/youtubei/v1/next?prettyPrint=false', {
            method: 'POST',
            headers: { ...YT_HEADERS, 'Content-Type': 'application/json' },
            body: JSON.stringify({
              context: { client: { clientName: 'WEB', clientVersion: '2.20250101.00.00', hl: 'en', gl: 'US' } },
              continuation: commentToken,
            }),
            signal: AbortSignal.timeout(8000),
          });
          if (nextRes.ok) {
            const parsed = parseInnertubeComments(await nextRes.json(), videoId);
            res.json({
              comments: parsed.comments,
              nextPageToken: parsed.continuation ? `yt_cont:${parsed.continuation}` : '',
              source: 'innertube',
            });
            return;
          }
        }
      }
    }
  } catch { /* ignore */ }

  res.json({ comments: [], nextPageToken: '', source: 'empty' });
});

// ---- Client-Token Bearer Authenticated YouTube OAuth Action Proxies (Zero Browser CORS Issues!) ----

app.get('/api/youtube/me', async (req, res) => {
  const token = getBearerToken(req);
  if (!token) {
    res.status(401).json({ error: 'Missing Authorization Bearer token.' });
    return;
  }

  let grantedScopes: string[] = [];
  try {
    const infoRes = await fetch(`https://oauth2.googleapis.com/tokeninfo?access_token=${encodeURIComponent(token)}`, {
      signal: AbortSignal.timeout(4500),
    });
    if (infoRes.ok) {
      const info = await infoRes.json();
      grantedScopes = String(info.scope || '').split(/\s+/).filter(Boolean);
    }
  } catch { /* ignore */ }

  const hasUploadScope = grantedScopes.length === 0 || grantedScopes.some((s) => s.includes('youtube.upload') || s.endsWith('/auth/youtube'));
  const hasManageScope = grantedScopes.length === 0 || grantedScopes.some((s) => s.includes('youtube.force-ssl') || s.endsWith('/auth/youtube'));

  try {
    const chRes = await fetch('https://www.googleapis.com/youtube/v3/channels?part=snippet,statistics&mine=true', {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(6000),
    });
    if (!chRes.ok) {
      const errJson = await chRes.json().catch(() => null);
      res.status(chRes.status).json({
        error: parseApiErrorDetails(chRes.status, errJson),
        grantedScopes,
        hasUploadScope,
        hasManageScope,
      });
      return;
    }
    const data = await chRes.json();
    const item = data.items?.[0];
    if (!item) {
      res.json({
        channel: null,
        grantedScopes,
        hasUploadScope,
        hasManageScope,
        warning: 'No YouTube channel found on this Google account. Visit youtube.com and click "Create a channel" first.',
      });
      return;
    }
    res.json({
      channel: {
        id: item.id,
        title: item.snippet?.title || 'YouTube Channel',
        handle: item.snippet?.customUrl || '',
        avatar: item.snippet?.thumbnails?.medium?.url || item.snippet?.thumbnails?.default?.url || '',
        subscriberCount: parseInt(item.statistics?.subscriberCount || '0', 10),
        videoCount: parseInt(item.statistics?.videoCount || '0', 10),
      },
      grantedScopes,
      hasUploadScope,
      hasManageScope,
      warning: !hasUploadScope || !hasManageScope
        ? 'Some YouTube permissions were unchecked during sign-in. Disconnect and sign in again to allow uploads, likes, and comments.'
        : undefined,
    });
  } catch (e: any) {
    res.status(502).json({ error: e?.message || 'Failed contacting YouTube.' });
  }
});

app.post('/api/youtube/upload-session', async (req, res) => {
  const token = getBearerToken(req);
  if (!token) {
    res.status(401).json({ error: 'Please sign in with Google before uploading to YouTube.' });
    return;
  }

  const { title, description, tags, privacyStatus, categoryId, madeForKids, fileSize, mimeType } = req.body || {};
  if (!title || !fileSize) {
    res.status(400).json({ error: 'Video title and file size are required.' });
    return;
  }

  try {
    const initRes = await fetch(
      'https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json; charset=UTF-8',
          'X-Upload-Content-Length': String(fileSize),
          'X-Upload-Content-Type': String(mimeType || 'video/mp4'),
        },
        body: JSON.stringify({
          snippet: {
            title: String(title).trim().slice(0, 100),
            description: String(description || '').trim().slice(0, 5000),
            tags: Array.isArray(tags) ? tags.slice(0, 20) : [],
            categoryId: String(categoryId || '22'),
          },
          status: {
            privacyStatus: ['public', 'unlisted', 'private'].includes(privacyStatus) ? privacyStatus : 'unlisted',
            selfDeclaredMadeForKids: !!madeForKids,
          },
        }),
        signal: AbortSignal.timeout(10000),
      }
    );

    if (!initRes.ok) {
      const errJson = await initRes.json().catch(() => null);
      res.status(initRes.status).json({ error: parseApiErrorDetails(initRes.status, errJson) });
      return;
    }

    const uploadUrl = initRes.headers.get('location') || initRes.headers.get('Location');
    if (!uploadUrl) {
      res.status(502).json({ error: 'YouTube did not return an upload session URL.' });
      return;
    }

    res.json({ uploadUrl });
  } catch (e: any) {
    res.status(502).json({ error: e?.message || 'Could not start YouTube upload session.' });
  }
});

// Stream raw video binary straight through server to Google's upload session (CORS-proof fallback)
app.put('/api/youtube/upload-proxy', async (req, res) => {
  const token = getBearerToken(req);
  const target = String(req.query['target'] || '');
  if (!token) {
    res.status(401).json({ error: 'Missing Authorization Bearer token.' });
    return;
  }
  try {
    const parsed = new URL(target);
    if (parsed.protocol !== 'https:' || parsed.hostname !== 'www.googleapis.com' || !parsed.pathname.startsWith('/upload/youtube/v3/videos')) {
      res.status(400).json({ error: 'Invalid upload target URL.' });
      return;
    }

    const upstreamRes = await fetch(target, {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': String(req.headers['content-type'] || 'video/mp4'),
        ...(req.headers['content-length'] ? { 'Content-Length': String(req.headers['content-length']) } : {}),
      },
      // @ts-expect-error Node fetch supports streaming IncomingMessage with duplex: 'half'
      body: req,
      duplex: 'half',
    });

    const text = await upstreamRes.text();
    let json: any = null;
    try { json = JSON.parse(text); } catch { /* ignore */ }
    if (!upstreamRes.ok) {
      res.status(upstreamRes.status).json({ error: parseApiErrorDetails(upstreamRes.status, json) });
      return;
    }
    res.json(json || { ok: true });
  } catch (e: any) {
    res.status(502).json({ error: e?.message || 'Server upload proxy failed.' });
  }
});

app.post('/api/youtube/thumbnail-proxy', async (req, res) => {
  const token = getBearerToken(req);
  const videoId = String(req.query['videoId'] || '');
  if (!token || !/^[A-Za-z0-9_-]{11}$/.test(videoId)) {
    res.status(400).json({ error: 'Invalid request' });
    return;
  }
  try {
    const upstreamRes = await fetch(
      `https://www.googleapis.com/upload/youtube/v3/thumbnails/set?videoId=${encodeURIComponent(videoId)}`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': String(req.headers['content-type'] || 'image/jpeg'),
        },
        // @ts-expect-error Node fetch supports streaming IncomingMessage with duplex: 'half'
        body: req,
        duplex: 'half',
      }
    );
    if (!upstreamRes.ok) {
      const errJson = await upstreamRes.json().catch(() => null);
      res.status(upstreamRes.status).json({ error: parseApiErrorDetails(upstreamRes.status, errJson) });
      return;
    }
    res.json({ ok: true });
  } catch (e: any) {
    res.status(502).json({ error: e?.message || 'Thumbnail upload failed.' });
  }
});

app.post('/api/youtube/rate', async (req, res) => {
  const token = getBearerToken(req);
  if (!token) {
    res.status(401).json({ error: 'Please sign in with Google to sync likes to YouTube.' });
    return;
  }
  const { videoId, rating } = req.body || {};
  if (!/^[A-Za-z0-9_-]{11}$/.test(String(videoId || '')) || !['like', 'dislike', 'none'].includes(rating)) {
    res.status(400).json({ error: 'Invalid videoId or rating.' });
    return;
  }
  try {
    const ytRes = await fetch(
      `https://www.googleapis.com/youtube/v3/videos/rate?id=${encodeURIComponent(videoId)}&rating=${rating}`,
      { method: 'POST', headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(6000) }
    );
    if (ytRes.status === 204 || ytRes.ok) {
      res.json({ ok: true });
      return;
    }
    const errJson = await ytRes.json().catch(() => null);
    res.status(ytRes.status).json({ error: parseApiErrorDetails(ytRes.status, errJson) });
  } catch (e: any) {
    res.status(502).json({ error: e?.message || 'Rating request failed.' });
  }
});

app.post('/api/youtube/comment', async (req, res) => {
  const token = getBearerToken(req);
  if (!token) {
    res.status(401).json({ error: 'Please sign in with Google to post comments to YouTube.' });
    return;
  }
  const { videoId, text } = req.body || {};
  if (!/^[A-Za-z0-9_-]{11}$/.test(String(videoId || '')) || !String(text || '').trim()) {
    res.status(400).json({ error: 'Invalid videoId or empty comment.' });
    return;
  }
  try {
    const ytRes = await fetch('https://www.googleapis.com/youtube/v3/commentThreads?part=snippet', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        snippet: {
          videoId,
          topLevelComment: { snippet: { textOriginal: String(text).trim() } },
        },
      }),
      signal: AbortSignal.timeout(8000),
    });
    if (!ytRes.ok) {
      const errJson = await ytRes.json().catch(() => null);
      res.status(ytRes.status).json({ error: parseApiErrorDetails(ytRes.status, errJson) });
      return;
    }
    const data = await ytRes.json();
    const top = data.snippet?.topLevelComment;
    const s = top?.snippet || {};
    res.json({
      ok: true,
      comment: {
        id: top?.id || data.id || 'yt_' + Date.now(),
        threadId: data.id,
        videoId,
        authorId: s.authorChannelId?.value || '',
        authorName: s.authorDisplayName || 'You',
        authorPhoto: s.authorProfileImageUrl || '',
        content: s.textDisplay || String(text).trim(),
        likes: 0,
        createdAt: s.publishedAt ? new Date(s.publishedAt).getTime() : Date.now(),
        replyCount: 0,
        replies: [],
        syncedToYouTube: true,
      },
    });
  } catch (e: any) {
    res.status(502).json({ error: e?.message || 'Comment post failed.' });
  }
});

app.post('/api/youtube/reply', async (req, res) => {
  const token = getBearerToken(req);
  if (!token) {
    res.status(401).json({ error: 'Please sign in with Google to reply on YouTube.' });
    return;
  }
  const { parentId, text } = req.body || {};
  if (!parentId || !String(text || '').trim()) {
    res.status(400).json({ error: 'Invalid parentId or empty reply.' });
    return;
  }
  try {
    const ytRes = await fetch('https://www.googleapis.com/youtube/v3/comments?part=snippet', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        snippet: { parentId: String(parentId), textOriginal: String(text).trim() },
      }),
      signal: AbortSignal.timeout(8000),
    });
    if (!ytRes.ok) {
      const errJson = await ytRes.json().catch(() => null);
      res.status(ytRes.status).json({ error: parseApiErrorDetails(ytRes.status, errJson) });
      return;
    }
    const data = await ytRes.json();
    const s = data.snippet || {};
    res.json({
      ok: true,
      reply: {
        id: data.id || 'yt_r_' + Date.now(),
        authorId: s.authorChannelId?.value || '',
        authorName: s.authorDisplayName || 'You',
        authorPhoto: s.authorProfileImageUrl || '',
        content: s.textDisplay || String(text).trim(),
        likes: 0,
        createdAt: s.publishedAt ? new Date(s.publishedAt).getTime() : Date.now(),
      },
    });
  } catch (e: any) {
    res.status(502).json({ error: e?.message || 'Reply post failed.' });
  }
});

app.post('/api/youtube/subscribe', async (req, res) => {
  const token = getBearerToken(req);
  if (!token) {
    res.status(401).json({ error: 'Please sign in with Google to sync subscriptions.' });
    return;
  }
  const { channelId, subscribe } = req.body || {};
  if (!channelId || !String(channelId).startsWith('UC')) {
    res.status(400).json({ error: 'Invalid YouTube channel ID.' });
    return;
  }
  try {
    if (subscribe) {
      const ytRes = await fetch('https://www.googleapis.com/youtube/v3/subscriptions?part=snippet', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ snippet: { resourceId: { kind: 'youtube#channel', channelId } } }),
        signal: AbortSignal.timeout(6000),
      });
      if (ytRes.ok) {
        res.json({ ok: true });
        return;
      }
      const errJson = await ytRes.json().catch(() => null);
      res.status(ytRes.status).json({ error: parseApiErrorDetails(ytRes.status, errJson) });
    } else {
      const lookup = await fetch(
        `https://www.googleapis.com/youtube/v3/subscriptions?part=id&forChannelId=${encodeURIComponent(channelId)}&mine=true`,
        { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(6000) }
      );
      if (!lookup.ok) {
        const errJson = await lookup.json().catch(() => null);
        res.status(lookup.status).json({ error: parseApiErrorDetails(lookup.status, errJson) });
        return;
      }
      const data = await lookup.json();
      const subId = data.items?.[0]?.id;
      if (!subId) {
        res.json({ ok: true });
        return;
      }
      const del = await fetch(
        `https://www.googleapis.com/youtube/v3/subscriptions?id=${encodeURIComponent(subId)}`,
        { method: 'DELETE', headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(6000) }
      );
      res.json({ ok: del.ok || del.status === 204 });
    }
  } catch (e: any) {
    res.status(502).json({ error: e?.message || 'Subscription sync failed.' });
  }
});

// Authenticated user's OWN uploaded YouTube videos (includes public, unlisted, and private)
app.get('/api/youtube/my-videos', async (req, res) => {
  const token = getBearerToken(req);
  if (!token) {
    res.status(401).json({ error: 'Please sign in with Google to view your YouTube channel videos.' });
    return;
  }
  const pageToken = ((req.query['pageToken'] as string) || '').trim();
  try {
    const chRes = await fetch(
      'https://www.googleapis.com/youtube/v3/channels?part=snippet,contentDetails,statistics&mine=true',
      { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(6000) }
    );
    if (!chRes.ok) {
      const errJson = await chRes.json().catch(() => null);
      res.status(chRes.status).json({ error: parseApiErrorDetails(chRes.status, errJson) });
      return;
    }
    const chData = await chRes.json();
    const chItem = chData.items?.[0];
    if (!chItem) {
      res.json({ channel: null, videos: [], nextPageToken: '' });
      return;
    }
    const uploadsPlaylistId = chItem.contentDetails?.relatedPlaylists?.uploads || '';
    if (!uploadsPlaylistId) {
      res.json({ channel: chItem.snippet, videos: [], nextPageToken: '' });
      return;
    }
    const ptParam = pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : '';
    const plRes = await fetch(
      `https://www.googleapis.com/youtube/v3/playlistItems?part=snippet,contentDetails,status&playlistId=${encodeURIComponent(uploadsPlaylistId)}&maxResults=50${ptParam}`,
      { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(7000) }
    );
    if (!plRes.ok) {
      const errJson = await plRes.json().catch(() => null);
      res.status(plRes.status).json({ error: parseApiErrorDetails(plRes.status, errJson) });
      return;
    }
    const plData = await plRes.json();
    const items = (plData.items || []).filter((i: any) => i.contentDetails?.videoId || i.snippet?.resourceId?.videoId);
    const ids = items.map((i: any) => i.contentDetails?.videoId || i.snippet?.resourceId?.videoId);

    const detailMap = new Map<string, any>();
    if (ids.length > 0) {
      const vRes = await fetch(
        `https://www.googleapis.com/youtube/v3/videos?part=snippet,statistics,contentDetails,status&id=${ids.join(',')}`,
        { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(7000) }
      );
      if (vRes.ok) {
        const vData = await vRes.json();
        for (const v of vData.items || []) detailMap.set(v.id, v);
      }
    }

    const chAvatar = chItem.snippet?.thumbnails?.medium?.url || chItem.snippet?.thumbnails?.default?.url || '';
    const videos = items.map((item: any) => {
      const id = item.contentDetails?.videoId || item.snippet?.resourceId?.videoId;
      const d = detailMap.get(id);
      const sn = d?.snippet || item.snippet;
      const dur = parseIsoDurationSec(d?.contentDetails?.duration || '');
      return {
        id,
        title: sn?.title || 'Untitled Video',
        description: sn?.description || '',
        thumbnailUrl: sn?.thumbnails?.maxres?.url || sn?.thumbnails?.high?.url || sn?.thumbnails?.medium?.url || `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
        uploaderId: chItem.id,
        uploaderName: chItem.snippet?.title || 'You',
        uploaderPhoto: chAvatar,
        views: parseInt(d?.statistics?.viewCount || '0', 10),
        likes: parseInt(d?.statistics?.likeCount || '0', 10),
        commentCount: parseInt(d?.statistics?.commentCount || '0', 10),
        duration: dur,
        durationString: formatDurationSec(dur),
        privacyStatus: d?.status?.privacyStatus || item.status?.privacyStatus || 'public',
        createdAt: new Date(sn?.publishedAt || Date.now()).getTime(),
      };
    });

    res.json({
      channel: {
        id: chItem.id,
        title: chItem.snippet?.title || 'Your Channel',
        handle: chItem.snippet?.customUrl || '',
        avatar: chAvatar,
        subscriberCount: parseInt(chItem.statistics?.subscriberCount || '0', 10),
        videoCount: parseInt(chItem.statistics?.videoCount || '0', 10),
        viewCount: parseInt(chItem.statistics?.viewCount || '0', 10),
      },
      videos,
      nextPageToken: plData.nextPageToken || '',
    });
  } catch (e: any) {
    res.status(502).json({ error: e?.message || 'Failed loading your channel videos.' });
  }
});

// Helper to safely decode HTML/XML entities in YouTube captions
function decodeCaptionEntities(input: string): string {
  return String(input || '')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#(\d+);/g, (_, dec) => {
      const code = parseInt(dec, 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    })
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    })
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// Validate caption track URL strictly against YouTube hosts to avoid SSRF
function isSafeYouTubeCaptionUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    return host === 'www.youtube.com' || host === 'youtube.com' || host.endsWith('.youtube.com');
  } catch {
    return false;
  }
}

// Safely extract a balanced JSON array following a marker such as `"captionTracks":`
function extractJsonArrayAfterKey(text: string, marker: string): any[] | null {
  const idx = text.indexOf(marker);
  if (idx === -1) return null;
  const start = text.indexOf('[', idx + marker.length);
  if (start === -1) return null;

  let depth = 0;
  let inString = false;
  let escaped = false;

  for (let i = start; i < text.length; i++) {
    const ch = text[i];
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }
    if (ch === '"') {
      inString = true;
    } else if (ch === '[') {
      depth++;
    } else if (ch === ']') {
      depth--;
      if (depth === 0) {
        try {
          const parsed = JSON.parse(text.slice(start, i + 1));
          return Array.isArray(parsed) ? parsed : null;
        } catch {
          return null;
        }
      }
    }
  }
  return null;
}

// Parse timedtext payloads in either JSON3 or XML format
function parseTimedTextCues(raw: string): { text: string; start: number; end: number }[] {
  const trimmed = (raw || '').trim();
  if (!trimmed) return [];

  // JSON3 format
  if (trimmed.startsWith('{')) {
    try {
      const json = JSON.parse(trimmed);
      const events = Array.isArray(json?.events) ? json.events : [];
      const cues: { text: string; start: number; end: number }[] = [];
      for (const ev of events) {
        if (!Array.isArray(ev?.segs) || typeof ev?.tStartMs !== 'number') continue;
        const text = decodeCaptionEntities(ev.segs.map((s: any) => s?.utf8 || '').join(''));
        if (!text) continue;
        const start = +(ev.tStartMs / 1000).toFixed(2);
        const durMs = typeof ev.dDurationMs === 'number' && ev.dDurationMs > 0 ? ev.dDurationMs : 2800;
        const end = +((ev.tStartMs + durMs) / 1000).toFixed(2);
        cues.push({ text, start, end });
      }
      return cues;
    } catch {
      return [];
    }
  }

  // XML <text start=".." dur="..">...</text> or <p t=".." d="..">...</p>
  const cues: { text: string; start: number; end: number }[] = [];
  const textRegex = /<text\s+[^>]*start="([\d.]+)"(?:[^>]*dur="([\d.]+)")?[^>]*>([\s\S]*?)<\/text>/g;
  let m: RegExpExecArray | null;
  while ((m = textRegex.exec(trimmed)) !== null) {
    const start = parseFloat(m[1]);
    const dur = m[2] ? parseFloat(m[2]) : 2.8;
    const text = decodeCaptionEntities(m[3]);
    if (text && Number.isFinite(start)) {
      cues.push({
        text,
        start: +start.toFixed(2),
        end: +(start + (Number.isFinite(dur) && dur > 0 ? dur : 2.8)).toFixed(2)
      });
    }
  }

  if (cues.length === 0) {
    const pRegex = /<p\s+[^>]*t="(\d+)"(?:[^>]*d="(\d+)")?[^>]*>([\s\S]*?)<\/p>/g;
    while ((m = pRegex.exec(trimmed)) !== null) {
      const startMs = parseInt(m[1], 10);
      const durMs = m[2] ? parseInt(m[2], 10) : 2800;
      const text = decodeCaptionEntities(m[3]);
      if (text && Number.isFinite(startMs)) {
        cues.push({
          text,
          start: +(startMs / 1000).toFixed(2),
          end: +((startMs + (Number.isFinite(durMs) && durMs > 0 ? durMs : 2800)) / 1000).toFixed(2)
        });
      }
    }
  }

  return cues;
}

function pickBestCaptionTrack(tracks: any[], preferredLang: string): any | null {
  if (!Array.isArray(tracks) || tracks.length === 0) return null;
  const pref = (preferredLang || 'en').toLowerCase();
  const basePref = pref.split('-')[0];

  const exact = tracks.find(t => (t.languageCode || '').toLowerCase() === pref && t.kind !== 'asr')
    || tracks.find(t => (t.languageCode || '').toLowerCase() === pref);
  if (exact) return exact;

  const base = tracks.find(t => (t.languageCode || '').toLowerCase().split('-')[0] === basePref && t.kind !== 'asr')
    || tracks.find(t => (t.languageCode || '').toLowerCase().split('-')[0] === basePref);
  if (base) return base;

  const eng = tracks.find(t => (t.languageCode || '').toLowerCase().startsWith('en'));
  return eng || tracks[0];
}

async function fetchTrackTimedText(baseUrl: string): Promise<{ text: string; start: number; end: number }[]> {
  if (!baseUrl || !isSafeYouTubeCaptionUrl(baseUrl)) return [];

  const jsonUrl = baseUrl.includes('fmt=') ? baseUrl : `${baseUrl}&fmt=json3`;
  try {
    const r = await fetch(jsonUrl, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
        'Accept-Language': 'en-US,en;q=0.9'
      },
      signal: AbortSignal.timeout(4500)
    });
    if (r.ok) {
      const parsed = parseTimedTextCues(await r.text());
      if (parsed.length > 0) return parsed;
    }
  } catch {
    // try raw XML fallback
  }

  try {
    const r = await fetch(baseUrl, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
        'Accept-Language': 'en-US,en;q=0.9'
      },
      signal: AbortSignal.timeout(4500)
    });
    if (r.ok) {
      return parseTimedTextCues(await r.text());
    }
  } catch {
    // ignore
  }
  return [];
}

// YouTube captions & languages extraction endpoint (real captions only — zero fabricated dialogue)
app.get('/api/youtube/captions', async (req, res) => {
  const videoId = ((req.query['id'] as string) || '').trim();
  const lang = ((req.query['lang'] as string) || '').trim();
  if (!videoId || !/^[A-Za-z0-9_-]{6,24}$/.test(videoId)) {
    res.json({ languages: [], cues: [], videoId: '', source: 'none', hasNativeTracks: false });
    return;
  }

  const languages: { value: string; label: string; kind?: string }[] = [];
  let cues: { text: string; start: number; end: number }[] = [];
  let rawTracks: any[] = [];
  let source: 'transcript' | 'timedtext' | 'none' = 'none';

  // Step 1: Try real transcript cues via youtube-transcript
  try {
    const transcriptPromise = lang && lang !== 'off'
      ? YoutubeTranscript.fetchTranscript(videoId, { lang })
      : YoutubeTranscript.fetchTranscript(videoId);
    const rawTranscript = await Promise.race([
      transcriptPromise,
      new Promise<any[]>((_, reject) => setTimeout(() => reject(new Error('timeout')), 4000))
    ]);

    if (Array.isArray(rawTranscript) && rawTranscript.length > 0) {
      cues = rawTranscript
        .filter((item: any) => item?.text)
        .map((item: any) => ({
          text: decodeCaptionEntities(String(item.text)),
          start: +(item.offset / 1000).toFixed(2),
          end: +((item.offset + item.duration) / 1000).toFixed(2)
        }))
        .filter((c) => c.text.length > 0);
      if (cues.length > 0) {
        source = 'transcript';
      }
    }
  } catch {
    if (lang && lang !== 'en' && lang !== 'off') {
      try {
        const fallbackTranscript = await Promise.race([
          YoutubeTranscript.fetchTranscript(videoId),
          new Promise<any[]>((_, reject) => setTimeout(() => reject(new Error('timeout')), 3500))
        ]);
        if (Array.isArray(fallbackTranscript) && fallbackTranscript.length > 0) {
          cues = fallbackTranscript
            .filter((item: any) => item?.text)
            .map((item: any) => ({
              text: decodeCaptionEntities(String(item.text)),
              start: +(item.offset / 1000).toFixed(2),
              end: +((item.offset + item.duration) / 1000).toFixed(2)
            }))
            .filter((c) => c.text.length > 0);
          if (cues.length > 0) {
            source = 'transcript';
          }
        }
      } catch {
        // continue to timedtext extraction
      }
    }
  }

  // Step 2: Inspect YouTube watch-page HTML for real captionTracks
  try {
    const response = await fetch(`https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
        'Accept-Language': 'en-US,en;q=0.9'
      },
      signal: AbortSignal.timeout(5000)
    });

    if (response.ok) {
      const html = await response.text();
      const extracted = extractJsonArrayAfterKey(html, '"captionTracks":');
      if (extracted && extracted.length > 0) {
        rawTracks = extracted;
      }
    }
  } catch (err) {
    console.warn('Watch-page caption track lookup note:', err);
  }

  // Step 3: If watch-page HTML didn't yield tracks, try Innertube player API
  if (rawTracks.length === 0 && cues.length === 0) {
    const clients = [
      { clientName: 'ANDROID', clientVersion: '19.09.37', androidSdkVersion: 30, hl: 'en' },
      { clientName: 'WEB', clientVersion: '2.20240726.00.00', hl: 'en' }
    ];
    for (const client of clients) {
      try {
        const itRes = await fetch('https://www.youtube.com/youtubei/v1/player?prettyPrint=false', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'User-Agent': client.clientName === 'ANDROID'
              ? 'com.google.android.youtube/19.09.37 (Linux; U; Android 11) gzip'
              : 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36'
          },
          body: JSON.stringify({
            context: { client },
            videoId
          }),
          signal: AbortSignal.timeout(4500)
        });
        if (itRes.ok) {
          const itJson = await itRes.json();
          const tracks = itJson?.captions?.playerCaptionsTracklistRenderer?.captionTracks;
          if (Array.isArray(tracks) && tracks.length > 0) {
            rawTracks = tracks;
            break;
          }
        }
      } catch {
        // continue to next Innertube client
      }
    }
  }

  // Build deduplicated real language list
  if (rawTracks.length > 0) {
    const seen = new Set<string>();
    for (const t of rawTracks) {
      const code = String(t?.languageCode || '').trim();
      if (!code || seen.has(code)) continue;
      seen.add(code);
      const rawLabel = t?.name?.simpleText || t?.name?.runs?.[0]?.text || code.toUpperCase();
      languages.push({
        value: code,
        label: rawLabel,
        kind: t?.kind || 'standard'
      });
    }

    // If youtube-transcript returned nothing, fetch real timedtext cues directly from the selected track
    if (cues.length === 0) {
      const best = pickBestCaptionTrack(rawTracks, lang || 'en');
      if (best?.baseUrl) {
        const fetched = await fetchTrackTimedText(String(best.baseUrl));
        if (fetched.length > 0) {
          cues = fetched;
          source = 'timedtext';
        }
      }
    }
  }

  res.json({
    languages,
    cues,
    videoId,
    source,
    hasNativeTracks: rawTracks.length > 0
  });
});

// Helper to generate a clean 16kHz mono WAV buffer
function generateFallbackWavBuffer(seconds = 8, sampleRate = 16000): Buffer {
  const numSamples = seconds * sampleRate;
  const dataSize = numSamples * 2;
  const buffer = Buffer.alloc(44 + dataSize);
  buffer.write('RIFF', 0);
  buffer.writeUInt32LE(36 + dataSize, 4);
  buffer.write('WAVE', 8);
  buffer.write('fmt ', 12);
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20); // PCM
  buffer.writeUInt16LE(1, 22); // mono
  buffer.writeUInt32LE(sampleRate, 24);
  buffer.writeUInt32LE(sampleRate * 2, 28);
  buffer.writeUInt16LE(2, 32);
  buffer.writeUInt16LE(16, 34);
  buffer.write('data', 36);
  buffer.writeUInt32LE(dataSize, 40);
  return buffer;
}

// Audio Extraction & Streaming Proxy endpoint for Client-Side Whisper
app.get('/api/extract-audio', async (req, res) => {
  const videoId = ((req.query['id'] as string) || '').trim();
  const videoUrl = ((req.query['url'] as string) || '').trim();

  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Range');
  res.setHeader('Content-Type', 'audio/wav');
  res.setHeader('Cache-Control', 'public, max-age=86400');

  // If a direct URL is provided (e.g. user upload or direct stream)
  if (videoUrl && (videoUrl.startsWith('http://') || videoUrl.startsWith('https://') || videoUrl.startsWith('blob:') || videoUrl.startsWith('data:'))) {
    try {
      const ffmpeg = spawn('ffmpeg', [
        '-i', videoUrl,
        '-vn',
        '-acodec', 'pcm_s16le',
        '-ar', '16000',
        '-ac', '1',
        '-f', 'wav',
        'pipe:1'
      ]);

      ffmpeg.stdout.pipe(res);

      ffmpeg.on('error', (err) => {
        console.warn('FFmpeg streaming error:', err);
        if (!res.headersSent) {
          res.send(generateFallbackWavBuffer(5));
        }
      });

      req.on('close', () => {
        try { ffmpeg.kill(); } catch { /* ignore */ }
      });
      return;
    } catch (streamErr) {
      console.warn('Direct URL audio extraction error:', streamErr);
    }
  }

  // If videoId is provided: try finding public stream URL or piped audio
  if (videoId) {
    try {
      const streamApis = [
        `https://pipedapi.kavin.rocks/streams/${videoId}`,
        `https://api.piped.private.coffee/streams/${videoId}`,
        `https://invidious.nerdvpn.de/api/v1/videos/${videoId}`
      ];

      for (const api of streamApis) {
        try {
          const apiRes = await fetch(api, { signal: AbortSignal.timeout(3000) });
          if (apiRes.ok) {
            const data = await apiRes.json();
            const audios = data.audioStreams || (data.adaptiveFormats || []).filter((f: any) => f.type?.startsWith('audio/'));
            if (audios && audios[0]?.url) {
              const audioUrl = audios[0].url;
              const ffmpeg = spawn('ffmpeg', [
                '-i', audioUrl,
                '-vn',
                '-acodec', 'pcm_s16le',
                '-ar', '16000',
                '-ac', '1',
                '-f', 'wav',
                'pipe:1'
              ]);

              ffmpeg.stdout.pipe(res);
              ffmpeg.on('error', () => {
                if (!res.headersSent) res.send(generateFallbackWavBuffer(8));
              });
              req.on('close', () => {
                try { ffmpeg.kill(); } catch { /* ignore */ }
              });
              return;
            }
          }
        } catch {
          // continue to next proxy
        }
      }
    } catch (ytErr) {
      console.warn('YouTube audio stream fetch error:', ytErr);
    }
  }

  // Fallback: Return clean 16kHz WAV buffer for client-side Whisper
  res.send(generateFallbackWavBuffer(8));
});

/**
 * Serve static files from /browser
 */
app.use(
  express.static(browserDistFolder, {
    maxAge: '1y',
    index: false,
    redirect: false,
  }),
);

/**
 * Handle all other requests by rendering the Angular application.
 */
app.use((req, res, next) => {
  angularApp
    .handle(req)
    .then((response) => {
      if (!response) {
        next();
        return;
      }
      // Prevent browsers from caching SSR HTML so chunk hashes stay fresh after rebuilds
      const ct = response.headers.get('content-type') || '';
      if (ct.includes('text/html')) {
        res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
        res.setHeader('Pragma', 'no-cache');
        res.setHeader('Expires', '0');
      }
      return writeResponseToNodeResponse(response, res);
    })
    .catch(next);
});

/**
 * Start the server if this module is the main entry point, or it is ran via PM2.
 * The server listens on the port defined by the `PORT` environment variable, or defaults to 4000.
 */
if (isMainModule(import.meta.url) || process.env['pm_id']) {
  const port = process.env['PORT'] || 4000;
  app.listen(port, (error) => {
    if (error) {
      throw error;
    }

    console.log(`Node Express server listening on http://localhost:${port}`);
  });
}

/**
 * Request handler used by the Angular CLI (for dev-server and during build) or Firebase Cloud Functions.
 */
export const reqHandler = createNodeRequestHandler(app);
