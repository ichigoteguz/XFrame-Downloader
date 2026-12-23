import { afterEach, describe, expect, it, vi } from 'vitest';
import { FALLBACK_AVATAR, loadCommunityNotes, loadEarlierPost, loadMediaAsset, loadNextQuote, loadPost, normalizePost, parsePostUrl, quoteEnd, safeMediaUrl, type StatusCache } from './provider';
import { buildFrame, initialQuotes, quoteChain } from './quotes';

const rawPost = (overrides: Record<string, unknown> = {}) => ({ id: '1903302115721629989', text: 'Hello world', author: { name: 'Example', screen_name: 'example', avatar_url: null, verification: { verified: true } }, created_timestamp: 1742617560, ...overrides });
const photo = (id: string) => ({ id, type: 'photo', url: `https://pbs.twimg.com/media/${id}.jpg`, width: 1000, height: 800 });
afterEach(() => vi.unstubAllGlobals());

describe('post URL handling', () => {
  it.each(['https://x.com/user/status/1903302115721629989?s=20', 'https://twitter.com/user/status/1903302115721629989/video/1', 'https://mobile.twitter.com/user/status/1903302115721629989', 'https://x.com/i/web/status/1903302115721629989', 'https://x.com/i/status/1903302115721629989'])('extracts a string ID from %s', url => expect(parsePostUrl(url)).toBe('1903302115721629989'));
  it.each(['https://x.com.evil.example/user/status/123', 'https://evil.example/x.com/user/status/123', 'javascript:alert(1)', 'https://user:pass@x.com/user/status/123', 'https://x.com:8080/user/status/123', 'https://x.com/user', 'https://x.com/user/status/123/anything', '123'])('rejects %s', input => expect(() => parsePostUrl(input)).toThrow());
  it('allows only X CDN media URLs', () => { expect(safeMediaUrl('http://pbs.twimg.com/media/one.jpg')).toBe('https://pbs.twimg.com/media/one.jpg'); expect(safeMediaUrl('https://twimg.com.evil.example/a.jpg')).toBe(''); expect(safeMediaUrl('https://example.com/a.jpg')).toBe(''); expect(safeMediaUrl('data:image/svg+xml,hello')).toBe(''); });
});

