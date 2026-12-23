import type { CommunityNote, CommunityNotesLookup, FramedPost, MediaFormat, Post, PostMedia, TextFacet } from './types';
import { quoteChain, type QuoteContext } from './quotes';

type Json = Record<string, unknown>;
const object = (value: unknown): Json => value && typeof value === 'object' && !Array.isArray(value) ? value as Json : {};
const string = (value: unknown, fallback = '') => typeof value === 'string' ? value : fallback;
const number = (value: unknown, fallback = 0) => typeof value === 'number' && Number.isFinite(value) ? value : fallback;
const array = (value: unknown): unknown[] => Array.isArray(value) ? value : [];
export const POST_HOSTS: ReadonlySet<string> = new Set(['x.com', 'www.x.com', 'mobile.x.com', 'twitter.com', 'www.twitter.com', 'mobile.twitter.com']);
export const POST_PATH = /^\/(?:[A-Za-z0-9_]{1,30}\/status|i\/web\/status)\/(\d{1,25})(?:\/(?:photo|video)\/\d+)?(?:\/([A-Za-z]{2}))?\/?$/;
const MAX_IMAGE_BYTES = 12 * 1024 * 1024;
const X_TEXT_ESCAPES: Record<string, string> = { '&amp;': '&', '&lt;': '<', '&gt;': '>' };

export const FALLBACK_AVATAR = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 96 96"><rect width="96" height="96" rx="48" fill="#343b40"/><circle cx="48" cy="36" r="16" fill="#9aa3aa"/><path d="M18 88c0-19 12-31 30-31s30 12 30 31" fill="#9aa3aa"/></svg>')}`;

function parsePostLink(input: string): { id: string; language?: string } {
  let url: URL;
  try { url = new URL(input.trim()); } catch { throw new Error('Paste a complete X or Twitter post URL, such as https://x.com/user/status/123.'); }
  if (!['https:', 'http:'].includes(url.protocol) || !POST_HOSTS.has(url.hostname.toLowerCase()) || url.username || url.password || url.port) {
    throw new Error('Use a post link from x.com or twitter.com.');
  }
  const match = url.pathname.match(POST_PATH);
  if (!match) throw new Error('That link is not a post. Copy the URL of an individual X post.');
  return { id: match[1], language: match[2]?.toLowerCase() };
}

export function parsePostUrl(input: string): string {
  return parsePostLink(input).id;
}

/** Media is fetched directly from X's media CDN; reject arbitrary provider URLs. */
export function safeMediaUrl(value: unknown): string {
  const input = string(value);
  try {
    const url = new URL(input);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.port || !url.hostname.endsWith('.twimg.com')) return '';
    url.protocol = 'https:';
    return url.href;
  } catch { return ''; }
}

function codePointOffset(text: string, offset: number): number {
  let index = 0;
  let count = 0;
  while (index < text.length && count < offset) {
    const point = text.codePointAt(index)!;
    index += point > 0xffff ? 2 : 1;
    count++;
  }
  return index;
}

function facetRange(text: string, value: unknown): [number, number] | undefined {
  const indices = array(value);
  if (indices.length !== 2 || indices.some(i => typeof i !== 'number' || !Number.isFinite(i))) return undefined;
  let start = Math.max(0, Math.floor(number(indices[0])));
  let end = Math.max(start, Math.floor(number(indices[1])));
  // X entity offsets count Unicode code points, including on ordinary posts.
  start = codePointOffset(text, start);
  end = codePointOffset(text, end);
  start = Math.min(text.length, start);
  end = Math.min(text.length, end);
  if (start > 0 && /[\uDC00-\uDFFF]/.test(text[start] ?? '')) start--;
  if (end < text.length && /[\uDC00-\uDFFF]/.test(text[end] ?? '')) end++;
  return end > start ? [start, end] : undefined;
}

function safeLink(value: unknown): string | undefined {
  try { const url = new URL(string(value)); return ['http:', 'https:'].includes(url.protocol) ? url.href : undefined; } catch { return undefined; }
}

