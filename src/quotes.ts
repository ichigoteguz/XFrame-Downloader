import type { FramedPost, Post } from './types';

export function quoteChain(post: Post): Post[] {
  const posts: Post[] = [];
  const seen = new Set<string>();
  for (let current: Post | undefined = post; current && !seen.has(current.id); current = current.quote) {
    seen.add(current.id);
    posts.push(current);
  }
  return posts;
}

export interface QuoteContext {
  // The linked post is level zero. Keep hidden levels for instant re-expansion.
  posts: Post[];
  depth: number;
  end?: 'complete' | 'unavailable';
}

export function initialQuotes(post: Post): QuoteContext {
  const posts = quoteChain(post);
  return { posts, depth: Math.min(1, posts.length - 1) };
}

function visibleQuotes(post: Post, contexts: ReadonlyMap<string, QuoteContext>): Post {
  const context = contexts.get(post.id);
  if (!context) return post;
  const { posts, depth } = context;
  let visible: Post = { ...posts[depth], quote: undefined };
  for (let i = depth - 1; i >= 0; i--) visible = { ...posts[i], quote: visible };
  return visible;
}

export function buildFrame(source: Post, parents: Post[], replyDepth: number, contexts: ReadonlyMap<string, QuoteContext>): FramedPost {
  return {
    ...visibleQuotes(source, contexts),
    parents: parents.slice(0, replyDepth).reverse().map(parent => visibleQuotes(parent, contexts)),
  };
}