describe('provider normalization', () => {
  it('decodes the ampersand in post 2124099643797836028', () => {
    const text = 'All GTA Characters in one video laughing at lucia & jason\n\nThis AI video is insane 🔥\n\nSeedance 2.5';
    const rawText = `${text.replace('&', '&amp;')} https://t.co/c95bdnQGSN`;
    const result = normalizePost(rawPost({ id: '2124099643797836028', text, raw_text: {
      text: rawText,
      display_text_range: [0, 102],
      facets: [{ type: 'media', indices: [103, 126], original: 'https://t.co/c95bdnQGSN' }],
    } }));
    expect(result.text).toBe(text);
  });
  it('maps facets after decoding raw text once', () => {
    const text = '🔥 &lt;3 &amp; &amp;gt; #hello https://t.co/link';
    const hashtag = [...text.slice(0, text.indexOf('#'))].length;
    const link = [...text.slice(0, text.indexOf('https:'))].length;
    const result = normalizePost(rawPost({ raw_text: {
      text,
      facets: [
        { type: 'hashtag', indices: [hashtag, hashtag + 6] },
        { type: 'url', indices: [link, [...text].length], original: 'https://t.co/link', display: 'example.com', replacement: 'https://example.com/?x=1&y=2' },
      ],
    } }));
    expect(result.text).toBe('🔥 <3 & &gt; #hello example.com');
    expect(result.facets.map(facet => result.text.slice(facet.start, facet.end))).toEqual(['#hello', 'example.com']);
    expect(result.facets[1].url).toBe('https://example.com/?x=1&y=2');
  });
  it('preserves literal entity spellings in provider display text', () => {
    const text = 'Write &amp; for an ampersand.';
    expect(normalizePost(rawPost({ text })).text).toBe(text);
  });
  it('preserves all three emoji in post 2123796985161322997 without breaking export encoding', () => {
    const text = 'Que maravilla de publicidad... \n🤣🤣🤣';
    const result = normalizePost(rawPost({ id: '2123796985161322997', text, is_note_tweet: false, raw_text: { text: `${text} https://t.co/rvm7b3Mc3V`, display_text_range: [0, 35], facets: [{ type: 'media', indices: [36, 59], original: 'https://t.co/rvm7b3Mc3V' }] } }));
    expect(result.text).toBe(text);
    expect(() => encodeURIComponent(result.text)).not.toThrow();
  });
  it.each([false, true])('maps links and emphasis after emoji on a post with is_note_tweet=%s', is_note_tweet => {
    const text = '🌿 Read https://t.co/abc now';
    const result = normalizePost(rawPost({ text, is_note_tweet, raw_text: { text, display_text_range: [0, is_note_tweet ? text.length : [...text].length], facets: [{ type: 'bold', indices: [2, 6] }, { type: 'url', indices: [7, 23], original: 'https://t.co/abc', display: 'example.com', replacement: 'https://example.com' }] } }));
    expect(result.text).toBe('🌿 Read example.com now');
    expect(result.text.slice(result.facets[0].start, result.facets[0].end)).toBe('Read');
    expect(result.text.slice(result.facets[1].start, result.facets[1].end)).toBe('example.com');
  });
  it('maps both display boundaries after emoji and rebases visible facets', () => {
    const text = '🌿 @user 🤣 #hello https://t.co/media';
    const result = normalizePost(rawPost({ text, raw_text: { text, display_text_range: [8, 16], facets: [{ type: 'mention', indices: [2, 7] }, { type: 'hashtag', indices: [10, 16] }] } }));
    expect(result.text).toBe('🤣 #hello');
    expect(result.facets).toEqual([{ type: 'hashtag', start: 3, end: 9 }]);
  });
  it('removes attached media after emoji when no display range is supplied', () => {
    const text = '🤣🤣🤣 https://t.co/media';
    const result = normalizePost(rawPost({ text, raw_text: { text, facets: [{ type: 'media', indices: [4, [...text].length], original: 'https://t.co/media' }] } }));
    expect(result.text).toBe('🤣🤣🤣');
  });
  it('preserves note prose when a stale media facet points into the full note text', () => {
    const text = 'We were reluctant to once again set up our cameras up for yet another “No Show”.';
    const start = text.indexOf('cameras');
    const result = normalizePost(rawPost({ is_note_tweet: true, text, raw_text: { text, display_text_range: [0, text.length], facets: [{ type: 'media', indices: [start, start + 23], original: 'https://t.co/staleMedia', replacement: 'https://x.com/user/status/1/photo/1' }] } }));
    expect(result.text).toBe(text);
  });
  it('preserves IDs and orders media.all without duplicating photos/videos', () => {
    const media = [photo('1'), { id: '2', type: 'video', url: 'https://video.twimg.com/a/720x1280/b.mp4', thumbnail_url: 'https://pbs.twimg.com/2.jpg', width: 1080, height: 1920, duration: 12.306, formats: [{ url: 'https://video.twimg.com/a/720x1280/b.mp4', bitrate: 2176000, container: 'mp4', codec: 'h264' }, { url: 'https://video.twimg.com/b.m3u8', container: 'm3u8' }] }, photo('3'), photo('4')];
    const post = normalizePost(rawPost({ media: { all: media, photos: [media[0], media[2], media[3]], videos: [media[1]] } }));
    expect(post.id).toBe('1903302115721629989'); expect(post.media.map(m => m.id)).toEqual(['1', '2', '3', '4']); expect(post.media[1].formats).toHaveLength(1); expect(post.media[1].formats[0]).toMatchObject({ width: 720, height: 1280, codec: 'h264' }); expect(post.media[1].duration).toBe(12.306);
  });
  it('handles four photo posts', () => expect(normalizePost(rawPost({ media: { all: ['1', '2', '3', '4'].map(photo) } })).media).toHaveLength(4));
  it('turns a tombstone into an unavailable quote without failing the main post', () => expect(normalizePost(rawPost({ quote: { type: 'tombstone', reason: 'private', message: 'Unavailable' } })).quoteUnavailable).toBe(true));
  it('includes a quote and MP4-backed animated GIF', () => {
    const result = normalizePost(rawPost({ quote: rawPost({ id: '20', text: 'Quoted' }), media: { all: [{ id: '1', type: 'gif', url: 'https://video.twimg.com/a.mp4', thumbnail_url: 'https://pbs.twimg.com/a.jpg', width: 400, height: 400 }] } }));
    expect(result.quote?.text).toBe('Quoted'); expect(result.media[0].type).toBe('gif'); expect(result.media[0].formats).toHaveLength(1);
  });
  it('converts note-tweet code-point offsets before URL replacement and rich text mapping', () => {
    const text = '🌿 Read https://t.co/abc now';
    const result = normalizePost(rawPost({ is_note_tweet: true, text, raw_text: { text, display_text_range: [0, text.length], facets: [{ type: 'bold', indices: [2, 6] }, { type: 'url', indices: [7, 23], display: 'example.com', replacement: 'https://example.com' }] } }));
    expect(result.text).toBe('🌿 Read example.com now');
    expect(result.text.slice(result.facets[0].start, result.facets[0].end)).toBe('Read');
    expect(result.text.slice(result.facets[1].start, result.facets[1].end)).toBe('example.com');
  });
  it('keeps overlapping emphasis when a link expands', () => {
    const text = 'Read https://t.co/x';
    const result = normalizePost(rawPost({ text, raw_text: { text, display_text_range: [0, text.length], facets: [{ type: 'bold', indices: [0, text.length] }, { type: 'url', indices: [5, text.length], display: 'a-longer-example.com', replacement: 'https://example.com' }] } }));
    expect(result.facets[0].end).toBe(result.text.length); expect(result.text.slice(result.facets[1].start)).toBe('a-longer-example.com');
  });
  it('suppresses attached media and quoted-post URL text', () => {
    const text = 'Hello https://t.co/q https://t.co/m';
    const result = normalizePost(rawPost({ text, quote: rawPost({ id: '20' }), raw_text: { text, display_text_range: [0, text.length], facets: [{ type: 'url', indices: [6, 20], replacement: 'https://x.com/jack/status/20', display: 'x.com/jack/status/20' }, { type: 'media', indices: [21, text.length] }] } }));
    expect(result.text).toBe('Hello');
  });
  it('normalizes polls and missing optional avatar', () => {
    const result = normalizePost(rawPost({ poll: { choices: [{ label: 'Yes', count: 5 }, { label: 'No', count: 2 }], total_votes: 7, ends_at: '2026-11-09T00:00:00Z' } }));
    expect(result.poll?.totalVotes).toBe(7); expect(result.poll?.options[0]).toEqual({ label: 'Yes', votes: 5 }); expect(result.author.avatar).toBe(FALLBACK_AVATAR);
  });
  it('rejects malformed primary posts and arbitrary provider media', () => { expect(() => normalizePost({ id: 123 })).toThrow(/unexpected response/); expect(() => normalizePost(rawPost({ media: { all: [{ ...photo('1'), url: 'https://evil.example/a.jpg' }] } }))).toThrow(/safely/); });
});

