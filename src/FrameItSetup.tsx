import { useState } from 'react';
import { frameItBookmarklet } from './frameIt';

export function FrameItSetup() {
  const [open, setOpen] = useState(false);
  const [copyStatus, setCopyStatus] = useState<'idle' | 'copied' | 'manual'>('idle');
  const bookmarklet = frameItBookmarklet(new URL(import.meta.env.BASE_URL, window.location.origin));

  async function copyBookmarklet() {
    try {
      await navigator.clipboard.writeText(bookmarklet);
      setCopyStatus('copied');
    } catch {
      setCopyStatus('manual');
    }
  }

  return <div className="url-hint">
    <span>Public posts only. No sign-in. No watermark.</span>
    <button type="button" className="bookmarklet-toggle" aria-expanded={open} aria-controls="frame-it-setup" onClick={() => setOpen(value => !value)}>Add Frame It</button>
    <div id="frame-it-setup" className="bookmarklet-setup" hidden={!open}>
      <p>Drag <b>Frame It</b> to your bookmarks bar, or copy it into a new bookmark’s URL field.</p>
      <div className="bookmarklet-actions">
        {/* Set the saved bookmark URL on the element because React sanitizes javascript: href props. */}
        <a className="bookmarklet-link" draggable ref={element => { element?.setAttribute('href', bookmarklet); }} onClick={event => event.preventDefault()}>Frame It</a>
        <button type="button" onClick={copyBookmarklet}>Copy bookmark URL</button>
      </div>
      <p>On an individual X or Twitter post, click your saved bookmark to load the post in XFrame Downloader.</p>
      <div role="status">
        {copyStatus === 'copied' && <p>Bookmark URL copied.</p>}
        {copyStatus === 'manual' && <p>Copy the URL below and paste it into your bookmark.</p>}
      </div>
      {copyStatus === 'manual' && <input aria-label="Frame It bookmark URL" readOnly value={bookmarklet} onFocus={event => event.currentTarget.select()}/>}
    </div>
  </div>;
}
