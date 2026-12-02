import { parsePostUrl, POST_HOSTS, POST_PATH } from './provider';

export function frameItBookmarklet(destination: URL): string {
  const script = [
    '(() => {',
    'const source = new URL(window.location.href);',
    `const postHosts = ${JSON.stringify([...POST_HOSTS])};`,
    `const postPath = new RegExp(${JSON.stringify(POST_PATH.source)});`,
    `if (!['https:', 'http:'].includes(source.protocol) || !postHosts.includes(source.hostname) ||`,
    '    source.username || source.password || source.port || !postPath.test(source.pathname)) {',
    '  window.alert("Open an individual X or Twitter post first, then click Frame It.");',
    '  return;',
    '}',
    'source.search = "";',
    'source.hash = "";',
    `const target = new URL(${JSON.stringify(destination.href)});`,
    'target.hash = new URLSearchParams({ post: source.href }).toString();',
    'window.location.assign(target.href);',
    '})();',
  ].join('\n');
  return `javascript:${encodeURIComponent(script)}`;
}

export function readFrameItPost(hash: string): string {
  const post = new URLSearchParams(hash.slice(1)).get('post');
  if (!post) return '';
  try {
    parsePostUrl(post);
    return post;
  } catch {
    return '';
  }
}