describe('reply context', () => {
  const start = { parents: [], thread: new Map() };
  const root = rawPost({ id: '1195816682624675840', media: { all: [photo('root')] }, community_note: { text: 'Root note' } });
  const direct = rawPost({ id: '1196117244134096896', replying_to: { status: root.id, screen_name: 'Protokahn' } });
  const middle = { ...direct, id: '1196113006704246789' };
  const nested = rawPost({ id: '1196667598185861121', replying_to: { status: middle.id, screen_name: 'AVARY' } });

  it('accepts a string status ID or a validated X link and keeps handle-only replies intact', () => {
    expect(normalizePost(direct)).toMatchObject({ parentId: root.id, replyingTo: 'Protokahn' });
    expect(normalizePost(rawPost({ replying_to: { url: `https://x.com/Protokahn/status/${root.id}` } })).parentId).toBe(root.id);
    expect(normalizePost(rawPost({ replying_to: 'Protokahn' }))).toMatchObject({ replyingTo: 'Protokahn' });
    expect(normalizePost(rawPost({ replying_to: { id: '123', status: '../1', url: 'https://example.com/a/status/1' } })).parentId).toBeUndefined();
  });

  it('follows the exact branch, reuses thread data and only fetches images at the requested depth', async () => {
    const fetch = vi.fn(async (url: string) => url === photo('root').url
      ? new Response(new Uint8Array([1]), { headers: { 'content-type': 'image/png' } })
      : Response.json({ code: 200, status: nested, thread: [middle, root, direct, nested] }));
    vi.stubGlobal('fetch', fetch);
    const post = normalizePost(nested);
    const one = await loadEarlierPost(post, start);
    expect(one.parents.map(p => p.id)).toEqual([middle.id]);
    expect(fetch.mock.calls.map(([url]) => url)).toEqual([`https://api.fxtwitter.com/2/thread/${nested.id}`]);
    const two = await loadEarlierPost(post, one);
    expect(two.parents.map(p => p.id)).toEqual([middle.id, root.id]);
    expect(two.parents[1].media[0].url).toMatch(/^data:image\/png/);
    expect(one.parents).toHaveLength(1);
    const notes = await loadCommunityNotes({ ...post, parents: two.parents }, undefined, two.thread);
    expect(notes.notes.get(root.id)?.text).toBe('Root note');
    expect((await loadCommunityNotes({ ...post, parents: one.parents }, undefined, two.thread)).notes.size).toBe(0);
    await expect(loadEarlierPost(post, two)).rejects.toThrow(/No earlier/);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('requests translated parent posts instead of using untranslated cached thread entries', async () => {
    const translation = { text: 'Texto en español', target_lang: 'es', source_lang: 'en' };
    const fetch = vi.fn(async (url: string) => {
      const status = url.endsWith('/'+middle.id+'?lang=es') ? { ...middle, translation } :
        url.endsWith('/'+root.id+'?lang=es') ? { ...rawPost({ id: root.id }), translation } : null;
      return Response.json({ code: status ? 200 : 404, status });
    });
    vi.stubGlobal('fetch', fetch);
    const post = normalizePost(nested, true, 'es');
    const one = await loadEarlierPost(post, { ...start, thread: new Map([[middle.id, middle], [root.id, root]]) });
    const two = await loadEarlierPost(post, one);
    expect(two.parents.map(p => p.translation?.text)).toEqual(['Texto en español', 'Texto en español']);
    expect(fetch.mock.calls.map(([url]) => url)).toEqual([middle.id, root.id].map(id => `https://api.fxtwitter.com/2/status/${id}?lang=es`));
  });

  it('retrieves a missing parent directly when the thread endpoint fails', async () => {
    const fetch = vi.fn().mockResolvedValueOnce(new Response(null, { status: 503 }))
      .mockResolvedValueOnce(Response.json({ code: 200, status: middle }));
    vi.stubGlobal('fetch', fetch);
    const result = await loadEarlierPost(normalizePost(nested), start);
    expect(fetch.mock.calls[1][0]).toBe(`https://api.fxtwitter.com/2/status/${middle.id}`);
    expect(result.parents[0].id).toBe(middle.id);
  });

  it.each([404, 200])('keeps existing context when the next parent is missing or resolves to the wrong ID (%i)', async code => {
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ code, status: direct })));
    const chain = { ...start, parents: [normalizePost(middle)] };
    await expect(loadEarlierPost(normalizePost(nested), chain)).rejects.toThrow();
    expect(chain.parents.map(post => post.id)).toEqual([middle.id]);
  });

  it('stops cycles and does not fall back to another request after cancellation', async () => {
    const controller = new AbortController();
    const fetch = vi.fn(async () => { controller.abort(); throw controller.signal.reason; });
    vi.stubGlobal('fetch', fetch);
    const post = normalizePost(nested);
    await expect(loadEarlierPost(post, { ...start, parents: [{ ...normalizePost(middle), parentId: post.id }] })).rejects.toThrow(/No earlier/);
    await expect(loadEarlierPost(post, start, controller.signal)).rejects.toHaveProperty('name', 'AbortError');
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});

