import { afterEach, describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { DEFAULT_SETTINGS, LIMITS } from './types';
import { getFrameDimensions } from './render';
import { allMedia, firstMotion, getSelectedMedia, mediaKey, PostFrameView } from './PostCard';
import { DEMO_POST } from './demo';
import { buildFrame, initialQuotes } from './quotes';

function element(width: number, height: number, slot?: { x: number; y: number; width: number; height: number }) {
  return {
    offsetWidth: width, offsetHeight: height,
    getBoundingClientRect: () => ({ x: -20000, y: 0 }),
    querySelector: () => slot ? { offsetWidth: slot.width, getBoundingClientRect: () => ({ ...slot, x: slot.x - 20000 }) } : null,
  } as unknown as HTMLElement;
}
afterEach(() => vi.unstubAllGlobals());
describe('shared frame geometry', () => {
  it('uses the explicit image scale rather than device pixel density', () => {
    expect(getFrameDimensions(element(600, 750), { ...DEFAULT_SETTINGS, scale: 3 })).toMatchObject({ width: 1800, height: 2250, ratio: 3 });
  });
  it('sizes the complete MP4 around its source without upscaling lower-resolution video', () => {
    vi.stubGlobal('getComputedStyle', () => ({ borderTopLeftRadius: '13px' }));
    const result = getFrameDimensions(element(600, 700, { x: 32, y: 200, width: 534, height: 300 }), DEFAULT_SETTINGS, { videoMode: true, videoSize: { width: 640, height: 360 } });
    expect(result.width).toBe(720);
    expect(result.height).toBe(840);
    expect(result.aperture?.width).toBeCloseTo(640);
    expect(result.aperture?.x).toBeCloseTo(32 * 640 / 534);
    expect(result.width % 2).toBe(0);
    expect(result.height % 2).toBe(0);
  });
  it('preserves 1080p media in the tall translated repost', () => {
    vi.stubGlobal('getComputedStyle', () => ({ borderTopLeftRadius: '13px' }));
    const result = getFrameDimensions(element(600, 1432, { x: 51, y: 450, width: 498, height: 280 }), { ...DEFAULT_SETTINGS, videoQuality: 1080 }, { videoMode: true, videoSize: { width: 1080, height: 608 } });
    expect(result).toMatchObject({ width: 1302, height: 3106, limited: false });
    expect(result.aperture?.width).toBeCloseTo(1080);
  });
  it.each([[2831, 1592], [600, 3000]])('fits a %i × %i video layout while keeping the full frame and slot proportional', (width, height) => {
    vi.stubGlobal('getComputedStyle', () => ({ borderTopLeftRadius: '13px' }));
    const size = getFrameDimensions(element(width, height, { x: 51, y: 450, width: 498, height: 280 }), { ...DEFAULT_SETTINGS, videoQuality: 1080 }, { videoMode: true, videoSize: { width: 1080, height: 608 } });
    expect(size.limited).toBe(true);
    expect(size.width % 2).toBe(0);
    expect(size.height % 2).toBe(0);
    expect(size.width * size.height).toBeLessThanOrEqual(LIMITS.videoPixels);
    expect(Math.max(size.width, size.height)).toBeLessThanOrEqual(LIMITS.videoSide);
    expect(size.width / size.height).toBeCloseTo(width / height, 2);
    expect(size.aperture?.width).toBeCloseTo(498 * size.ratio);
    expect(size.aperture?.y).toBeCloseTo(450 * size.ratio);
  });
  it('keeps the exact image scale above the old limits', () => {
    const settings = { ...DEFAULT_SETTINGS, scale: 4 } as const;
    expect(getFrameDimensions(element(2831, 1592), settings)).toMatchObject({ width: 11324, height: 6368, ratio: 4 });
    expect(getFrameDimensions(element(600, 4096), settings).height).toBe(16384);
  });
  it('rejects images above either new limit before allocation', () => {
    const settings = { ...DEFAULT_SETTINGS, scale: 4 } as const;
    expect(() => getFrameDimensions(element(600, 4097), settings)).toThrow(/above the image export limit/);
    expect(() => getFrameDimensions(element(2500, 2500), settings)).toThrow(/above the image export limit/);
  });
  it('requires an aperture for video export', () => {
    expect(() => getFrameDimensions(element(600, 750), DEFAULT_SETTINGS, { videoMode: true, videoSize: { width: 1280, height: 720 } })).toThrow(/Select a video/);
  });
});
describe('repost attribution', () => {
  it.each(['light', 'dim', 'dark'] as const)('renders the attribution above the original author in %s', theme => {
    const settings = { ...DEFAULT_SETTINGS, theme };
    const post = { ...DEMO_POST, repost: { id: '2129078761974862119', url: 'https://x.com/nayibbukele/status/2129078761974862119', user: { id: '20736511', name: 'Nayib Bukele', handle: 'nayibbukele' } } };
    const original = renderToStaticMarkup(createElement(PostFrameView, { post: DEMO_POST, settings }));
    const repost = renderToStaticMarkup(createElement(PostFrameView, { post, settings }));
    const row = repost.match(/<div class="post-repost">.*?<\/div>/)?.[0];

    expect(row).toContain('<bdi>Nayib Bukele</bdi> reposted');
    expect(repost.indexOf(row!)).toBeLessThan(repost.indexOf('<header class="post-author">'));
    expect(repost.replace(row!, '')).toBe(original);
  });
});
describe('reply frames', () => {
  const root = { ...DEMO_POST, id: 'root', text: 'First post' };
  const middle = { ...DEMO_POST, id: 'middle', text: 'Second post', replyingTo: 'first', media: [] };
  const reply = { ...DEMO_POST, text: 'Last post', replyingTo: 'second', media: [] };
  it.each([[], [middle], [root, middle]].map(parents => ({ parents })))('renders depth $parents.length in order with only the missing parent labeled', ({ parents }) => {
    const html = renderToStaticMarkup(createElement(PostFrameView, { post: { ...reply, parents }, settings: DEFAULT_SETTINGS }));
    expect(html.match(/(?:First|Second|Last) post/g)).toEqual([...parents, reply].map(post => post.text));
    expect(html.match(/post-connector/g) ?? []).toHaveLength(parents.length);
    expect(html.includes('Replying to')).toBe(parents.length < 2);
    expect(html.includes('Post image 1')).toBe(parents.includes(root));
  });
  it('keeps a single video slot when a parent also appears as a quote', () => {
    const parent = { ...middle, media: [{ ...root.media[0], type: 'video' as const }] };
    const post = { ...reply, quote: parent, parents: [root, parent] };
    const selection = firstMotion(post);
    expect(selection?.postId).toBe(middle.id);
    expect(allMedia(post)).toHaveLength(2);
    const html = renderToStaticMarkup(createElement(PostFrameView, { post, settings: DEFAULT_SETTINGS, selection, blankVideo: true }));
    expect(html.match(/data-video-aperture="true"/g)).toHaveLength(1);
    expect(html).toContain('Post image 1');
  });
});
describe('attachment selection', () => {
  const quote = { ...DEMO_POST, id: 'quote', media: [{ ...DEMO_POST.media[0], id: 'quoted-video', type: 'video' as const }] };
  const post = { ...DEMO_POST, quote };
  it('keeps photos, notes and one moving video beyond the third quote', () => {
    const deep = { ...quote, media: [...quote.media, ...DEMO_POST.media] };
    const nested = { ...DEMO_POST, quote: { ...DEMO_POST, id: 'one', quote: {
      ...DEMO_POST, id: 'two', quote: { ...DEMO_POST, id: 'three', quote: deep },
    } } };
    const selection = firstMotion(nested);
    expect(selection?.postId).toBe(deep.id);
    expect(allMedia(nested)).toHaveLength(6);
    const notes = new Map([[deep.id, { text: 'Deep note', links: [] }]]);
    const html = renderToStaticMarkup(createElement(PostFrameView, { post: nested, settings: DEFAULT_SETTINGS, selection, notes, blankVideo: true }));
    expect(html.match(/quoted-card/g)).toHaveLength(4);
    expect(html.match(/Post image 1/g)).toHaveLength(5);
    expect(html.match(/data-video-aperture="true"/g)).toHaveLength(1);
    expect(html).toContain('Deep note');
  });
  it('changes quote depth independently on a reply and its parent', () => {
    const parent = { ...post, id: 'parent' };
    const hidden = { ...initialQuotes(post), depth: 0 };
    const contexts = new Map([[post.id, hidden]]);
    const frame = buildFrame(post, [parent], 1, contexts);
    expect(frame.quote).toBeUndefined();
    expect(frame.parents?.[0].quote).toBe(quote);
    expect(firstMotion(frame)?.postId).toBe(quote.id);
    expect(firstMotion(buildFrame(post, [parent], 0, contexts))).toBeUndefined();
  });
  it('finds motion attachments in a quoted post without losing their owner', () => {
    expect(firstMotion(post)).toEqual({ postId: 'quote', mediaId: 'quoted-video' });
    expect(allMedia(post)).toHaveLength(2);
    expect(getSelectedMedia(post, firstMotion(post))?.type).toBe('video');
  });
  it('matches media and containing post together', () => {
    expect(getSelectedMedia(post, { postId: 'wrong', mediaId: 'quoted-video' })).toBeUndefined();
  });
});

describe('multi-photo selection and layouts', () => {
  const photos = Array.from({ length: 8 }, (_, i) => ({
    ...DEMO_POST.media[0], id: `portrait-${i + 1}`, url: `https://pbs.twimg.com/media/portrait-${i+1}.jpg`, width: 1440, height: 1800,
  }));
  const post = { ...DEMO_POST, id: 'gallery', text: 'Gallery with eight photos', media: photos };
  const render = (photoLayout: typeof DEFAULT_SETTINGS.photoLayout, excludedPhotos = new Set<string>()) =>
    renderToStaticMarkup(createElement(PostFrameView, { post, settings: { ...DEFAULT_SETTINGS, photoLayout }, excludedPhotos }));
  it('includes all eight photos and keeps source order when several are excluded', () => {
    const html = render('crop', new Set([mediaKey(post.id, photos[1].id), mediaKey(post.id, photos[5].id)]));
    expect([...html.matchAll(/src="https:\/\/pbs\.twimg\.com\/media\/(portrait-\d+\.jpg)"/g)].map(match => match[1])).toEqual([1,3,4,5,7,8].map(i => `portrait-${i}.jpg`));
    expect(html).toContain('Gallery with eight photos');
  });
  it('allows all photos to be omitted without removing text, author or date', () => {
    const html = render('fit', new Set(photos.map(photo => mediaKey(post.id, photo.id))));
    expect(html).not.toContain('post-media-grid');
    expect(html).toContain('Gallery with eight photos');
    expect(html).toContain('post-author');
    expect(html).toContain('post-date');
  });
  it('a single selected photo takes its full proportional width in every layout', () => {
    const excluded = new Set(photos.slice(1).map(photo => mediaKey(post.id, photo.id)));
    for (const layout of ['crop', 'fit', 'natural', 'stack'] as const) {
      const html = render(layout, excluded);
      expect(html.match(/single-media/g)).toHaveLength(1);
      expect(html).toContain('aspect-ratio:1440 / 1800');
    }
  });
  it('renders four natural rows, without a cropped mosaic, for eight portraits', () => {
    const html = render('natural');
    expect(html.match(/layout-natural/g)).toHaveLength(4);
    expect(html.match(/grid-template-columns:minmax\(0, 50fr\) minmax\(0, 50fr\)/g)).toHaveLength(4);
    expect(html.match(/aspect-ratio:1440 \/ 1800/g)).toHaveLength(8);
  });
  it('fits mixed aspect ratios in a proportional row and makes an odd final image full-width', () => {
    const mixed = {...post, media: [photos[0], {...photos[1], width: 1800, height: 900}, photos[2]]};
    const html = renderToStaticMarkup(createElement(PostFrameView, { post: mixed, settings: {...DEFAULT_SETTINGS, photoLayout:'natural'} }));
    expect(html).toMatch(/grid-template-columns:minmax\(0, 28\.57[0-9]+fr\) minmax\(0, 71\.42[0-9]+fr\)/);
    expect(html.match(/single-media/g)).toHaveLength(1);
  });
  it('uses compact tiles in fit mode and full-width original proportions in stack mode', () => {
    expect(render('fit')).toContain('layout-fit');
    expect(render('stack').match(/single-media/g)).toHaveLength(8);
  });
  it('omits the right attachment in a quoted post with a matching media ID and preserves the selected video', () => {
    const video = {...photos[2], id:'video', type:'video' as const };
    const quote = {...post, id:'quote', media:[photos[0],video,photos[1]]};
    const html = renderToStaticMarkup(createElement(PostFrameView, {
      post: {...post, media:[photos[0]], quote}, settings:{...DEFAULT_SETTINGS,photoLayout:'natural'},
      selection: {postId:quote.id,mediaId:video.id}, blankVideo:true,
      excludedPhotos: new Set([mediaKey(quote.id, photos[0].id)]),
    }));
    expect(html.match(/src="https:\/\/pbs\.twimg\.com\/media\/portrait-1\.jpg"/g)).toHaveLength(1);
    expect(html.match(/src="https:\/\/pbs\.twimg\.com\/media\/portrait-2\.jpg"/g)).toHaveLength(1);
    expect(html.match(/data-video-aperture="true"/g)).toHaveLength(1);
    expect(html).toContain('quoted-card');
  });
});