function normalizeCommunityNote(value: unknown): CommunityNote | undefined {
  const note = object(value);
  const source = string(note.text);
  const text = source.trim();
  if (!text) return undefined;

  const trimOffset = source.length - source.trimStart().length;
  const candidates: CommunityNote['links'] = [];
  for (const item of array(note.facets)) {
    const facet = object(item);
    const url = safeLink(string(facet.replacement).replace(/&amp;/g, '&'));
    if (facet.type !== 'url' || !url) continue;

    const display = string(facet.display);
    let range = facetRange(source, facet.indices);
    if (display && (!range || source.slice(...range) !== display)) {
      // Some provider offsets are already UTF-16. Verify them against the visible label.
      const [start, end] = array(facet.indices);
      if (typeof start !== 'number' || typeof end !== 'number' || !Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end > source.length || source.slice(start, end) !== display) continue;
      range = [start, end];
    }
    if (!range) continue;
    const start = range[0] - trimOffset;
    const end = range[1] - trimOffset;
    if (start >= 0 && end <= text.length) candidates.push({ start, end, url });
  }

  const links: CommunityNote['links'] = [];
  for (const link of candidates.sort((a, b) => a.start - b.start)) {
    if (link.start >= (links.at(-1)?.end ?? 0)) links.push(link);
  }
  return { text, links };
}