describe('quote context', () => {
  const video = { id: 'clip', type: 'video', url: 'https://video.twimg.com/clip.mp4', thumbnail_url: 'https://pbs.twimg.com/clip.jpg' };
  const last = rawPost({ id: '2131808176781623634', media: { all: [video] }, community_note: { text: 'Video context' } });
  const second = rawPost({ id: '2132119719440490595', media: { all: [photo('still')] } });
  const first = rawPost({ id: '2132356987585429538' });
  const root = normalizePost(rawPost({ id: '2132499092479635956', quote: first }));
  const start = initialQuotes(root);
  const image = () => new Response(new Uint8Array([1]), { headers: { 'content-type': 'image/png' } });

  it('follows one embedded quote per lookup, embeds new media only and restores hidden levels', async () => {
    const fetch = vi.fn(async (url: string) => {
      if (url.startsWith('https://pbs.twimg.com')) return image();
      const status = url.endsWith(first.id) ? { ...first, quote: second } : { ...second, quote: last };
      return Response.json({ code: 200, status });
    });
    vi.stubGlobal('fetch', fetch);
    const two = await loadNextQuote(start);
    expect(two.posts[2].media[0].url).toMatch(/^data:image/);
    expect(fetch).toHaveBeenCalledTimes(2);
    const three = await loadNextQuote(two);
    expect(three.posts[3].media[0]).toMatchObject({ thumbnail: expect.stringMatching(/^data:image/), formats: [{ url: video.url, type: 'video/mp4' }] });
    expect(fetch.mock.calls.map(([url]) => url)).toEqual([
      `https://api.fxtwitter.com/2/status/${first.id}`, photo('still').url,
      `https://api.fxtwitter.com/2/status/${second.id}`, video.thumbnail_url,
    ]);
    const hidden = { ...three, depth: 0 };
    expect(buildFrame(root, [], 0, new Map([[root.id, hidden]])).quote).toBeUndefined();
    const restored = await loadNextQuote({ ...three, depth: 2 });
    const frame = buildFrame(root, [], 0, new Map([[root.id, restored]]));
    expect(quoteChain(frame).map(p => p.id)).toEqual([root.id, first.id, second.id, last.id]);
    expect(quoteChain(root)).toHaveLength(2);
    expect(fetch).toHaveBeenCalledTimes(4);
  });

  it('keeps the requested language on every expanded quote despite untranslated cached statuses', async () => {
    const translation = (text: string) => ({ text, target_lang: 'en', source_lang: 'ja' });
    const original = rawPost({ id: '100', quote: rawPost({ id: '101' }) });
    const firstStatus = rawPost({ id: '101', quote: rawPost({ id: '102', translation: translation('Second quote') }) });
    const secondStatus = rawPost({ id: '102', quote: rawPost({ id: '103', translation: translation('Third quote') }) });
    const statuses: StatusCache = new Map([['101', rawPost({ id: '101', quote: rawPost({ id: '102' }) })], ['102', rawPost({ id: '102', quote: rawPost({ id: '103' }) })]]);
    const fetch = vi.fn(async (url: string) => {
      const status = url.endsWith('/100?lang=en') ? original :
        url.endsWith('/101?lang=en') ? firstStatus :
        url.endsWith('/102?lang=en') ? secondStatus : null;
      return Response.json({ code: status ? 200 : 404, status });
    });
    vi.stubGlobal('fetch', fetch);
    const post = await loadPost('https://x.com/example/status/100/en?s=19');
    expect(post.translation).toBeUndefined();
    expect(post.requestedTranslationLanguage).toBe('en');
    const two = await loadNextQuote(initialQuotes(post), statuses);
    const three = await loadNextQuote(two, statuses);
    expect(three.posts.map(p => p.id)).toEqual(['100', '101', '102', '103']);
    expect(three.posts[2].translation?.text).toBe('Second quote');
    expect(three.posts[3].translation?.text).toBe('Third quote');
    const restored = await loadNextQuote({ ...three, depth: 2 }, statuses);
    expect(restored.posts[3].translation?.text).toBe('Third quote');
    expect(fetch.mock.calls.map(([url]) => url)).toEqual(['100', '101', '102'].map(id => `https://api.fxtwitter.com/2/status/${id}?lang=en`));
  });

  it('reuses full thread statuses, checks notes at every visible level and stops at the last quote', async () => {
    const statuses: StatusCache = new Map();
    const fetch = vi.fn(async (url: string) => {
      if (url.endsWith('.jpg')) return image();
      const status = url.endsWith(root.id) ? rawPost({ id: root.id, quote: first }) :
        url.endsWith(first.id) ? { ...first, quote: second } : { ...second, quote: last };
      return Response.json({ code: 200, status });
    });
    vi.stubGlobal('fetch', fetch);
    const notes = await loadCommunityNotes(root, undefined, undefined, statuses);
    expect(notes.notes.size).toBe(0);
    expect(fetch).toHaveBeenCalledTimes(2);
    const two = await loadNextQuote(start, statuses);
    await loadCommunityNotes(buildFrame(root, [], 0, new Map([[root.id, two]])), undefined, undefined, statuses);
    const three = await loadNextQuote(two, statuses);
    const frame = buildFrame(root, [], 0, new Map([[root.id, three]]));
    expect((await loadCommunityNotes(frame, undefined, undefined, statuses)).notes.get(last.id)?.text).toBe('Video context');
    expect(fetch).toHaveBeenCalledTimes(5);
    statuses.set(last.id, last);
    expect(quoteEnd(three, statuses)).toBe('complete');
    expect(quoteEnd({ ...three, depth: 2 }, statuses)).toBeUndefined();
  });

  it.each([[undefined, 'complete'], [{ type: 'tombstone' }, 'unavailable'], [rawPost({ id: root.id }), 'unavailable']] as const)(
    'stops at missing, restricted and circular quotes (%j)', async (quote, end) => {
      vi.stubGlobal('fetch', vi.fn(async () => Response.json({ code: 200, status: { ...first, quote } })));
      expect(await loadNextQuote(start)).toEqual({ ...start, end });
    });

  it('keeps the last good level through mismatched IDs, failed assets, cancellation and retry', async () => {
    const fetch = vi.fn().mockResolvedValueOnce(Response.json({ code: 200, status: second }))
      .mockResolvedValueOnce(Response.json({ code: 200, status: { ...first, quote: second } }))
      .mockResolvedValueOnce(new Response(null, { status: 503 }))
      .mockResolvedValueOnce(Response.json({ code: 200, status: { ...first, quote: second } }))
      .mockResolvedValueOnce(image());
    vi.stubGlobal('fetch', fetch);
    await expect(loadNextQuote(start)).rejects.toThrow(/verified/);
    await expect(loadNextQuote(start)).rejects.toThrow(/image/);
    await expect(loadNextQuote(start, undefined, AbortSignal.abort())).rejects.toHaveProperty('name', 'AbortError');
    expect(start.posts).toHaveLength(2);
    expect((await loadNextQuote(start)).depth).toBe(2);
    expect(fetch).toHaveBeenCalledTimes(5);
  });
});

