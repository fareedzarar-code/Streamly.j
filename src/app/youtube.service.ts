/* eslint-disable @typescript-eslint/no-explicit-any */
import { Injectable } from '@angular/core';

export interface YoutubeVideo {
  id: string;
  title: string;
  description: string;
  thumbnailUrl: string;
  uploaderId: string;
  uploaderName: string;
  uploaderPhoto?: string;
  createdAt: number;
  views: number;
  likes: number;
  subscriberCount?: number;
  duration?: number;
  durationString?: string;
  publishedText?: string;
  isLive?: boolean;
  recommendationReason?: string;
}

export interface RecommendationProfile {
  history?: any[];
  liked?: any[];
  subscriptions?: any[];
  searchQueries?: string[];
}

export interface ChannelFullResponse {
  channel: {
    id: string;
    title: string;
    description: string;
    handle: string;
    avatar: string;
    banner: string;
    subscriberCount: number;
    subscriberText: string;
    videoCount: number;
    videoCountText: string;
    joinedDate: string;
    viewCount?: number;
  } | null;
  videos: YoutubeVideo[];
  shorts: YoutubeVideo[];
  live: YoutubeVideo[];
  playlists: {
    id: string;
    title: string;
    thumbnailUrl: string;
    videoCount: number;
    videoCountText: string;
    uploaderName: string;
    uploaderId: string;
  }[];
  community: {
    id: string;
    authorName: string;
    authorPhoto: string;
    publishedTimeText: string;
    text: string;
    voteCountText: string;
    images: string[];
    attachedVideo?: YoutubeVideo | null;
    pollChoices?: string[];
  }[];
  nextPageToken?: string;
}

export interface CommentsPageResponse {
  comments: any[];
  nextPageToken: string;
  source?: string;
}

export interface ChannelSearchResult {
  id: string;
  title: string;
  handle: string;
  avatar: string;
  subscriberText: string;
  description: string;
}

export interface SearchV2Response {
  videos: YoutubeVideo[];
  channels: ChannelSearchResult[];
  nextPageToken: string;
}

const DISCOVERY_TOPICS = [
  'trending viral videos',
  'popular music videos 2025',
  'gaming funny moments',
  'tech review gadgets',
  'science documentary interesting',
  'cooking easy recipes',
  'sports highlights amazing',
  'stand up comedy clips',
  'travel vlog cinematic',
  'podcast best clips',
  'movie trailers official',
  'coding web development tutorial',
  'space astronomy nasa',
  'diy builds engineering',
  'cars supercars review',
  'nature wildlife 4k',
  'history explained short',
  'fitness workout tips',
  'art drawing timelapse',
  'indie game gameplay',
];

const STOP_WORDS = new Set([
  'official', 'video', 'lyrics', 'audio', 'music', 'full', 'hd', '1080p', '4k', 'mv',
  'clean', 'dirty', 'explicit', 'live', 'concert', 'performance', 'short', 'shorts',
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'your', 'have', 'what', 'when',
  'how', 'why', 'who', 'all', 'new', 'best', 'part', 'episode', 'ep', 'feat', 'ft',
  'vs', 'you', 'are', 'not', 'but', 'out', 'about', 'into', 'just', 'like', 'will',
  'been', 'was', 'were', 'can', 'our', 'his', 'her', 'its', 'they', 'them', 'got',
]);

@Injectable({ providedIn: 'root' })
export class YoutubeService {
  private avatarCache = new Map<string, { photo: string; subs: number }>();

  private get apiKey(): string {
    try {
      if (typeof YOUTUBE_API_KEY !== 'undefined' && YOUTUBE_API_KEY && YOUTUBE_API_KEY !== 'MY_YOUTUBE_API_KEY') {
        return YOUTUBE_API_KEY;
      }
    } catch {
      // Variable might not be defined at all
    }
    return 'AIzaSyCiA1OKOBg9NQYaQ9jQJmBVgUVCdwuJhQM';
  }

