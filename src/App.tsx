import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ArrowDownToLine, ArrowRight, Camera, Check, CircleHelp, Clapperboard, Crop, ExternalLink, Film, Github, Image as ImageIcon, Link2, LoaderCircle, Maximize, Minus, Moon, Plus, RotateCcw, ShieldCheck, Sun, X } from 'lucide-react';
import { Brand, BrandMark } from './Brand';
import { FrameItSetup } from './FrameItSetup';
import { readFrameItPost } from './frameIt';
import { useSiteTheme } from './siteTheme';
import type { SiteTheme } from './siteTheme';
import { DEFAULT_SETTINGS, LIMITS } from './types';
import type { Background, CommunityNotesLookup, ExportSettings, FramedPost, MediaSelection, Post } from './types';
import { DEMO_POST } from './demo';
import { loadCommunityNotes, loadEarlierPost, loadNextQuote, loadPost, quoteEnd, type ReplyChain, type StatusCache } from './provider';
import { buildFrame, initialQuotes, type QuoteContext } from './quotes';
import { allMedia, BACKGROUNDS, firstMotion, getSelectedMedia, mediaKey, PostFrameView } from './PostCard';
import { captureFrame, getFrameDimensions } from './render';
import { exportVideo, fetchVideo, inspectVideo } from './video';
import { VIDEO_DURATION_LIMIT } from './videoLimits';
import type { VideoDownloadProgress, VideoInfo } from './video';