describe('Community Notes', () => {
  const postId = '2130093555305807923';
  const quoteId = '2129967099359469994';
  const post = normalizePost(rawPost({ id: postId, community_note: null, quote: rawPost({ id: quoteId, community_note: null }) }));
  const mainNote = { text: 'Context on the main post.' };
  const quoteNote = { text: 'Quote context.\n\nexample.org/source…', facets: [
    { type: 'url', indices: [16, 35], display: 'example.org/source…', replacement: 'https://example.org/source?a=1&amp;b=2' },
  ] };

  it('normalizes inline note text and links on their own cards', async () => {
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    const inlinePost = normalizePost(rawPost({ id: postId, community_note: mainNote, quote: rawPost({ id: quoteId, community_note: quoteNote }) }));
    const result = await loadCommunityNotes(inlinePost);
    expect(result.incomplete).toBe(false);
    expect(result.notes.get(postId)).toEqual({ text: mainNote.text, links: [] });
    expect(result.notes.get(quoteId)).toEqual({ text: quoteNote.text, links: [{ start: 16, end: 35, url: 'https://example.org/source?a=1&b=2' }] });
    expect(fetch).not.toHaveBeenCalled();
  });

  it('preserves note text and validates source links and offsets', () => {
    const community_note = { text: '  🌿 🌱 docs… invalid  ', facets: [
      { type: 'url', indices: [8, 13], display: 'docs…', replacement: 'https://example.org/docs' },
      { type: 'url', indices: [9, 16], display: 'invalid', replacement: 'javascript:alert(1)' },
      { type: 'url', indices: [-1, 8], display: 'unrelated', replacement: 'https://example.org' },
    ] };
    expect(normalizePost(rawPost({ community_note })).communityNote).toEqual({ text: '🌿 🌱 docs… invalid', links: [{ start: 6, end: 11, url: 'https://example.org/docs' }] });
    expect(normalizePost(rawPost({ community_note: { text: ' \n ' } })).communityNote).toBeUndefined();
  });

  it.each([
    [mainNote, null, [postId]],
    [null, quoteNote, [quoteId]],
    [mainNote, quoteNote, [postId, quoteId]],
    [null, null, []],
  ] as const)('finds only notes returned for the requested post IDs (%j, %j)', async (main, quote, ids) => {
    const fetch = vi.fn(async (url: string) => {
      const id = new URL(url).pathname.split('/').at(-1);
      return Response.json({ code: 200, status: rawPost({ id, community_note: id === postId ? main : quote }) });
    });
    vi.stubGlobal('fetch', fetch);
    const result = await loadCommunityNotes(post);
    expect(result.incomplete).toBe(false);
    expect([...result.notes.keys()]).toEqual(ids);
    expect(fetch.mock.calls.map(([url]) => url)).toEqual([postId, quoteId].map(id => `https://api.fxtwitter.com/2/thread/${id}`));
  });

  it('keeps the available note when the other lookup fails or resolves to a different ID', async () => {
    const fetch = vi.fn(async (url: string) => url.endsWith(quoteId)
      ? Response.json({ code: 200, status: rawPost({ id: postId, community_note: mainNote }) })
      : new Response(null, { status: 503 }));
    vi.stubGlobal('fetch', fetch);
    const result = await loadCommunityNotes({ ...post, quote: { ...post.quote!, communityNote: { text: quoteNote.text, links: [] } } });
    expect(fetch).toHaveBeenCalledTimes(1);
    expect([...result.notes.keys()]).toEqual([quoteId]);
    expect(result.incomplete).toBe(true);

    const mismatched = await loadCommunityNotes(post);
    expect(mismatched.notes.size).toBe(0);
    expect(mismatched.incomplete).toBe(true);
  });

  it('discards late results after cancellation and leaves unavailable quotes alone', async () => {
    const controller = new AbortController();
    let finish!: (body: unknown) => void;
    const fetch = vi.fn(async (_url: string, _options: RequestInit) => ({ ok: true, json: () => new Promise(resolve => { finish = resolve; }) }));
    vi.stubGlobal('fetch', fetch);
    const request = loadCommunityNotes({ ...post, quote: undefined, quoteUnavailable: true }, controller.signal);
    await vi.waitFor(() => expect(finish).toBeTypeOf('function'));
    controller.abort();
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch.mock.calls[0][1].signal?.aborted).toBe(true);
    finish({ code: 200, status: rawPost({ id: postId, community_note: mainNote }) });
    await expect(request).rejects.toHaveProperty('name', 'AbortError');
  });
});

