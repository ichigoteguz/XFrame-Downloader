import { runInNewContext } from 'node:vm';
import { describe, expect, it, vi } from 'vitest';
import { frameItBookmarklet, readFrameItPost } from './frameIt';

const destination = new URL('https://ichigoteguz.github.io/XFrame-Downloader/');

function runBookmarklet(source: string) {
  const assign = vi.fn<(url: string) => void>();
  const alert = vi.fn();
  const bookmarklet = frameItBookmarklet(destination);
  const script = decodeURIComponent(bookmarklet.slice('javascript:'.length));
  runInNewContext(script, { URL, URLSearchParams, window: { location: { href: source, assign }, alert } });
  return { assign, alert };
}

describe('Frame It bookmark', () => {
  it.each([
    ['https://x.com/example/status/123', 'https://x.com/example/status/123'],
    ['https://twitter.com/example/status/123/video/1?s=20&t=token#section', 'https://twitter.com/example/status/123/video/1'],
    ['https://x.com/example/status/123/photo/1', 'https://x.com/example/status/123/photo/1'],
    ['https://x.com/example/status/123/en?s=20', 'https://x.com/example/status/123/en'],
    ['https://mobile.twitter.com/i/web/status/123/', 'https://mobile.twitter.com/i/web/status/123/'],
  ])('hands off %s without losing the post path', (source, expected) => {
    const { assign, alert } = runBookmarklet(source);
    expect(alert).not.toHaveBeenCalled();
    expect(assign).toHaveBeenCalledOnce();
    const target = new URL(assign.mock.calls[0][0]);
    expect(target.origin + target.pathname).toBe(destination.href);
    expect(target.search).toBe('');
    expect(readFrameItPost(target.hash)).toBe(expected);
  });

  it.each([
    'https://x.com/home',
    'https://x.com/example',
    'https://x.com.example.com/example/status/123',
    'https://user:password@x.com/example/status/123',
    'https://x.com:8080/example/status/123',
    'https://example.com/example/status/123',
  ])('keeps the current page open for %s', source => {
    const { assign, alert } = runBookmarklet(source);
    expect(assign).not.toHaveBeenCalled();
    expect(alert).toHaveBeenCalledWith(expect.stringContaining('Open an individual X or Twitter post first'));
  });

  it.each(['', '#help', '#post=', '#post=javascript%3Aalert(1)', '#post=https%3A%2F%2Fx.com%2Fhome'])('ignores invalid or absent post input in %s', hash => {
    expect(readFrameItPost(hash)).toBe('');
  });
});