function normalizeText(status: Json): Pick<Post, 'text' | 'facets'> {
  const raw = object(status.raw_text);
  const rawText = typeof raw.text === 'string' ? raw.text : undefined;
  const source = rawText ?? string(status.text);
  const display = array(raw.display_text_range);
  // FxTwitter passes through X's code-point display range for ordinary posts,
  // but synthesizes a full UTF-16 range for note posts.
  const displayOffset = (value: unknown, fallback: number) => {
    const offset = Math.max(0, Math.floor(number(value, fallback)));
    return status.is_note_tweet === true ? Math.min(source.length, offset) : codePointOffset(source, offset);
  };
  const viewStart = displayOffset(display[0], 0);
  const viewEnd = Math.max(viewStart, displayOffset(display[1], source.length));
  const quote = object(status.quote);
  const quoteId = string(quote.id);
  const originalFacets: TextFacet[] = [];
  const edits: { start: number; end: number; text: string }[] = [];
  for (const item of array(raw.facets)) {
    const facet = object(item);
    const range = facetRange(source, facet.indices);
    if (!range) continue;
    const [start, end] = range;
    if (start < viewStart || end > viewEnd) continue;
    const kind = string(facet.type);
    // Note posts can retain media facets from the shorter original post. Their
    // stale offsets may point into ordinary prose in the full note text.
    if (kind === 'media' || kind === 'url') {
      const span = source.slice(start, end);
      const original = string(facet.original);
      if (!/^https?:\/\/\S+$/.test(span) || (original.startsWith('http') && span !== original)) continue;
    }
    const url = safeLink(facet.replacement);
    let quoteLink = false;
    if (kind === 'url' && quoteId && url) {
      try { quoteLink = parsePostUrl(url) === quoteId; } catch { /* Ordinary external link. */ }
    }
    if (kind === 'media' || quoteLink) { edits.push({ start, end, text: '' }); continue; }
    if (kind === 'url') {
      const label = string(facet.display, string(facet.replacement, source.slice(start, end)));
      edits.push({ start, end, text: label });
      originalFacets.push({ start, end, type: 'link', url });
    } else if (kind === 'mention' || kind === 'hashtag' || kind === 'bold' || kind === 'italic') {
      originalFacets.push({ start, end, type: kind, ...(url ? { url } : {}) });
    }
  }
  // Apply character references as edits so offsets still refer to X's raw text.
  if (rawText !== undefined) {
    for (const match of rawText.slice(viewStart, viewEnd).matchAll(/&(?:amp|lt|gt);/g)) {
      const start = viewStart + match.index;
      edits.push({ start, end: start + match[0].length, text: X_TEXT_ESCAPES[match[0]] });
    }
  }
  edits.sort((a, b) => a.start - b.start);
  const validEdits: typeof edits = [];
  let cursor = viewStart;
  let text = '';
  for (const edit of edits) {
    if (edit.start < cursor) continue;
    text += source.slice(cursor, edit.start) + edit.text;
    cursor = edit.end;
    validEdits.push(edit);
  }
  text += source.slice(cursor, viewEnd);
  const mapOffset = (position: number, end: boolean): number => {
    let difference = -viewStart;
    for (const edit of validEdits) {
      if (position <= edit.start) break;
      if (position < edit.end) return edit.start + difference + (end ? edit.text.length : 0);
      difference += edit.text.length - (edit.end - edit.start);
    }
    return position + difference;
  };
  const trimmedStart = text.length - text.trimStart().length;
  text = text.trim();
  const facets = originalFacets.map(f => ({ ...f, start: mapOffset(f.start, false) - trimmedStart, end: mapOffset(f.end, true) - trimmedStart }))
    .filter(f => f.start >= 0 && f.end > f.start && f.end <= text.length);
  // Some provider responses contain plain text without structured facets.
  if (!array(raw.facets).length) {
    for (const match of text.matchAll(/https?:\/\/[^\s]+|@[\p{L}\p{N}_]+|#[\p{L}\p{N}_]+/gu)) {
      const value = match[0];
      facets.push({ start: match.index, end: match.index + value.length, type: value.startsWith('@') ? 'mention' : value.startsWith('#') ? 'hashtag' : 'link', ...(value.startsWith('http') ? { url: safeLink(value) } : {}) });
    }
  }
  return { text, facets };
}

function normalizeMedia(value: unknown, postId: string, index: number): PostMedia | undefined {
  const media = object(value);
  const rawType = string(media.type);
  const type = rawType === 'photo' ? 'photo' : rawType === 'gif' || rawType === 'animated_gif' ? 'gif' : rawType === 'video' ? 'video' : undefined;
  if (!type) return undefined;
  const url = safeMediaUrl(media.url);
  if (!url) throw new Error('X returned a media address that XFrame Downloader cannot safely load.');
  const thumbnail = safeMediaUrl(media.thumbnail_url) || (type === 'photo' ? url : '');
  if (!thumbnail) throw new Error('The video preview is unavailable. Try this post again later.');
  const formats: MediaFormat[] = array(media.formats ?? media.variants).flatMap(item => {
    const format = object(item);
    const formatUrl = safeMediaUrl(format.url);
    const container = string(format.container, string(format.content_type));
    if (!formatUrl || !(container.includes('mp4') || /\.mp4(?:\?|$)/i.test(formatUrl))) return [];
    const dimensions = formatUrl.match(/\/(\d+)x(\d+)\//);
    return [{ url: formatUrl, bitrate: number(format.bitrate), width: number(format.width, dimensions ? +dimensions[1] : 0) || undefined, height: number(format.height, dimensions ? +dimensions[2] : 0) || undefined, type: 'video/mp4', codec: string(format.codec) || undefined }];
  });
  if (type !== 'photo' && !formats.length && /\.mp4(?:\?|$)/i.test(url)) formats.push({ url, type: 'video/mp4' });
  return { id: string(media.id, `${postId}-${index}`), type, url, thumbnail, width: Math.max(1, number(media.width, 1280)), height: Math.max(1, number(media.height, 720)), duration: typeof media.duration === 'number' ? Math.max(0, media.duration) : undefined, formats };
}

function replyStatusId(reply: unknown): string | undefined {
  const { status, url } = object(reply);
  if (typeof status === 'string' && /^\d{1,25}$/.test(status)) return status;
  if (typeof url === 'string') {
    try { return parsePostUrl(url); } catch { /* Keep the handle alone. */ }
  }
}

export function normalizePost(value: unknown, includeQuote = true, requestedLanguage?: string): Post {
  const status = object(value);
  const author = object(status.author);
  const id = string(status.id);
  if (!/^\d+$/.test(id) || !string(author.screen_name) || typeof status.text !== 'string') throw new Error('The post service returned an unexpected response. Please try again later.');
  const media = object(status.media);
  const list = Array.isArray(media.all) ? media.all : [...array(media.photos), ...array(media.videos)];
  const quote = object(status.quote);
  const timestamp = number(status.created_timestamp, NaN);
  const date = Number.isFinite(timestamp) ? new Date(timestamp * 1000) : new Date(string(status.created_at));
  const poll = object(status.poll);
  const reply = status.replying_to;
  const parentId = replyStatusId(reply);
  const translation = object(status.translation);
  const translatedText = string(translation.text).trim();
  const communityNote = normalizeCommunityNote(status.community_note);
  const result: Post = {
    id, url: `https://x.com/${encodeURIComponent(string(author.screen_name))}/status/${id}`,
    author: { name: string(author.name, string(author.screen_name)), handle: string(author.screen_name), avatar: safeMediaUrl(author.avatar_url) || FALLBACK_AVATAR, verified: object(author.verification).verified === true || author.verified === true },
    ...normalizeText(status), createdAt: Number.isNaN(date.getTime()) ? '' : date.toISOString(),
    ...(requestedLanguage ? { requestedTranslationLanguage: requestedLanguage } : {}),
    ...(translatedText ? { translation: {
      text: translatedText,
      language: string(translation.target_lang) || undefined,
      sourceLanguage: string(translation.source_lang) || undefined,
    } } : {}),
    media: list.slice(0, 16).flatMap((item, index) => { const itemMedia = normalizeMedia(item, id, index); return itemMedia ? [itemMedia] : []; }),
    ...(reply ? { replyingTo: typeof reply === 'string' ? reply : string(object(reply).screen_name, string(object(object(reply).author).screen_name)) } : {}),
    ...(parentId ? { parentId } : {}),
    ...(communityNote ? { communityNote } : {}),
  };
  if (includeQuote && Object.keys(quote).length) {
    if (quote.type === 'tombstone' || !quote.author || !quote.id || quote.id === id) result.quoteUnavailable = true;
    else { try { result.quote = normalizePost(quote, false, requestedLanguage); } catch { result.quoteUnavailable = true; } }
  }
  if (array(poll.choices).length) result.poll = { options: array(poll.choices).map(choice => ({ label: string(object(choice).label), votes: Math.max(0, number(object(choice).count)) })), totalVotes: Math.max(0, number(poll.total_votes)), endsAt: string(poll.ends_at) || undefined };
  return result;
}

async function timedRequest<T>(url: string, signal: AbortSignal | undefined, read: (response: Response) => Promise<T>): Promise<T> {
  const controller = new AbortController();
  const abort = () => controller.abort(signal?.reason);
  if (signal?.aborted) abort();
  signal?.addEventListener('abort', abort, { once: true });
  const timer = setTimeout(() => controller.abort(new DOMException('The request timed out.', 'TimeoutError')), 25_000);
  try {
    const response = await fetch(url, { signal: controller.signal, credentials: 'omit', referrerPolicy: 'no-referrer' });
    const result = await read(response);
    if (controller.signal.aborted) throw controller.signal.reason;
    return result;
  }
  finally { clearTimeout(timer); signal?.removeEventListener('abort', abort); }
}

async function fetchThread(id: string, signal?: AbortSignal) {
  return timedRequest(`https://api.fxtwitter.com/2/thread/${id}`, signal, async response => {
    if (!response.ok) throw providerError(response.status);
    const payload = object(await response.json());
    const status = object(payload.status);
    if (payload.code !== 200 || status.id !== id) throw new Error('Thread lookup failed.');
    const thread = new Map<string, Json>();
    for (const item of array(payload.thread).map(object)) thread.set(string(item.id), item);
    thread.set(id, status);
    return thread;
  });
}

export interface ReplyChain {
  // Nearest first, so changing the depth never removes an intermediate reply.
  parents: Post[];
  thread: ReadonlyMap<string, Json>;
}

export async function loadEarlierPost(post: Post, chain: ReplyChain, signal?: AbortSignal): Promise<ReplyChain> {
  signal?.throwIfAborted();
  const child = chain.parents.at(-1) ?? post;
  const id = child.parentId;
  if (!id || id === post.id || chain.parents.some(parent => parent.id === id)) throw new Error('No earlier post found.');

  // Thread and Community Notes caches are unlocalized. Keep the requested
  // language even when the linked post itself has no available translation.
  const language = post.requestedTranslationLanguage;
  if (language) {
    const parent = await loadPost(`https://x.com/i/status/${id}/${language}`, signal);
    signal?.throwIfAborted();
    if (parent.id !== id) throw new Error('The earlier post could not be verified.');
    return { parents: [...chain.parents, parent], thread: new Map(chain.thread) };
  }

  // A thread can contain other branches. Only follow explicit parent IDs and
  // download assets for the one additional post the user wants to display.
  const thread = new Map(chain.thread);
  if (!thread.has(id)) {
    try {
      const entries = await fetchThread(child.id, signal);
      for (const [key, value] of entries) thread.set(key, value);
    } catch { signal?.throwIfAborted(); }
  }
  let parent: Post | undefined;
  if (thread.has(id)) {
    try { parent = normalizePost(thread.get(id)); } catch { /* Try the individual status. */ }
  }
  if (parent) await embedAssets(parent, signal);
  else parent = await loadPost(`https://x.com/i/status/${id}`, signal);
  signal?.throwIfAborted();
  if (parent.id !== id) throw new Error('The earlier post could not be verified.');
  return { parents: [...chain.parents, parent], thread };
}

// Only full status responses describe the next quote. Embedded quotes usually
// omit that field even when the quoted author is quoting another post.
export type StatusCache = Map<string, Json>;

export async function loadCommunityNotes(post: FramedPost, signal?: AbortSignal, thread?: ReplyChain['thread'], statuses?: StatusCache): Promise<CommunityNotesLookup> {
  signal?.throwIfAborted();
  const items = [post, ...(post.parents ?? [])].flatMap(quoteChain);
  const targets = [...new Map(items.map(item => [item.id, item])).values()];
  const results = await Promise.allSettled(targets.map(async item => {
    if (item.communityNote) return item.communityNote;
    let status = thread?.get(item.id) ?? statuses?.get(item.id);
    if (!status) {
      status = (await fetchThread(item.id, signal)).get(item.id);
      if (status) statuses?.set(item.id, status);
    }
    return normalizeCommunityNote(status?.community_note);
  }));
  signal?.throwIfAborted();

  const notes = new Map<string, CommunityNote>();
  results.forEach((result, index) => {
    if (result.status === 'fulfilled' && result.value) notes.set(targets[index].id, result.value);
  });
  return { notes, incomplete: results.some(result => result.status === 'rejected') };
}

function providerError(code: number): Error {
  if (code === 401 || code === 403) return new Error('This post is private or restricted. XFrame Downloader can only load publicly available posts.');
  if (code === 404) return new Error('This post could not be found. It may have been deleted or made private.');
  if (code === 429) return new Error('The post service is busy. Wait a moment before trying again.');
  if (code === 400) return new Error('The post service could not read this link. Check the post URL and try again.');
  return new Error('The post service is temporarily unavailable. Please try again later.');
}

export async function loadMediaAsset(input: string, signal?: AbortSignal): Promise<string> {
  if (input === FALLBACK_AVATAR) return input;
  const url = safeMediaUrl(input);
  if (!url) throw new Error('This media address is not supported.');
  return timedRequest(url, signal, async response => {
  if (!response.ok) throw new Error('An image could not be loaded from X. Try loading this post again.');
  const type = response.headers.get('content-type')?.split(';')[0].trim().toLowerCase() || '';
  if (!/^image\/(?:jpeg|png|webp|gif|avif)$/.test(type)) throw new Error('X returned an unsupported image format.');
  const declaredBytes = Number(response.headers.get('content-length'));
  if (declaredBytes > MAX_IMAGE_BYTES) throw new Error('An image is too large to export in this browser.');
  const reader = response.body?.getReader();
  let blob: Blob;
  if (reader) {
    const chunks: Uint8Array<ArrayBuffer>[] = [];
    let bytes = 0;
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > MAX_IMAGE_BYTES) { await reader.cancel(); throw new Error('An image is too large to export in this browser.'); }
      chunks.push(new Uint8Array(value));
    }
    blob = new Blob(chunks, { type });
  } else {
    blob = await response.blob();
    if (blob.size > MAX_IMAGE_BYTES) throw new Error('An image is too large to export in this browser.');
  }
  if (!blob.size) throw new Error('X returned an empty image. Try loading the post again.');
  if (typeof FileReader !== 'undefined') return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('The image could not be prepared for export.'));
    reader.readAsDataURL(blob);
  });
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = '';
  for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return `data:${type};base64,${btoa(binary)}`;
  });
}