describe('network behavior', () => {
  it.each([401, 403, 404, 429, 500])('handles HTTP-200 JSON error %s', async code => { vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ code }), { status: 200 }))); await expect(loadPost('https://x.com/user/status/20')).rejects.toThrow(code === 404 ? /could not be found/ : code === 429 ? /busy/ : code < 404 ? /private or restricted/ : /temporarily unavailable/); });
  it('handles HTTP errors before parsing JSON', async () => { vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('Bad gateway', { status: 502 }))); await expect(loadPost('https://x.com/user/status/20')).rejects.toThrow(/temporarily unavailable/); });
  it('handles changed and malformed JSON responses', async () => { vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('not json', { status: 200 }))); await expect(loadPost('https://x.com/user/status/20')).rejects.toThrow(/unexpected response/); });
  it('loads a text post and uses a local avatar fallback', async () => { const fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({ code: 200, status: rawPost({ id: '20' }) }))); vi.stubGlobal('fetch', fetch); const post = await loadPost('https://x.com/user/status/20'); expect(post.text).toBe('Hello world'); expect(fetch).toHaveBeenCalledTimes(1); expect(fetch.mock.calls[0][0]).toBe('https://api.fxtwitter.com/2/status/20'); });
  it('keeps attribution tied to each submitted repost ID after canonical resolution', async () => {
    const originalId = '2129073787836469727';
    const repostId = '2129078761974862119';
    const anotherRepostId = '2129078761974862120';
    const quoteId = '2129014936697278685';
    const originalUrl = `https://x.com/KirscheVerstahl/status/${originalId}`;
    const repostUrl = `https://x.com/nayibbukele/status/${repostId}?s=20`;
    const reposters = new Map([
      [repostId, { id: '20736511', name: 'Nayib Bukele', screen_name: 'nayibbukele' }],
      [anotherRepostId, { id: '9007199254740993', name: 'Another Reposter', screen_name: 'another' }],
    ]);
    const original = rawPost({ id: originalId, author: { name: 'Kirsche', screen_name: 'KirscheVerstahl' }, quote: rawPost({ id: quoteId, text: 'Jardín mágico' }) });
    const fetch = vi.fn(async (url: string) => {
      const requestedId = new URL(url).pathname.split('/').at(-1)!;
      const response = Response.json({ code: 200, status: { ...original, reposted_by: reposters.get(requestedId) ?? null } });
      Object.defineProperty(response, 'url', { value: `https://api.fxtwitter.com/2/status/${originalId}` });
      return response;
    });
    vi.stubGlobal('fetch', fetch);

    const repost = await loadPost(repostUrl);
    const ordinaryPost = await loadPost(originalUrl);
    const anotherRepost = await loadPost(`https://x.com/another/status/${anotherRepostId}`);

    expect(fetch.mock.calls.map(([url]) => url)).toEqual([repostId, originalId, anotherRepostId].map(id => `https://api.fxtwitter.com/2/status/${id}`));
    expect(repost).toMatchObject({
      id: originalId, url: originalUrl, author: { handle: 'KirscheVerstahl' }, quote: { id: quoteId, text: 'Jardín mágico' },
      repost: { id: repostId, url: repostUrl, user: { id: '20736511', name: 'Nayib Bukele', handle: 'nayibbukele' } },
    });
    expect(ordinaryPost.repost).toBeUndefined();
    expect(ordinaryPost.repostAttributionUnavailable).toBeUndefined();
    expect(anotherRepost).toMatchObject({ id: originalId, repost: { id: anotherRepostId, user: { id: '9007199254740993', name: 'Another Reposter' } } });
  });
  it.each([null, { id: '20736511', screen_name: 'nayibbukele' }])('loads the original with a warning when repost metadata is unusable: %j', async reposted_by => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({ code: 200, status: rawPost({ reposted_by }) })));

    const post = await loadPost('https://x.com/nayibbukele/status/2129078761974862119');

    expect(post).toMatchObject({ id: '1903302115721629989', text: 'Hello world', repostAttributionUnavailable: true });
    expect(post.repost).toBeUndefined();
  });
  it('loads the English translation requested by the sample post URL', async () => {
    const id = '2124310644971208818';
    const text = '你好';
    const translation = { text: 'Hello', target_lang: 'en', source_lang: 'zh' };
    const fetch = vi.fn().mockResolvedValue(Response.json({ code: 200, status: rawPost({ id, text, translation }) }));
    vi.stubGlobal('fetch', fetch);

    const post = await loadPost(`https://x.com/kenzoma1995/status/${id}/en`);

    expect(fetch.mock.calls[0][0]).toBe(`https://api.fxtwitter.com/2/status/${id}?lang=en`);
    expect(post).toMatchObject({ id, text, translation: { text: 'Hello', language: 'en', sourceLanguage: 'zh' } });
  });
  it('still loads the original post if the requested translation is unavailable', async () => {
    const fetch = vi.fn().mockResolvedValue(Response.json({ code: 200, status: rawPost() }));
    vi.stubGlobal('fetch', fetch);

    const post = await loadPost('https://twitter.com/example/status/1903302115721629989/ES/?s=20');

    expect(fetch.mock.calls[0][0]).toBe('https://api.fxtwitter.com/2/status/1903302115721629989?lang=es');
    expect(post.text).toBe('Hello world');
    expect(post.translation).toBeUndefined();
  });
  it('embeds images and does not send credentials', async () => { const fetch = vi.fn().mockResolvedValue(new Response(new Uint8Array([1, 2, 3]), { headers: { 'content-type': 'image/png' } })); vi.stubGlobal('fetch', fetch); await expect(loadMediaAsset('https://pbs.twimg.com/a.png')).resolves.toBe('data:image/png;base64,AQID'); expect(fetch.mock.calls[0][1].credentials).toBe('omit'); });
  it('rejects non-image responses and oversized images', async () => { vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('<html>', { headers: { 'content-type': 'text/html' } }))); await expect(loadMediaAsset('https://pbs.twimg.com/a.png')).rejects.toThrow(/unsupported image/); vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('x', { headers: { 'content-type': 'image/png', 'content-length': String(13 * 1024 * 1024) } }))); await expect(loadMediaAsset('https://pbs.twimg.com/a.png')).rejects.toThrow(/too large/); });
  it('does not replace cancellation with a connection error', async () => { const controller = new AbortController(); controller.abort(); vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new DOMException('Aborted', 'AbortError'))); await expect(loadPost('https://x.com/user/status/20', controller.signal)).rejects.toHaveProperty('name', 'AbortError'); });
  it('keeps cancellation connected while the response body is loading', async () => {
    let finishBody!: (value: unknown) => void;
    const fetch = vi.fn().mockResolvedValue({ ok: true, json: () => new Promise(resolve => { finishBody = resolve; }) });
    vi.stubGlobal('fetch', fetch);
    const controller = new AbortController();
    const loading = loadPost('https://x.com/user/status/20', controller.signal);
    await vi.waitFor(() => expect(finishBody).toBeTypeOf('function'));
    controller.abort();
    expect(fetch.mock.calls[0][1].signal.aborted).toBe(true);
    finishBody({ code: 200, status: rawPost() });
    await expect(loading).rejects.toHaveProperty('name', 'AbortError');
  });
});