  private tokenize(text: string): string[] {
    return (text || '')
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s]/gu, ' ')
      .split(/\s+/)
      .filter((w) => w.length >= 3 && !STOP_WORDS.has(w));
  }

  async hydrateAvatars(videos: YoutubeVideo[]): Promise<YoutubeVideo[]> {
    if (!videos || videos.length === 0) return videos;

    // Apply client-side cache immediately
    const patched = videos.map((v) => {
      if (!v.uploaderPhoto && v.uploaderId) {
        const cached = this.avatarCache.get(v.uploaderId);
        if (cached?.photo) {
          return { ...v, uploaderPhoto: cached.photo, subscriberCount: v.subscriberCount || cached.subs };
        }
      }
      if (v.uploaderPhoto && v.uploaderId) {
        this.avatarCache.set(v.uploaderId, { photo: v.uploaderPhoto, subs: v.subscriberCount || 0 });
      }
      return v;
    });

    const missingIds = Array.from(
      new Set(patched.filter((v) => !v.uploaderPhoto && v.uploaderId).map((v) => v.uploaderId))
    ).slice(0, 50);

    if (missingIds.length === 0) return patched;

    // Fetch missing creator icons from our resilient server endpoint (Data API v3 + og:image fallback)
    try {
      const res = await fetch(`/api/youtube/channel-avatars?ids=${encodeURIComponent(missingIds.join(','))}`);
      if (res.ok) {
        const map = await res.json();
        for (const id of Object.keys(map || {})) {
          const entry = map[id];
          if (entry?.photo) {
            this.avatarCache.set(id, { photo: entry.photo, subs: entry.subs || 0 });
          }
        }
        return patched.map((v) => {
          if (!v.uploaderPhoto && v.uploaderId) {
            const entry = this.avatarCache.get(v.uploaderId);
            if (entry?.photo) {
              return { ...v, uploaderPhoto: entry.photo, subscriberCount: v.subscriberCount || entry.subs };
            }
          }
          return v;
        });
      }
    } catch {
      // fall through to direct batch lookup
    }

    return this.enrichVideosWithChannels(patched);
  }

  async getHomeVideos(maxResults = 24): Promise<YoutubeVideo[]> {
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 7000);

      const res = await fetch(
        `https://www.googleapis.com/youtube/v3/videos?part=snippet,statistics,contentDetails&chart=mostPopular&maxResults=${maxResults}&key=${this.apiKey}`,
        { signal: controller.signal }
      );
      clearTimeout(timeoutId);

      if (res.ok) {
        const data = await res.json();
        const videos = this.parseVideos(data.items || []);
        if (videos.length > 0) {
          return this.hydrateAvatars(videos);
        }
      }
    } catch (e) {
      console.warn('Primary YouTube Home Videos failed, using server search fallback:', e);
    }

    // Zero-quota server-side fallback so Home always loads real videos with real creator icons
    const fallback = await this.searchVideos('trending viral videos', maxResults, 'relevance');
    return this.hydrateAvatars(fallback);
  }

  async searchVideos(query: string, maxResults = 20, order = 'relevance'): Promise<YoutubeVideo[]> {
    const cleanQ = (query || '').trim();
    if (!cleanQ) return [];

    // Step 1: Resilient server-side proxy (Data API + avatar batch + zero-quota scraper)
    try {
      const serverRes = await fetch(
        `/api/youtube/search?q=${encodeURIComponent(cleanQ)}&maxResults=${maxResults}&order=${order}`
      );
      if (serverRes.ok) {
        const results = await serverRes.json();
        if (Array.isArray(results) && results.length > 0) {
          return this.hydrateAvatars(results);
        }
      }
    } catch {
      // proceed to direct fallback
    }

    // Step 2: Direct YouTube Data API v3 from browser
    if (this.apiKey) {
      try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 6000);

        const searchRes = await fetch(
          `https://www.googleapis.com/youtube/v3/search?part=snippet&maxResults=${maxResults}&q=${encodeURIComponent(cleanQ)}&type=video&order=${order}&key=${this.apiKey}`,
          { signal: controller.signal }
        );
        clearTimeout(timeoutId);

        if (searchRes.ok) {
          const searchData = await searchRes.json();
          const items = (searchData.items || []).filter((i: any) => i.id?.videoId);

          if (items.length > 0) {
            const videoIds = items.map((i: any) => i.id.videoId).join(',');
            try {
              const videoRes = await fetch(
                `https://www.googleapis.com/youtube/v3/videos?part=snippet,statistics,contentDetails&id=${videoIds}&key=${this.apiKey}`
              );
              if (videoRes.ok) {
                const videoData = await videoRes.json();
                const videos = this.parseVideos(videoData.items || []);
                if (videos.length > 0) {
                  return this.hydrateAvatars(videos);
                }
              }
            } catch {
              // fallback to search snippets below
            }

            const snippetList = items.map((i: any) => ({
              id: i.id.videoId,
              title: i.snippet?.title || '',
              description: i.snippet?.description || '',
              thumbnailUrl:
                i.snippet?.thumbnails?.high?.url ||
                i.snippet?.thumbnails?.medium?.url ||
                `https://i.ytimg.com/vi/${i.id.videoId}/hqdefault.jpg`,
              uploaderId: i.snippet?.channelId || '',
              uploaderName: i.snippet?.channelTitle || 'Creator',
              uploaderPhoto: '',
              views: 0,
              likes: 0,
              createdAt: new Date(i.snippet?.publishedAt || Date.now()).getTime(),
              duration: 0,
              durationString: '',
            }));
            return this.hydrateAvatars(snippetList);
          }
        }
      } catch (e) {
        console.warn('Direct YouTube API search error:', e);
      }
    }

    return [];
  }

  private shuffleArray<T>(items: T[]): T[] {
    const arr = [...items];
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }

  async searchV2(
    query: string,
    order: 'relevance' | 'date' | 'viewCount' | 'rating' = 'relevance',
    type: 'all' | 'video' | 'shorts' | 'channel' = 'all',
    pageToken = '',
    maxResults = 24
  ): Promise<SearchV2Response> {
    const cleanQ = (query || '').trim();
    if (!cleanQ) return { videos: [], channels: [], nextPageToken: '' };

    try {
      const params = new URLSearchParams({
        q: cleanQ,
        maxResults: String(maxResults),
        order,
        type,
      });
      if (pageToken) params.set('pageToken', pageToken);

      const res = await fetch(`/api/youtube/search-v2?${params.toString()}`);
      if (res.ok) {
        const data = await res.json();
        const videos = Array.isArray(data?.videos) ? await this.hydrateAvatars(data.videos) : [];
        const channels = Array.isArray(data?.channels) ? data.channels : [];
        return {
          videos,
          channels,
          nextPageToken: data?.nextPageToken || '',
        };
      }
    } catch (e) {
      console.warn('searchV2 failed, falling back to legacy search:', e);
    }

    if (pageToken) return { videos: [], channels: [], nextPageToken: '' };
    const fallbackVideos = await this.searchVideos(
      type === 'shorts' ? `${cleanQ} #shorts` : cleanQ,
      maxResults,
      order
    );
    return { videos: fallbackVideos, channels: [], nextPageToken: '' };
  }

  async getSearchSuggestions(query: string): Promise<string[]> {
    const cleanQ = (query || '').trim();
    if (!cleanQ || cleanQ.length < 1) return [];
    try {
      const res = await fetch(`/api/youtube/suggest?q=${encodeURIComponent(cleanQ)}`);
      if (!res.ok) return [];
      const data = await res.json();
      if (Array.isArray(data)) return data.slice(0, 8);
      if (Array.isArray(data?.suggestions)) return data.suggestions.slice(0, 8);
      return [];
    } catch {
      return [];
    }
  }

  async getDiscoveryBatch(
    excludeIds: Set<string>,
    seedIndex: number,
    maxResults = 20,
    topicOverride?: string
  ): Promise<YoutubeVideo[]> {
    const topic = topicOverride && topicOverride !== 'All' && topicOverride !== 'Recent'
      ? topicOverride
      : DISCOVERY_TOPICS[Math.abs(seedIndex) % DISCOVERY_TOPICS.length];
    const order = topicOverride === 'Recent' ? 'date' : (seedIndex % 3 === 1 ? 'date' : 'relevance');
    const searchResp = await this.searchV2(topic, order, 'video', '', maxResults + 8);
    const fresh = searchResp.videos.filter((v) => v && v.id && !excludeIds.has(v.id));
    return this.shuffleArray(fresh).slice(0, maxResults);
  }

  async getVideoDetails(videoId: string): Promise<YoutubeVideo | null> {
    if (!this.apiKey) return null;

    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 8000);

      const res = await fetch(
        `https://www.googleapis.com/youtube/v3/videos?part=snippet,statistics,contentDetails&id=${videoId}&key=${this.apiKey}`,
        { signal: controller.signal }
      );
      clearTimeout(timeoutId);

      if (res.ok) {
        const data = await res.json();
        if (data.items && data.items.length > 0) {
          const videos = this.parseVideos(data.items);
          const enriched = await this.hydrateAvatars(videos);
          return enriched[0];
        }
      }
    } catch (e) {
      console.error('Failed to fetch video details', e);
    }
    return null;
  }

  async getRelatedVideos(videoId: string, maxResults = 20): Promise<YoutubeVideo[]> {
    try {
      const details = await this.getVideoDetails(videoId);
      if (!details) return [];

      const titleKeywords = this.tokenize(details.title || '').slice(0, 4);
      const query = `${titleKeywords.join(' ')} ${details.uploaderName || ''}`.trim();

      const [channelVids, topicVids] = await Promise.all([
        details.uploaderId ? this.getChannelVideos(details.uploaderId, 10).catch(() => []) : Promise.resolve([]),
        this.searchVideos(query, maxResults).catch(() => []),
      ]);

      const cleanChannel = channelVids.filter((v) => v.id !== videoId && (!v.duration || v.duration >= 35));
      const cleanTopic = topicVids.filter((v) => v.id !== videoId && (!v.duration || v.duration >= 35));

      const combined: YoutubeVideo[] = [];
      const seenIds = new Set<string>([videoId]);
      const addVid = (v: YoutubeVideo) => {
        if (!seenIds.has(v.id)) {
          seenIds.add(v.id);
          combined.push(v);
        }
      };

      const maxLen = Math.max(cleanChannel.length, cleanTopic.length);
      for (let i = 0; i < maxLen; i++) {
        if (cleanTopic[i]) addVid(cleanTopic[i]);
        if (cleanChannel[i] && i < 4) addVid(cleanChannel[i]);
        if (combined.length >= maxResults) break;
      }

      return this.hydrateAvatars(combined);
    } catch (e) {
      console.error('Related fetch error', e);
      return [];
    }
  }

  /**
   * YouTube-style multi-signal personalized recommendation ranker:
   * - Weighted creator affinities from Subscriptions, Likes, and Watch History (with recency decay)
   * - Topic keyword scoring across watched/liked titles and recent search queries
   * - Freshness + engagement ratio + log view score
   * - Already-watched demotion so feed stays fresh
   * - Diversity interleaving so one creator doesn't flood consecutive slots
   */
  async getPersonalizedRecommendations(
    input: any[] | RecommendationProfile,
    maxResults = 32
  ): Promise<YoutubeVideo[]> {
    const profile: RecommendationProfile = Array.isArray(input) ? { history: input } : (input || {});
    const history = profile.history || [];
    const liked = profile.liked || [];
    const subscriptions = profile.subscriptions || [];
    const searchQueries = profile.searchQueries || [];

    const hasSignals =
      history.length > 0 || liked.length > 0 || subscriptions.length > 0 || searchQueries.length > 0;
    if (!hasSignals) {
      const randomSeed = Math.floor(Math.random() * DISCOVERY_TOPICS.length);
      const topicA = DISCOVERY_TOPICS[randomSeed];
      const topicB = DISCOVERY_TOPICS[(randomSeed + 5) % DISCOVERY_TOPICS.length];
      const [home, freshA, freshB] = await Promise.all([
        this.getHomeVideos(16).catch(() => []),
        this.searchVideos(topicA, 12).catch(() => []),
        this.searchVideos(topicB, 10).catch(() => []),
      ]);
      const seen = new Set<string>();
      const merged = [...home, ...freshA, ...freshB].filter((v) => {
        if (!v || !v.id || seen.has(v.id)) return false;
        seen.add(v.id);
        return true;
      });
      return this.hydrateAvatars(this.shuffleArray(merged).slice(0, maxResults));
    }

    try {
      const now = Date.now();
      const watchedIds = new Set<string>(history.map((h) => h.id).filter(Boolean));
      const subChannelIds = new Set<string>(subscriptions.map((s) => s.channelId).filter(Boolean));
      const subChannelNames = new Set<string>(
        subscriptions.map((s) => (s.channelName || '').toLowerCase()).filter(Boolean)
      );

      // Build creator affinity map & creator display label map
      const creatorWeights = new Map<string, number>();
      const creatorDisplayNames = new Map<string, string>();
      const addCreatorWeight = (key: string, display: string, delta: number) => {
        if (!key) return;
        const norm = key.toLowerCase();
        creatorWeights.set(norm, (creatorWeights.get(norm) || 0) + delta);
        if (display && !creatorDisplayNames.has(norm)) creatorDisplayNames.set(norm, display);
      };

      for (const s of subscriptions.slice(0, 12)) {
        addCreatorWeight(s.channelName || s.channelId, s.channelName, 5.0);
      }

      for (const l of liked.slice(0, 15)) {
        const ageDays = Math.max(0, (now - (l.likedAt || now)) / 86400_000);
        const decay = Math.exp(-ageDays / 21);
        addCreatorWeight(l.uploaderName || l.uploaderId, l.uploaderName, 3.2 * decay);
      }

      for (const h of history.slice(0, 25)) {
        const ageDays = Math.max(0, (now - (h.watchedAt || now)) / 86400_000);
        const decay = Math.exp(-ageDays / 10);
        addCreatorWeight(h.uploaderName || h.uploaderId, h.uploaderName, 2.2 * decay);
      }

      // Build topic keyword affinity map
      const topicWeights = new Map<string, number>();
      const addTokens = (text: string, weight: number) => {
        for (const tok of this.tokenize(text)) {
          topicWeights.set(tok, (topicWeights.get(tok) || 0) + weight);
        }
      };

      for (const h of history.slice(0, 15)) {
        const ageDays = Math.max(0, (now - (h.watchedAt || now)) / 86400_000);
        addTokens(h.title || '', 1.2 * Math.exp(-ageDays / 12));
      }
      for (const l of liked.slice(0, 12)) {
        addTokens(l.title || '', 1.6);
      }
      for (const sq of searchQueries.slice(0, 6)) {
        addTokens(sq, 2.0);
      }

      const topCreators = Array.from(creatorWeights.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 3)
        .map(([k]) => creatorDisplayNames.get(k) || k);

      const topTopics = Array.from(topicWeights.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 6)
        .map(([tok]) => tok);

      // Build parallel candidate fetches
      const fetchTasks: { promise: Promise<YoutubeVideo[]>; source: string }[] = [];

      for (const creator of topCreators) {
        fetchTasks.push({
          promise: this.searchVideos(creator, 10).catch(() => []),
          source: `creator:${creator}`,
        });
      }

      if (topTopics.length >= 2) {
        fetchTasks.push({
          promise: this.searchVideos(topTopics.slice(0, 3).join(' '), 14).catch(() => []),
          source: `topic:${topTopics.slice(0, 2).join(' ')}`,
        });
      }
      if (searchQueries[0]) {
        fetchTasks.push({
          promise: this.searchVideos(searchQueries[0], 10).catch(() => []),
          source: `search:${searchQueries[0]}`,
        });
      }

      // Baseline fresh & trending pool + rotating discovery topic so every reload feels fresh
      const randomTopicIdx = Math.floor(Math.random() * DISCOVERY_TOPICS.length);
      fetchTasks.push({
        promise: this.getHomeVideos(20).catch(() => []),
        source: 'trending',
      });
      fetchTasks.push({
        promise: this.searchVideos(DISCOVERY_TOPICS[randomTopicIdx], 12).catch(() => []),
        source: 'discovery',
      });

      const resolved = await Promise.all(fetchTasks.map((t) => t.promise));

      // Deduplicate & score every candidate
      interface ScoredCandidate {
        video: YoutubeVideo;
        score: number;
      }
      const seenIds = new Set<string>();
      const scored: ScoredCandidate[] = [];

      resolved.forEach((bucket, idx) => {
        const source = fetchTasks[idx].source;
        for (const v of bucket) {
          if (!v || !v.id || seenIds.has(v.id)) continue;
          seenIds.add(v.id);

          const creatorKey = (v.uploaderName || '').toLowerCase();
          const isSub =
            (v.uploaderId && subChannelIds.has(v.uploaderId)) ||
            (creatorKey && subChannelNames.has(creatorKey));
          const creatorAff = Math.min(creatorWeights.get(creatorKey) || 0, 6.0);

          // Topic overlap
          const titleTokens = this.tokenize(v.title || '');
          let topicScore = 0;
          for (const tok of titleTokens) {
            topicScore += topicWeights.get(tok) || 0;
          }
          topicScore = Math.min(topicScore * 0.65, 4.8);

          // Freshness bonus
          const ageHours = Math.max(1, (now - (v.createdAt || now)) / 3600_000);
          const freshnessScore = ageHours <= 24 ? 2.2 : ageHours <= 168 ? 1.5 : ageHours <= 720 ? 0.8 : 0.2;

          // Popularity & engagement quality
          const views = v.views || 0;
          const likes = v.likes || 0;
          const likeRatio = views > 0 ? Math.min(likes / views, 0.12) : 0;
          const popularityScore = views > 0 ? Math.min(Math.log10(views) * 0.28, 2.0) : 0.5;
          const engagementScore = likeRatio * 12;

          // Demote already-watched videos heavily
          const watchedPenalty = watchedIds.has(v.id) ? -8.5 : 0;

          // Noticeable reload jitter so main feed changes each visit/reload while staying personalized
          const jitter = Math.random() * 2.2;

          const totalScore =
            (isSub ? 4.2 : 0) +
            creatorAff * 0.9 +
            topicScore +
            freshnessScore +
            popularityScore +
            engagementScore +
            watchedPenalty +
            jitter;

          let reason = '';
          if (isSub) {
            reason = 'From your subscriptions';
          } else if (source.startsWith('search:') && topicScore > 0.6) {
            reason = `Inspired by "${searchQueries[0]}"`;
          } else if (source.startsWith('creator:') && creatorAff >= 1.5) {
            reason = `More from ${v.uploaderName}`;
          } else if (topicScore >= 1.8) {
            reason = 'Recommended for you';
          } else if (source === 'trending') {
            reason = 'Popular now';
          } else if (source === 'discovery') {
            reason = 'Fresh pick';
          }

          scored.push({
            video: { ...v, recommendationReason: reason },
            score: totalScore,
          });
        }
      });

      scored.sort((a, b) => b.score - a.score);

      // Diversity-aware greedy selection: prevent same creator clustering
      const finalFeed: YoutubeVideo[] = [];
      const creatorTotalCount = new Map<string, number>();
      const deferred: ScoredCandidate[] = [];

      const canPlaceNow = (candidate: ScoredCandidate): boolean => {
        const key = (candidate.video.uploaderId || candidate.video.uploaderName || '').toLowerCase();
        if (!key) return true;
        const recentWindow = finalFeed.slice(-4);
        const recentSame = recentWindow.filter(
          (item) => (item.uploaderId || item.uploaderName || '').toLowerCase() === key
        ).length;
        if (recentSame >= 1) return false;
        if ((creatorTotalCount.get(key) || 0) >= 3) return false;
        return true;
      };

      for (const entry of scored) {
        if (finalFeed.length >= maxResults) break;
        if (canPlaceNow(entry)) {
          const key = (entry.video.uploaderId || entry.video.uploaderName || '').toLowerCase();
          creatorTotalCount.set(key, (creatorTotalCount.get(key) || 0) + 1);
          finalFeed.push(entry.video);
        } else {
          deferred.push(entry);
        }
      }

      // Fill remaining slots from deferred if needed
      for (const entry of deferred) {
        if (finalFeed.length >= maxResults) break;
        finalFeed.push(entry.video);
      }

      const result = finalFeed.length > 0 ? finalFeed : await this.getHomeVideos(maxResults);
      return this.hydrateAvatars(result);
    } catch (e) {
      console.error('Personalized recommendations error:', e);
      return this.getHomeVideos(maxResults);
    }
  }

  async getVideosByCategory(category: string, maxResults = 30): Promise<YoutubeVideo[]> {
    if (category === 'All') return this.getHomeVideos(maxResults);
    if (category === 'Recent') return this.searchVideos('trending videos', maxResults, 'date');
    if (category === 'Live') return this.searchVideos('live stream', maxResults);
    if (category === 'Coding') return this.searchVideos('coding programming', maxResults);
    if (category === 'Gaming') return this.searchVideos('gaming gameplay', maxResults);
    if (category === 'Music') return this.searchVideos('music songs', maxResults);
    return this.searchVideos(category, maxResults);
  }

  async getShorts(
    maxResults = 20,
    pageToken?: string,
    customQuery?: string
  ): Promise<{ videos: YoutubeVideo[]; nextPageToken?: string }> {
    if (this.apiKey) {
      try {
        const q = customQuery ? encodeURIComponent(customQuery + ' #shorts') : encodeURIComponent('#shorts');
        const ptParam = pageToken ? `&pageToken=${pageToken}` : '';
        const searchRes = await fetch(
          `https://www.googleapis.com/youtube/v3/search?part=snippet&maxResults=${maxResults}&q=${q}&type=video&videoDuration=short&key=${this.apiKey}${ptParam}`
        );
        if (searchRes.ok) {
          const searchData = await searchRes.json();
          if (searchData.items?.length > 0) {
            const videoIds = searchData.items.map((i: { id: { videoId: string } }) => i.id.videoId).join(',');
            const videoRes = await fetch(
              `https://www.googleapis.com/youtube/v3/videos?part=snippet,statistics,contentDetails&id=${videoIds}&key=${this.apiKey}`
            );
            if (videoRes.ok) {
              const videoData = await videoRes.json();
              const videos = this.parseVideos(videoData.items || []);
              const enriched = await this.hydrateAvatars(videos);
              return { videos: enriched, nextPageToken: searchData.nextPageToken };
            }
          }
        }
      } catch (e) {
        console.warn('Direct Shorts API failed, falling back to server search:', e);
      }
    }

    // Zero-quota fallback
    const fallbackQuery = customQuery ? `${customQuery} #shorts` : 'funny viral #shorts';
    const fallback = await this.searchVideos(fallbackQuery, maxResults);
    return { videos: fallback };
  }

  async getChannelDetails(channelId: string): Promise<any> {
    if (!channelId) return null;
    try {
      const full = await this.getFullChannel(channelId, 'videos', 'latest');
      if (full?.channel) {
        return {
          id: full.channel.id,
          snippet: {
            title: full.channel.title,
            description: full.channel.description,
            customUrl: full.channel.handle,
            publishedAt: full.channel.joinedDate,
            thumbnails: { high: { url: full.channel.avatar }, default: { url: full.channel.avatar } },
          },
          statistics: {
            subscriberCount: String(full.channel.subscriberCount || 0),
            videoCount: String(full.channel.videoCount || 0),
            viewCount: String(full.channel.viewCount || 0),
          },
          brandingSettings: {
            image: { bannerExternalUrl: full.channel.banner },
          },
        };
      }
    } catch {
      // fall through
    }
    if (!this.apiKey) return null;
    const res = await fetch(
      `https://www.googleapis.com/youtube/v3/channels?part=snippet,statistics,brandingSettings&id=${channelId}&key=${this.apiKey}`
    );
    if (!res.ok) return null;
    const data = await res.json();
    return data.items?.[0] || null;
  }

  async getFullChannel(
    channelId: string,
    tab: 'home' | 'videos' | 'shorts' | 'live' | 'playlists' | 'community' | 'about' = 'home',
    sort: 'latest' | 'popular' | 'oldest' = 'latest',
    pageToken = ''
  ): Promise<ChannelFullResponse | null> {
    try {
      const pt = pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : '';
      const res = await fetch(
        `/api/youtube/channel?id=${encodeURIComponent(channelId)}&tab=${tab}&sort=${sort}${pt}`
      );
      if (!res.ok) return null;
      return await res.json();
    } catch (e) {
      console.warn('getFullChannel error:', e);
      return null;
    }
  }

  async getChannelVideos(channelId: string, maxResults = 20): Promise<YoutubeVideo[]> {
    if (this.apiKey) {
      try {
        const res = await fetch(
          `https://www.googleapis.com/youtube/v3/search?part=snippet&channelId=${channelId}&maxResults=${maxResults}&order=date&type=video&key=${this.apiKey}`
        );
        if (res.ok) {
          const searchData = await res.json();
          if (searchData.items?.length > 0) {
            const videoIds = searchData.items.map((i: { id: { videoId: string } }) => i.id.videoId).join(',');
            const videoRes = await fetch(
              `https://www.googleapis.com/youtube/v3/videos?part=snippet,statistics,contentDetails&id=${videoIds}&key=${this.apiKey}`
            );
            if (videoRes.ok) {
              const videoData = await videoRes.json();
              const videos = this.parseVideos(videoData.items || []);
              return this.hydrateAvatars(videos);
            }
          }
        }
      } catch {
        // fallback below
      }
    }
    const full = await this.getFullChannel(channelId, 'videos', 'latest');
    return (full?.videos || []).slice(0, maxResults);
  }

  async getCommentsPage(
    videoId: string,
    maxResults = 50,
    pageToken = '',
    order: 'relevance' | 'time' = 'relevance'
  ): Promise<CommentsPageResponse> {
    if (!videoId) return { comments: [], nextPageToken: '' };
    try {
      const pt = pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : '';
      const res = await fetch(
        `/api/youtube/comments?videoId=${encodeURIComponent(videoId)}&maxResults=${maxResults}&order=${order}${pt}`
      );
      if (res.ok) {
        const data = await res.json();
        return {
          comments: Array.isArray(data?.comments) ? data.comments : [],
          nextPageToken: data?.nextPageToken || '',
          source: data?.source || 'api',
        };
      }
    } catch (e) {
      console.warn('Server comments fetch failed, trying direct API:', e);
    }

    if (!this.apiKey || pageToken.startsWith('yt_cont:')) {
      return { comments: [], nextPageToken: '' };
    }
    try {
      const pt = pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : '';
      const res = await fetch(
        `https://www.googleapis.com/youtube/v3/commentThreads?part=snippet,replies&videoId=${encodeURIComponent(videoId)}&maxResults=${maxResults}&order=${order}&textFormat=plainText${pt}&key=${this.apiKey}`
      );
      if (!res.ok) return { comments: [], nextPageToken: '' };
      const data = await res.json();
      const comments = (data.items || []).map((item: any) => {
        const top = item.snippet?.topLevelComment;
        const snippet = top?.snippet || {};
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
          videoId: snippet.videoId || videoId,
          authorId: snippet.authorChannelId?.value || '',
          authorName: snippet.authorDisplayName || 'Viewer',
          authorPhoto: snippet.authorProfileImageUrl || '',
          content: snippet.textDisplay || snippet.textOriginal || '',
          likes: snippet.likeCount || 0,
          createdAt: snippet.publishedAt ? new Date(snippet.publishedAt).getTime() : Date.now(),
          replyCount: item.snippet?.totalReplyCount || replies.length,
          replies,
        };
      });
      return { comments, nextPageToken: data.nextPageToken || '', source: 'api' };
    } catch (e) {
      console.error('YouTube comments fetch error', e);
      return { comments: [], nextPageToken: '' };
    }
  }

  async getComments(
    videoId: string,
    maxResults = 50,
    pageToken = '',
    order: 'relevance' | 'time' = 'relevance'
  ): Promise<any[]> {
    const page = await this.getCommentsPage(videoId, maxResults, pageToken, order);
    return page.comments;
  }

  private parseVideos(items: any[]): YoutubeVideo[] {
    return items
      .map((item) => {
        const snippet = item.snippet;
        const stats = item.statistics;
        const contentDetails = item.contentDetails;

        let videoId = '';
        if (typeof item.id === 'string') videoId = item.id;
        else if (item.id?.videoId) videoId = item.id.videoId;
        else if (item.snippet?.resourceId?.videoId) videoId = item.snippet.resourceId.videoId;

        return {
          id: videoId,
          title: snippet?.title,
          description: snippet?.description,
          thumbnailUrl:
            snippet?.thumbnails?.maxres?.url ||
            snippet?.thumbnails?.high?.url ||
            snippet?.thumbnails?.medium?.url ||
            `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
          uploaderId: snippet?.channelId,
          uploaderName: snippet?.channelTitle,
          uploaderPhoto: '',
          subscriberCount: 0,
          createdAt: new Date(snippet?.publishedAt).getTime(),
          views: parseInt(stats?.viewCount || '0', 10),
          likes: parseInt(stats?.likeCount || '0', 10),
          durationString: contentDetails?.duration,
          duration: this.parseISO8601Duration(contentDetails?.duration || ''),
        };
      })
      .filter((v) => !!v.id);
  }

  async enrichVideosWithChannels(videos: YoutubeVideo[]): Promise<YoutubeVideo[]> {
    if (videos.length === 0 || !this.apiKey) return videos;

    const channelIds = Array.from(new Set(videos.map((v) => v.uploaderId))).filter((id) => !!id).join(',');
    if (!channelIds) return videos;

    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 5000);

      const res = await fetch(
        `https://www.googleapis.com/youtube/v3/channels?part=snippet,statistics&id=${channelIds}&key=${this.apiKey}`,
        { signal: controller.signal }
      );
      clearTimeout(timeoutId);

      if (!res.ok) return videos;

      const data = await res.json();
      const channelMap = new Map<string, { photo: string; subs: number }>();
      data.items?.forEach((item: any) => {
        const photo =
          item.snippet?.thumbnails?.medium?.url || item.snippet?.thumbnails?.default?.url || '';
        const subs = parseInt(item.statistics?.subscriberCount || '0', 10);
        channelMap.set(item.id, { photo, subs });
        if (photo) this.avatarCache.set(item.id, { photo, subs });
      });

      return videos.map((v) => {
        const channelInfo = channelMap.get(v.uploaderId);
        if (channelInfo?.photo) {
          return {
            ...v,
            uploaderPhoto: channelInfo.photo,
            subscriberCount: channelInfo.subs,
          };
        }
        return v;
      });
    } catch (e) {
      console.error('Error enriching videos with channel data', e);
      return videos;
    }
  }

  private parseISO8601Duration(duration: string): number {
    const match = duration.match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/);
    if (!match) return 0;
    const hours = parseInt(match[1] || '0', 10);
    const minutes = parseInt(match[2] || '0', 10);
    const seconds = parseInt(match[3] || '0', 10);
    return hours * 3600 + minutes * 60 + seconds;
  }
}