async function embedAssets(post: Post, signal?: AbortSignal): Promise<void> {
  const cache = new Map<string, Promise<string>>();
  const image = (url: string) => { if (!cache.has(url)) cache.set(url, loadMediaAsset(url, signal)); return cache.get(url)!; };
  const embed = async (item: Post): Promise<void> => {
    await Promise.all([
      image(item.author.avatar).then(data => { item.author.avatar = data; }).catch(error => { if (signal?.aborted) throw error; item.author.avatar = FALLBACK_AVATAR; }),
      ...item.media.map(async media => { media.thumbnail = await image(media.thumbnail); if (media.type === 'photo') media.url = media.thumbnail; }),
      ...(item.quote ? [embed(item.quote)] : []),
    ]);
  };
  await embed(post);
}

async function fetchStatus(id: string, signal?: AbortSignal, language?: string): Promise<Json> {
  const endpoint = new URL(`https://api.fxtwitter.com/2/status/${id}`);
  if (language) endpoint.searchParams.set('lang', language);
  const payload = await timedRequest(endpoint.href, signal, async response => {
    if (!response.ok) throw providerError(response.status);
    try { return object(await response.json()); } catch { throw new Error('The post service returned an unexpected response. Please try again later.'); }
  });
  if (payload.code !== 200) throw providerError(number(payload.code, 500));
  return object(payload.status);
}