const STORAGE_KEY = 'xframe-downloader.settings.v1';
function storedSettings(): ExportSettings {
  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) || localStorage.getItem('postframe.settings.v1') || '{}');
    const allowed: Record<keyof ExportSettings, readonly unknown[]> = { photoLayout: ['crop', 'fit', 'natural', 'stack'], theme: ['light', 'dim', 'dark'], background: Object.keys(BACKGROUNDS), padding: ['s', 'm', 'l'], aspect: ['auto', '1:1', '4:5', '16:9', '9:16'], format: ['png', 'jpg'], scale: [2, 3, 4], videoQuality: [720, 1080] };
    return Object.fromEntries(Object.entries(DEFAULT_SETTINGS).map(([key, value]) => [key, allowed[key as keyof ExportSettings].includes(stored[key]) ? stored[key] : value])) as unknown as ExportSettings;
  } catch { return DEFAULT_SETTINGS; }
}
function downloadBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a'); link.href = url; link.download = name; document.body.append(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
function Options<T extends string | number>({ label, value, values, onChange, disabled, className = '' }: { label: string; value: T; values: { value: T; label: string; icon?: React.ReactNode }[]; onChange: (value: T) => void; disabled?: boolean; className?: string }) {
  return <div className={`segmented ${className}`} role="group" aria-label={label}>{values.map(item => <button key={item.value} type="button" disabled={disabled} aria-pressed={value === item.value} className={value === item.value ? 'active' : ''} onClick={() => onChange(item.value)}>{item.icon}{item.label}</button>)}</div>;
}
function Preview({ post, settings, selection, excludedPhotos, demo, videoUrl, centerOnLoad, notes }: { post: FramedPost; settings: ExportSettings; selection?: MediaSelection; excludedPhotos: ReadonlySet<string>; demo: boolean; videoUrl?: string; centerOnLoad: boolean; notes?: CommunityNotesLookup['notes'] }) {
  const outerRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const [bounds, setBounds] = useState({ width: 600, height: 550, scale: .8 });
  useLayoutEffect(() => {
    const outer = outerRef.current, frame = frameRef.current;
    if (!outer || !frame) return;
    const measure = () => setBounds({ width: frame.offsetWidth, height: frame.offsetHeight, scale: Math.min((outer.clientWidth - 64) / frame.offsetWidth, 1) });
    const observer = new ResizeObserver(measure); observer.observe(outer); observer.observe(frame); measure();
    return () => observer.disconnect();
  }, [post, settings, selection, excludedPhotos, notes]);
  useEffect(() => {
    if (!centerOnLoad) return;
    const frame = window.requestAnimationFrame(() => {
      const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      outerRef.current?.scrollIntoView({ block: 'center', inline: 'nearest', behavior: reduceMotion ? 'auto' : 'smooth' });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [centerOnLoad]);
  const media = getSelectedMedia(post, selection);
  return <div className="preview-stage" ref={outerRef}><div className="preview-scaled-space" style={{ width: bounds.width * bounds.scale, height: bounds.height * bounds.scale }}><div className="preview-scaled-frame" style={{ transform: `scale(${bounds.scale})` }}><PostFrameView ref={frameRef} post={post} settings={settings} selection={selection} excludedPhotos={excludedPhotos} videoUrl={!demo && media?.type !== 'photo' ? videoUrl : undefined} notes={notes}/></div></div></div>;
}
export default function App() {
  const [siteTheme, setSiteTheme] = useSiteTheme();
  const ThemeIcon = siteTheme === 'nell' ? Camera : siteTheme === 'dark' ? Moon : Sun;
  const [sourcePost, setSourcePost] = useState<Post>(DEMO_POST);
  const [chain, setChain] = useState<ReplyChain>({ parents: [], thread: new Map() });
  const [replyDepth, setReplyDepth] = useState(0);
  const [replyFailed, setReplyFailed] = useState(false);
  const loadingParent = replyDepth > chain.parents.length;
  const [quotes, setQuotes] = useState(new Map<string, QuoteContext>());
  const [quoteFailed, setQuoteFailed] = useState('');
  const [loadingQuote, setLoadingQuote] = useState('');
  const post = useMemo(() => buildFrame(sourcePost, chain.parents, replyDepth, quotes), [sourcePost, chain, replyDepth, quotes]);
  const quoteRoots = [sourcePost, ...chain.parents.slice(0, replyDepth)]
    .map((root, distance) => ({ root, distance })).filter(({ root }) => root.quote);
  const oldest = post.parents?.[0] ?? post;
  const [demo, setDemo] = useState(true);
  const [noteLookup, setNoteLookup] = useState<{ post: Post; result: CommunityNotesLookup; statuses: StatusCache }>();
  const [includeNotes, setIncludeNotes] = useState(false);
  const [frameItPost] = useState(() => readFrameItPost(window.location.hash));
  const [url, setUrl] = useState(frameItPost);
  const [centerPreview, setCenterPreview] = useState(false);
  const [settings, setSettings] = useState<ExportSettings>(storedSettings);
  const [selection, setSelection] = useState<MediaSelection | undefined>(() => firstMotion(DEMO_POST));
  const [excludedPhotos, setExcludedPhotos] = useState<ReadonlySet<string>>(() => new Set());
  const [mode, setMode] = useState<'image' | 'video'>(() => firstMotion(DEMO_POST) ? 'video' : 'image');
  const [phase, setPhase] = useState<'idle' | 'loading' | 'preparing' | 'exporting'>('idle');
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [{ dimensions, videoFrameLimited }, setFrameSize] = useState({ dimensions: '', videoFrameLimited: false });
  const [help, setHelp] = useState(false);
  const [videoSource, setVideoSource] = useState<{ key: string; blob: Blob; info: VideoInfo; url: string } | null>(null);
  const [videoCheck, setVideoCheck] = useState<'idle' | 'loading' | 'ready' | 'error' | 'canceled'>('idle');
  const [downloadProgress, setDownloadProgress] = useState<VideoDownloadProgress>({ loaded: 0 });
  const [videoAttempt, setVideoAttempt] = useState(0);
  const exportRef = useRef<HTMLDivElement>(null);
  const taskRef = useRef<AbortController | null>(null);
  const videoTaskRef = useRef<AbortController | null>(null);
  const busy = phase !== 'idle' || !!loadingQuote;
  const communityNotes = noteLookup?.post === post ? noteLookup.result : undefined;
  const visibleNotes = includeNotes ? communityNotes?.notes : undefined;
  const mediaList = allMedia(post);
  const photoList = mediaList.filter(item => item.media.type === 'photo');
  const allPhotosIncluded = photoList.every(item => !excludedPhotos.has(mediaKey(item.postId, item.media.id)));
  const includedCount = photoList.filter(item => !excludedPhotos.has(mediaKey(item.postId, item.media.id))).length;
  function togglePhoto(postId: string, mediaId: string) {
    const key = mediaKey(postId, mediaId);
    setExcludedPhotos(current => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
    setNotice('');
  }
  function toggleAllPhotos() {
    setExcludedPhotos(current => {
      const next = new Set(current);
      for (const item of photoList) {
        const key = mediaKey(item.postId, item.media.id);
        if (allPhotosIncluded) next.add(key);
        else next.delete(key);
      }
      return next;
    });
    setNotice('');
  }
  const selectedMedia = getSelectedMedia(post, selection);
  const hasVideo = selectedMedia && selectedMedia.type !== 'photo';
  const videoMode = mode === 'video' && !!hasVideo;
  const browserSupportsVideo = typeof VideoEncoder !== 'undefined' && typeof VideoDecoder !== 'undefined' && typeof OffscreenCanvas !== 'undefined';
  const videoKey = videoMode && !demo && selectedMedia ? `${post.id}:${selection?.postId}:${selectedMedia.id}:${settings.videoQuality}` : undefined;
  const readyVideo = videoSource && videoSource.key === videoKey ? videoSource : null;

  const load = useCallback(async (postUrl: string, source: 'frame-it' | 'manual') => {
    if (!postUrl.trim() || taskRef.current) return;
    const controller = new AbortController();
    taskRef.current = controller;
    setPhase('loading');
    setError('');
    setNotice('');
    try {
      const result = await loadPost(postUrl, controller.signal);
      if (controller.signal.aborted) return;
      const motion = firstMotion(result);
      setSourcePost(result);
      setQuotes(new Map());
      setQuoteFailed('');
      setChain({ parents: [], thread: new Map() });
      setReplyDepth(result.parentId ? 1 : 0);
      setReplyFailed(false);
      setDemo(false);
      setIncludeNotes(false);
      setNoteLookup(undefined);
      setSelection(motion);
      setExcludedPhotos(new Set());
      setMode(motion ? 'video' : 'image');
      setCenterPreview(source === 'frame-it');
    } catch (e) {
      if (!controller.signal.aborted) setError(e instanceof Error ? e.message : 'The post could not be loaded. Please try again.');
    } finally {
      if (taskRef.current === controller) {
        taskRef.current = null;
        setPhase('idle');
      }
    }
  }, []);

  useEffect(() => { try { localStorage.setItem(STORAGE_KEY, JSON.stringify(settings)); } catch { /* Preferences are optional. */ } }, [settings]);
  useEffect(() => () => taskRef.current?.abort(), []);
  useEffect(() => {
    if (!loadingParent) return;
    const controller = new AbortController();
    void loadEarlierPost(sourcePost, chain, controller.signal).then(result => {
      if (!controller.signal.aborted) setChain(result);
    }, () => {
      if (controller.signal.aborted) return;
      setReplyDepth(chain.parents.length);
      setReplyFailed(true);
    });
    return () => controller.abort();
  }, [sourcePost, chain, loadingParent]);
  useEffect(() => {
    if (demo || loadingParent || noteLookup?.post === post) return;
    const controller = new AbortController();
    const statuses = new Map(noteLookup?.statuses);
    void loadCommunityNotes(post, controller.signal, chain.thread, statuses).then(result => {
      if (!controller.signal.aborted) setNoteLookup({ post, result, statuses });
    }, () => {
      if (!controller.signal.aborted) setNoteLookup({ post, result: { notes: new Map(), incomplete: true }, statuses });
    });
    return () => controller.abort();
  }, [post, demo, loadingParent, chain.thread, noteLookup]);
  useEffect(() => {
    if (!frameItPost) return;
    // Let Strict Mode clean up its first mount before starting the request.
    const timer = window.setTimeout(() => { void load(frameItPost, 'frame-it'); }, 0);
    return () => window.clearTimeout(timer);
  }, [frameItPost, load]);
  useEffect(() => {
    const controller = new AbortController();
    videoTaskRef.current = controller;
    let sourceUrl: string | undefined;
    setVideoSource(null);
    if (!videoKey || !selectedMedia || !browserSupportsVideo) { setVideoCheck('idle'); return () => controller.abort(); }
    setVideoCheck('loading'); setError(''); setNotice(''); setDownloadProgress({ loaded: 0 });
    void (async () => {
      try {
        const source = await fetchVideo(selectedMedia, settings.videoQuality, controller.signal, value => { if (!controller.signal.aborted) setDownloadProgress(value); });
        const info = await inspectVideo(source);
        if (controller.signal.aborted) return;
        sourceUrl = URL.createObjectURL(source);
        setVideoSource({ key: videoKey, blob: source, info, url: sourceUrl });
        setVideoCheck('ready');
      } catch (e) {
        if (!controller.signal.aborted) { setVideoCheck('error'); setError(e instanceof Error ? e.message : 'The selected video could not be prepared. Reload the post or choose another quality.'); }
      }
    })();
    return () => { controller.abort(); if (videoTaskRef.current === controller) videoTaskRef.current = null; if (sourceUrl) URL.revokeObjectURL(sourceUrl); };
  }, [videoKey, selectedMedia, settings.videoQuality, browserSupportsVideo, videoAttempt]);
  useEffect(() => {
    const node = exportRef.current;
    if (!node) return;
    const update = () => {
      if (videoMode && !readyVideo) {
        const dimensions = videoCheck === 'error' ? 'Video unavailable' : videoCheck === 'canceled' ? 'Video canceled' : demo ? 'Load a video post' : !browserSupportsVideo ? 'Video not supported' : 'Checking video…';
        setFrameSize({ dimensions, videoFrameLimited: false });
        return;
      }
      try {
        const size = getFrameDimensions(node, settings, videoMode && readyVideo ? { videoMode: true, videoSize: readyVideo.info } : {});
        setFrameSize({ dimensions: `${size.width.toLocaleString()} × ${size.height.toLocaleString()} px`, videoFrameLimited: size.limited });
      } catch (e) {
        setFrameSize({ dimensions: e instanceof Error ? e.message : 'Layout is too large', videoFrameLimited: false });
      }
    };
    const observer = new ResizeObserver(update); observer.observe(node); update();
    return () => observer.disconnect();
  }, [post, settings, selection, excludedPhotos, videoMode, readyVideo, videoCheck, demo, browserSupportsVideo, visibleNotes]);
  function update<K extends keyof ExportSettings>(key: K, value: ExportSettings[K]) { setSettings(current => ({ ...current, [key]: value })); setNotice(''); }
  function updateContext(next: FramedPost) {
    setCenterPreview(false);
    setNotice('');
    const motion = firstMotion(next);
    if (selection && !getSelectedMedia(next, selection)) {
      setSelection(undefined);
      setMode('image');
      setError('');
    } else if (!selection && motion && !firstMotion(post)) {
      setSelection(motion);
      setMode('video');
    }
  }
  function changeDepth(depth: number) {
    updateContext(buildFrame(sourcePost, chain.parents, depth, quotes));
    setReplyDepth(depth);
    setReplyFailed(false);
  }
  async function changeQuote(root: Post, context: QuoteContext, delta: -1 | 1) {
    if (taskRef.current || loadingParent) return;
    const controller = new AbortController();
    taskRef.current = controller;
    setQuoteFailed('');
    if (delta > 0) setLoadingQuote(root.id);
    try {
      const next = delta < 0 ? { ...context, depth: context.depth - 1 }
        : await loadNextQuote(context, noteLookup?.statuses, controller.signal);
      if (controller.signal.aborted) return;
      const updated = new Map(quotes).set(root.id, next);
      updateContext(buildFrame(sourcePost, chain.parents, replyDepth, updated));
      setQuotes(updated);
    } catch {
      if (!controller.signal.aborted) setQuoteFailed(root.id);
    } finally {
      if (taskRef.current === controller) {
        taskRef.current = null;
        setLoadingQuote('');
      }
    }
  }
  function submitPost(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void load(url, 'manual');
  }
  async function save() {
    if (taskRef.current || !exportRef.current || loadingParent) return;
    if (videoMode && !readyVideo) { if (videoCheck === 'error' || videoCheck === 'canceled') setVideoAttempt(value => value + 1); return; }
    const controller = new AbortController(); taskRef.current = controller;
    setPhase('preparing'); setError(''); setNotice(''); setProgress(0);
    try {
      let blob: Blob;
      if (videoMode && readyVideo) {
        const frame = await captureFrame(exportRef.current, settings, { videoMode: true, videoSize: readyVideo.info });
        if (controller.signal.aborted) return;
        setPhase('exporting');
        blob = await exportVideo(readyVideo.blob, frame, { signal: controller.signal, onProgress: setProgress });
      } else {
        const frame = await captureFrame(exportRef.current, settings); blob = frame.blob;
      }
      if (controller.signal.aborted) return;
      downloadBlob(blob, `xframe-downloader-${post.author.handle}-${post.id}${selection ? `-${selection.mediaId}` : ''}.${videoMode ? 'mp4' : settings.format}`);
      setNotice(`${videoMode ? 'Your framed video' : 'Your image'} is ready. Download started.`);
    } catch (e) { if (!controller.signal.aborted) setError(e instanceof Error ? e.message : 'Export failed. Try a smaller layout or lower quality.'); }
    finally { if (taskRef.current === controller) { taskRef.current = null; setPhase('idle'); } }
  }
  function cancel() {
    if (!busy && videoCheck === 'loading') { videoTaskRef.current?.abort(); setVideoCheck('canceled'); }
    else taskRef.current?.abort();
    setNotice('Canceled. You can try again when you’re ready.');
  }
  const downloading = !busy && videoMode && videoCheck === 'loading';
  const retryVideo = videoMode && (videoCheck === 'error' || videoCheck === 'canceled');
  const downloadPercent = downloadProgress.total ? Math.min(100, Math.round(downloadProgress.loaded / downloadProgress.total * 100)) : undefined;
  const downloadLabel = downloadProgress.loaded ? `Loading video ${downloadPercent !== undefined ? `${downloadPercent}%` : `${(downloadProgress.loaded / 1024 / 1024).toFixed(1)} MiB`}` : 'Loading video…';
  return <div className="app-shell">
    <header className="site-header">
      <Brand/>
      <nav aria-label="Main navigation">
        <label className="site-theme-control">
          <ThemeIcon size={16} aria-hidden="true"/>
          <span className="sr-only">Site theme</span>
          <select aria-label="Site theme" value={siteTheme} onChange={event => setSiteTheme(event.target.value as SiteTheme)}>
            <option value="system">System</option>
            <option value="light">Light</option>
            <option value="dark">Dark</option>
            <option value="nell">Nell</option>
          </select>
        </label>
        <button className="nav-help" onClick={() => setHelp(value => !value)}><CircleHelp size={15}/>How it works</button>
        <a href="https://github.com/ichigoteguz/XFrame-Downloader" target="_blank" rel="noreferrer" aria-label="View on GitHub"><Github size={17}/><span>View on GitHub</span><ExternalLink size={12}/></a>
      </nav>
    </header>
    <main>
      <section className="intro">
        <div className="intro-content">
          <div className="eyebrow"><span/><span>{siteTheme === 'nell' ? 'Straight from the source.' : 'THE POST. THE CONTEXT. THE WHOLE PICTURE.'}</span></div>
          <h1>Keep the <span>whole post.</span></h1>
          <p className="intro-description">For that one friend who doesn't want to create a Twitter account, so sharing memes becomes more difficult than it has to be.</p>
          <div className="format-pills"><span><ImageIcon size={14}/>Images</span><i>+</i><span><Film size={14}/>Framed videos</span><span className="private-pill"><ShieldCheck size={13}/>Made in your browser</span></div>
        </div>
        <div className="intro-art" aria-hidden="true">
          {siteTheme === 'nell' ?
            <img src={`${import.meta.env.BASE_URL}art/nell-newsroom.webp`} alt="" width="1536" height="1024" fetchPriority="high"/> :
            <>
              <img className="hero-art-light" src={`${import.meta.env.BASE_URL}art/precision-studio.jpg`} alt="" width="1200" height="896" fetchPriority="high"/>
              <img className="hero-art-dark" src={`${import.meta.env.BASE_URL}art/night-signal.jpg`} alt="" width="1200" height="896" decoding="async"/>
            </>}
        </div>
        <form className="url-form" onSubmit={submitPost}>
          <Link2 size={19}/>
          <label className="sr-only" htmlFor="post-url">X or Twitter post URL</label>
          <input id="post-url" type="url" value={url} onChange={event => setUrl(event.target.value)}
            placeholder="Paste an X / Twitter post link…" required disabled={busy} autoComplete="off" spellCheck={false}/>
          <button type="submit" disabled={busy || !url.trim()}>
            {phase === 'loading' && <LoaderCircle size={17} className="spin"/>}
            <span>{phase === 'loading' ? 'Loading…' : 'Load post'}</span>
            {phase !== 'loading' && <ArrowRight size={17}/>}
          </button>
        </form>
        <FrameItSetup/>
        <div className="repost-status" aria-live="polite">
          {phase !== 'loading' && post.repostAttributionUnavailable && <div className="status-message warning">
            <CircleHelp size={17} aria-hidden="true"/><span>FxTwitter returned a different post ID and could not confirm repost attribution. You can still export the returned post.</span>
          </div>}
        </div>
        {help && <div className="help-panel"><button aria-label="Close help" onClick={() => setHelp(false)}><X size={17}/></button><b>One link. A little context. Ready to share.</b><p>Copy the link to a public X post, paste it above, and choose your look. Pick a single video to give it the full media area, then download an MP4 with the post around it. Photos and text-only posts download as images.</p><p>Replies include one earlier post by default. Use − and + above the preview to choose how far back to go. Choose Reply only to hide the earlier posts.</p><p>Quote context starts with one quote. Use + to follow the next quote or − to hide the deepest one. Toggle any photo to include or omit it without hiding its post. Choose a photo layout to crop, fit, preserve natural proportions in rows, or stack full-width images. One video can play in the MP4.</p><p>Posts load through FxTwitter. Your downloads are created on your device. Video export is designed for desktop Chrome and Edge and supports clips up to {VIDEO_DURATION_LIMIT}. Larger files take longer; keep this tab open until the download starts.</p></div>}
      </section>
      <div className="workspace-heading"><div><span className="tiny-dot"/>YOUR STUDIO</div><span>{demo ? 'A little preview of what’s possible' : `@${post.author.handle} · Post loaded`}</span></div>
      <section className="workspace" aria-label="Post customization studio">
        <aside className="settings-panel"><div className="settings-top"><h2>Make it yours</h2><button className="reset-button" title="Reset appearance" aria-label="Reset appearance" disabled={busy} onClick={() => { setSettings(DEFAULT_SETTINGS); setNotice('Appearance reset.'); }}><RotateCcw size={15}/></button></div>
          <div className="settings-section"><div className="control-label">EXPORT TYPE</div><Options label="Export type" value={mode} values={[{ value: 'image', label: 'Image', icon: <ImageIcon size={15}/> }, { value: 'video', label: 'Video', icon: <Film size={15}/> }]} onChange={value => { setMode(value); if (value === 'video' && !hasVideo) setSelection(firstMotion(post)); else if (value === 'image') setSelection(undefined); }} disabled={busy || !mediaList.some(item => item.media.type !== 'photo')}/>{videoMode && <p className="control-note">The video moves. The post stays.</p>}</div>
          <div className="settings-section"><div className="control-label">POST THEME</div><Options label="Post theme" value={settings.theme} values={[{ value: 'light', label: 'Light', icon: <Sun size={14}/> }, { value: 'dim', label: 'Dim', icon: <Moon size={14}/> }, { value: 'dark', label: 'Dark', icon: <span className="theme-dot"/> }]} onChange={value => update('theme', value)} disabled={busy}/></div>
          {!demo && (!communityNotes || communityNotes.notes.size > 0 || communityNotes.incomplete) && <div className="settings-section">
            {!!communityNotes?.notes.size && <label className="community-notes-option">
              <input type="checkbox" checked={includeNotes} disabled={busy} onChange={event => { setIncludeNotes(event.target.checked); setNotice(''); }}/>
              Include Community Notes
            </label>}
            <div role="status">
              {!communityNotes && <p className="control-note">Checking for Community Notes…</p>}
              {communityNotes?.incomplete && <p className="control-note">{communityNotes.notes.size ? 'Some Community Notes could not be checked.' : 'Could not check for Community Notes.'}</p>}
            </div>
          </div>}
          <div className="settings-section"><div className="control-label">BACKGROUND<span>{settings.background === 'none' ? 'None' : settings.background[0].toUpperCase() + settings.background.slice(1)}</span></div><div className="background-grid" role="group" aria-label="Background">{(Object.keys(BACKGROUNDS) as Background[]).map(background => <button key={background} aria-label={`Background ${background}`} title={background[0].toUpperCase() + background.slice(1)} aria-pressed={settings.background === background} disabled={busy} onClick={() => update('background', background)} className={`background-swatch ${background === 'none' ? 'no-background' : ''}${background === settings.background ? ' selected' : ''}`} style={{ background: BACKGROUNDS[background] }}>{background === 'none' ? <span/> : settings.background === background ? <Check size={14} strokeWidth={3}/> : null}</button>)}</div></div>
          <div className="settings-section padding-aspect"><div><div className="control-label">PADDING</div><Options label="Padding" value={settings.padding} values={[{ value: 's', label: 'S' }, { value: 'm', label: 'M' }, { value: 'l', label: 'L' }]} onChange={value => update('padding', value)} disabled={busy || settings.background === 'none'}/></div><div><div className="control-label">ASPECT RATIO</div><Options label="Aspect ratio" className="aspect-options" value={settings.aspect} values={[{ value: 'auto', label: 'Auto' }, { value: '1:1', label: '1:1' }, { value: '4:5', label: '4:5' }, { value: '16:9', label: '16:9' }, { value: '9:16', label: '9:16' }]} onChange={value => update('aspect', value)} disabled={busy || settings.background === 'none'}/></div>{settings.background === 'none' && <p className="control-note"><Crop size={12}/>Add a background to set padding and ratio.</p>}</div>
          <div className="settings-section output-settings">{videoMode ? <><div className="control-label">VIDEO QUALITY</div><Options label="Video quality" value={settings.videoQuality} values={[{ value: 720, label: '720p · Fast' }, { value: 1080, label: '1080p' }]} onChange={value => update('videoQuality', value)} disabled={busy}/><div className="output-caption"><span className="file-chip">MP4</span>Full video · Original audio</div><p className="control-note">Up to {VIDEO_DURATION_LIMIT} · {LIMITS.sourceBytes / 1024 / 1024} MiB input · {LIMITS.outputBytes / 1024 / 1024} MiB output. Start with 720p for longer videos.</p></> : <><div className="control-label">FORMAT</div><Options label="Image format" value={settings.format} values={[{ value: 'png', label: 'PNG' }, { value: 'jpg', label: 'JPG' }]} onChange={value => update('format', value)} disabled={busy}/><div className="control-label resolution-label">RESOLUTION</div><Options label="Image resolution" value={settings.scale} values={[{ value: 2, label: '2×' }, { value: 3, label: '3×' }, { value: 4, label: '4×' }]} onChange={value => update('scale', value)} disabled={busy}/></>}</div>
          <div className="local-note"><ShieldCheck size={17}/><div><b>Yours, from start to finish.</b><span>Files are made locally in your browser.</span></div></div>
        </aside>
        <div className="preview-panel"><div className="preview-toolbar"><div><span className="preview-dot"/>Live preview{demo && <span className="sample-label">SAMPLE POST</span>}</div><span className="preview-size"><Maximize size={13}/>{dimensions.length < 35 ? dimensions : 'Large layout'}</span></div>
          {(post.parentId || post.replyingTo) && <div className="reply-context">
            <span>Reply context</span>
            {post.parentId && <div className="reply-depth" role="group" aria-label="Earlier posts">
              <button aria-label="Show one fewer post" disabled={busy || replyDepth === 0} onClick={() => changeDepth(replyDepth - 1)}><Minus size={15}/></button>
              <output>{loadingParent ? 'Loading…' : replyDepth === 0 ? 'Reply only' : replyDepth === 1 ? '1 post back' : `${replyDepth} posts back`}</output>
              <button aria-label="Show one more post" disabled={busy || loadingParent || !oldest.parentId} onClick={() => changeDepth(replyDepth + 1)}><Plus size={15}/></button>
            </div>}
            <small role="status">{replyFailed ? 'Couldn’t load the earlier post. Press + to retry.' :
              !loadingParent && !oldest.parentId && (oldest.replyingTo ? 'Earlier post unavailable' : 'Start of thread')}</small>
          </div>}
          {quoteRoots.map(({ root, distance }) => {
            const context = quotes.get(root.id) ?? initialQuotes(root);
            const { depth } = context;
            const end = quoteEnd(context, noteLookup?.statuses);
            const label = distance === 0 ? 'Quote context' :
              `Quote context · @${root.author.handle} (${distance} ${distance === 1 ? 'post' : 'posts'} back)`;
            return <div key={root.id} className="reply-context">
              <span>{label}</span>
              <div className="reply-depth" role="group" aria-label={label}>
                <button aria-label="Show one fewer quote" disabled={busy || loadingParent || depth === 0} onClick={() => changeQuote(root, context, -1)}><Minus size={15}/></button>
                <output>{loadingQuote === root.id ? 'Loading…' : depth === 0 ? 'No quotes' : depth === 1 ? '1 quote' : `${depth} quotes`}</output>
                <button aria-label="Show one more quote" disabled={busy || loadingParent || !!end} onClick={() => changeQuote(root, context, 1)}><Plus size={15}/></button>
              </div>
              <small role="status">{quoteFailed === root.id ? 'Couldn’t load the quote. Press + to retry.' :
                end === 'complete' ? 'End of quotes' : end === 'unavailable' ? 'Next quote unavailable' : null}</small>
            </div>;
          })}
          {(mediaList.length > 1 || (photoList.length === 1 && includedCount === 0)) && <div className="media-selector" role="group" aria-label="Media selection">
            <span>Media</span>
            {photoList.length > 0 && <button aria-pressed={allPhotosIncluded} disabled={busy} onClick={toggleAllPhotos}>All photos</button>}
            {mediaList.map((item, i) => {
              const isPhoto = item.media.type === 'photo';
              const pressed = isPhoto ? !excludedPhotos.has(mediaKey(item.postId, item.media.id))
                : videoMode && selection?.mediaId === item.media.id && selection?.postId === item.postId;
              const label = `${isPhoto ? 'Photo' : 'Video'} ${i + 1}`;
              return <button key={mediaKey(item.postId, item.media.id)} disabled={busy} aria-label={label} title={label} aria-pressed={pressed} onClick={() => {
                if (isPhoto) togglePhoto(item.postId, item.media.id);
                else { setSelection({ postId: item.postId, mediaId: item.media.id }); setMode('video'); setNotice(''); }
              }}>{isPhoto ? <ImageIcon size={12}/> : <Film size={12}/>} {i + 1}</button>;
            })}
            <small className="media-count-label" aria-live="polite">{photoList.length > 0 && `${includedCount} of ${photoList.length} photos selected`}{photoList.length > 0 && mediaList.some(item => item.media.type !== 'photo') && ' · '}{mediaList.some(item => item.media.type !== 'photo') && 'One moving video at a time'}</small>
          </div>}
          {photoList.length > 1 && <div className="media-selector photo-layout-selector"><span>Photo layout</span>
            <Options label="Photo layout" value={settings.photoLayout} disabled={busy} values={[
              { value: 'crop', label: 'Crop grid' }, { value: 'fit', label: 'Fit grid' },
              { value: 'natural', label: 'Natural rows' }, { value: 'stack', label: 'Full width' },
            ]} onChange={value => update('photoLayout', value)}/>
            <small>{settings.photoLayout === 'crop' ? 'Compact, center-cropped tiles' : settings.photoLayout === 'fit' ? 'Whole photos in equal tiles' : settings.photoLayout === 'natural' ? 'Uncropped, proportional rows' : 'Each photo at its natural proportions'}</small>
          </div>}
          <Preview post={post} settings={settings} selection={selection} excludedPhotos={excludedPhotos} demo={demo} videoUrl={readyVideo?.url} centerOnLoad={centerPreview && !loadingParent} notes={visibleNotes}/>
          <div className="preview-bottom"><span><Check size={14}/>No watermark. Just the post.</span><span>{videoMode ? <><Clapperboard size={14}/>{videoFrameLimited ? 'Scaled to fit video export' : 'Framed video'}</> : <><ImageIcon size={14}/>High-resolution image</>}</span></div>
        </div>
      </section>
      <section className="download-bar" aria-label="Download export"><div className="export-summary"><span className="export-icon">{videoMode ? <Film size={20}/> : <ImageIcon size={20}/>}</span><div><b>{videoMode ? 'A video worth keeping in context.' : 'A post worth keeping.'}</b><span>{videoMode ? `MP4${videoFrameLimited ? '' : ` · ${settings.videoQuality}p media`} · Audio preserved` : `${settings.format.toUpperCase()} · ${settings.scale}× resolution`}{dimensions.length < 35 ? ` · ${dimensions}` : ''}</span></div></div><div className="download-actions">{(busy || downloading) && <button className="cancel-button" onClick={cancel}>Cancel</button>}<button className="download-button" onClick={save} disabled={busy || loadingParent || (videoMode && !readyVideo && !retryVideo)}>{busy || (videoMode && videoCheck === 'loading') ? <LoaderCircle className="spin" size={18}/> : <ArrowDownToLine size={18}/>}<span>{phase === 'loading' ? 'Loading post…' : loadingParent || loadingQuote ? 'Loading context…' : phase === 'preparing' ? 'Preparing…' : phase === 'exporting' ? `Exporting ${Math.round(progress * 100)}%` : videoMode && videoCheck === 'loading' ? downloadLabel : retryVideo ? 'Retry video' : `Download ${videoMode ? 'video' : 'image'}`}</span>{!busy && <span className="download-extension">{videoMode ? '.mp4' : `.${settings.format}`}</span>}</button></div>{downloading && downloadPercent !== undefined && <div className="export-progress" role="progressbar" aria-label="Video download progress" aria-valuenow={downloadPercent} aria-valuemin={0} aria-valuemax={100}><span style={{ width: `${downloadPercent}%` }}/></div>}{phase === 'exporting' && <div className="export-progress" role="progressbar" aria-label="Video export progress" aria-valuenow={Math.round(progress * 100)} aria-valuemin={0} aria-valuemax={100}><span style={{ width: `${progress * 100}%` }}/></div>}</section>
      <div className="status-area" aria-live="polite">{error && <div className="status-message error" role="alert"><CircleHelp size={17}/><span>{error}</span><button onClick={() => setError('')} aria-label="Dismiss error"><X size={15}/></button></div>}{notice && <div className="status-message success"><Check size={17}/>{notice}</div>}{!error && !notice && demo && videoMode && <p>Paste a post link to export its video. You can try an image download with this sample.</p>}{!error && !notice && !demo && videoMode && !browserSupportsVideo && <p>Video export needs desktop Chrome or Edge with H.264 support. Image export is still available.</p>}{!error && dimensions.length >= 35 && <p className="dimension-warning">{dimensions}</p>}</div>
      <div className="features-row"><div><span className="feature-number">01</span><b>Paste a post</b><span>Bring the link. We’ll bring the context.</span></div><div><span className="feature-number">02</span><b>Find your frame</b><span>Your theme, your background, your style.</span></div><div><span className="feature-number">03</span><b>Keep it moving</b><span>Download an image or a framed video.</span></div></div>
    </main><footer className="site-footer"><div className="footer-brand"><BrandMark/>XFrame Downloader<span>Keep the whole post.</span></div><span className="footer-credit">Developed with OpenAI Codex</span><a href="https://docs.fxembed.com/api/introduction/" target="_blank" rel="noreferrer">Post data by FxTwitter<ArrowRight size={12}/></a></footer>
    <p className="dedication">For Marcy, with love</p>
    <div className="export-offscreen" inert aria-hidden="true"><PostFrameView ref={exportRef} post={post} settings={settings} selection={selection} excludedPhotos={excludedPhotos} blankVideo={videoMode} notes={visibleNotes}/></div>
  </div>;
}
