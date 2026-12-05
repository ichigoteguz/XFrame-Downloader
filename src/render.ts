import { toCanvas } from 'html-to-image';
import { LIMITS } from './types';
import type { Aperture, ExportSettings, FrameSnapshot } from './types';

export interface CaptureOptions { videoSize?: { width: number; height: number }; videoMode?: boolean }
export function getFrameDimensions(element: HTMLElement, settings: ExportSettings, options: CaptureOptions = {}) {
  const logicalWidth = element.offsetWidth;
  const logicalHeight = element.offsetHeight;
  if (!logicalWidth || !logicalHeight) throw new Error('The post preview is not ready yet.');
  const apertureNode = element.querySelector<HTMLElement>('[data-video-aperture="true"]');
  let ratio: number = settings.scale;
  if (options.videoMode) {
    if (!apertureNode || !options.videoSize) throw new Error('Select a video before exporting an MP4.');
    const long = settings.videoQuality * 16 / 9;
    const sourceScale = Math.min(1, long / Math.max(options.videoSize.width, options.videoSize.height), settings.videoQuality / Math.min(options.videoSize.width, options.videoSize.height));
    ratio = (options.videoSize.width * sourceScale) / apertureNode.offsetWidth;
  }
  const even = (n: number) => Math.max(2, Math.ceil(n / 2) * 2);
  let width = options.videoMode ? even(logicalWidth * ratio) : Math.ceil(logicalWidth * ratio);
  let height = options.videoMode ? even(logicalHeight * ratio) : Math.ceil(logicalHeight * ratio);
  let limited = false;
  if (options.videoMode) {
    const fit = Math.min(LIMITS.videoSide / width, LIMITS.videoSide / height, Math.sqrt(LIMITS.videoPixels / (width * height)));
    if (fit < 1) {
      // Round down to even dimensions so the encoded frame stays inside both limits.
      width = Math.max(2, Math.floor(width * fit / 2) * 2);
      height = Math.max(2, Math.floor(height * fit / 2) * 2);
      ratio = Math.min(width / logicalWidth, height / logicalHeight);
      limited = true;
    }
  } else if (width > LIMITS.imageSide || height > LIMITS.imageSide || width * height > LIMITS.imagePixels) {
    throw new Error(`This layout would be ${width.toLocaleString()} × ${height.toLocaleString()} px, above the image export limit. Choose a lower resolution, less padding, or Auto aspect ratio.`);
  }
  let aperture: Aperture | undefined;
  if (apertureNode) {
    const frameRect = element.getBoundingClientRect();
    const slotRect = apertureNode.getBoundingClientRect();
    aperture = { x: (slotRect.x - frameRect.x) * ratio, y: (slotRect.y - frameRect.y) * ratio, width: slotRect.width * ratio, height: slotRect.height * ratio, radius: parseFloat(getComputedStyle(apertureNode).borderTopLeftRadius) * ratio };
  }
  return { width, height, ratio, aperture, limited };
}
export async function captureFrame(element: HTMLElement, settings: ExportSettings, options: CaptureOptions = {}): Promise<FrameSnapshot> {
  await document.fonts.ready;
  await Promise.all([...element.querySelectorAll('img')].map(img => img.decode().catch(() => { throw new Error('A post image could not be loaded. Load the post again and retry.'); })));
  const { width, height, ratio, aperture } = getFrameDimensions(element, settings, options);
  const sizeError = () => new Error(`The browser could not render this ${width.toLocaleString()} × ${height.toLocaleString()} px frame. Try a lower ${options.videoMode ? 'quality' : 'resolution'} or a smaller layout.`);
  const captured = await toCanvas(element, { pixelRatio: ratio, width: element.offsetWidth, height: element.offsetHeight, skipAutoScale: true, cacheBust: false, filter: node => !(node instanceof HTMLElement && (node.classList.contains('media-play') || node.classList.contains('media-duration'))) }).catch(() => { throw sizeError(); });
  const canvas = options.videoMode ? document.createElement('canvas') : captured;
  try {
    // Leave the image at its exact selected scale. Only the video canvas needs even padding.
    if (options.videoMode) { canvas.width = width; canvas.height = height; }
    if (options.videoMode || settings.format === 'jpg') {
      const ctx = canvas.getContext('2d');
      if (!ctx) throw sizeError();
      ctx.globalCompositeOperation = 'destination-over';
      if (options.videoMode) ctx.drawImage(captured, 0, 0);
      ctx.fillStyle = settings.theme === 'light' ? '#ffffff' : settings.theme === 'dim' ? '#15202b' : '#0b0d0f';
      ctx.fillRect(0, 0, width, height);
    }
    if (options.videoMode) { captured.width = 0; captured.height = 0; }
    const type = options.videoMode || settings.format === 'png' ? 'image/png' : 'image/jpeg';
    const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(result => result ? resolve(result) : reject(sizeError()), type, 0.95));
    if (blob.type !== type) throw new Error(`This browser does not support ${settings.format.toUpperCase()} image export.`);
    return { blob, width, height, aperture };
  } finally {
    if (captured !== canvas && captured.width) { captured.width = 0; captured.height = 0; }
    canvas.width = 0; canvas.height = 0;
  }
}