function endOfChain(posts: Post[], status: Json): QuoteContext['end'] {
  const quote = object(status.quote);
  if (!Object.keys(quote).length) return 'complete';
  if (quote.type === 'tombstone' || !quote.author || !quote.id || posts.some(post => post.id === quote.id)) return 'unavailable';
}

export function quoteEnd(context: QuoteContext, statuses?: StatusCache): QuoteContext['end'] {
  if (context.depth < context.posts.length - 1) return;
  const status = statuses?.get(context.posts[context.depth].id);
  return context.end ?? (status && endOfChain(context.posts, status));
}

export async function loadNextQuote(context: QuoteContext, statuses?: StatusCache, signal?: AbortSignal): Promise<QuoteContext> {
  signal?.throwIfAborted();
  const { posts, depth } = context;
  if (depth < posts.length - 1) return { ...context, depth: depth + 1 };
  if (context.end) return context;
  const { id } = posts[depth];
  const language = posts[0].requestedTranslationLanguage;
  // The Community Notes cache holds unlocalized status responses. Never use
  // those to expand a translated frame.
  const status = (!language ? statuses?.get(id) : undefined) ?? await fetchStatus(id, signal, language);
  if (status.id !== id) throw new Error('The quoted post could not be verified.');
  const end = endOfChain(posts, status);
  if (end) return { ...context, end };
  const next = normalizePost(status.quote, false, language);
  await embedAssets(next, signal);
  signal?.throwIfAborted();
  return { posts: [...posts, next], depth: depth + 1 };
}

export async function loadPost(input: string, signal?: AbortSignal): Promise<Post> {
  const submittedUrl = input.trim();
  const { id: submittedId, language } = parsePostLink(submittedUrl);
  try {
    const status = await fetchStatus(submittedId, signal, language);
    const post = normalizePost(status, true, language);
    if (post.id !== submittedId) {
      // FxTwitter returns the original status and adds the reposter to that response.
      const reposter = object(status.reposted_by);
      const id = string(reposter.id);
      const name = string(reposter.name).trim();
      const handle = string(reposter.screen_name);
      if (/^\d+$/.test(id) && name && /^[A-Za-z0-9_]{1,30}$/.test(handle)) {
        post.repost = { id: submittedId, url: submittedUrl, user: { id, name, handle } };
      } else {
        post.repostAttributionUnavailable = true;
      }
    }
    await embedAssets(post, signal);
    return post;
  } catch (error) {
    if (signal?.aborted) throw error;
    if (error instanceof TypeError || (error instanceof DOMException && error.name === 'TimeoutError')) throw new Error('Could not reach X or the post service. Check your connection and try again.');
    throw error;
  }
}
