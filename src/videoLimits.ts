import { LIMITS, type FrameSnapshot } from './types';

export const VIDEO_DURATION_LIMIT = `${LIMITS.videoSeconds / 60} minutes`;

export function assertFrame(frame: FrameSnapshot): asserts frame is FrameSnapshot & { aperture: NonNullable<FrameSnapshot['aperture']> } {
  const { width, height, aperture } = frame;
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 2 || height < 2 || width % 2 || height % 2) throw new Error('Video export needs positive, even pixel dimensions.');
  if (width > LIMITS.videoSide || height > LIMITS.videoSide || width * height > LIMITS.videoPixels) throw new Error('This framed video is too large for browser export. Choose 720p or a smaller background.');
  if (!aperture || !Object.values(aperture).every(Number.isFinite) || aperture.width <= 0 || aperture.height <= 0 || aperture.radius < 0 || aperture.x < 0 || aperture.y < 0 || aperture.x + aperture.width > width + 1 || aperture.y + aperture.height > height + 1) throw new Error('The selected video area could not be measured. Try the export again.');
}

export function assertSourceSize(size: number): void {
  if (!Number.isFinite(size) || size <= 0) throw new Error('The video file is empty. Try loading the post again.');
  if (size > LIMITS.sourceBytes) throw new Error(`This video exceeds the ${LIMITS.sourceBytes / 1024 / 1024} MiB input limit. Choose 720p or another attachment.`);
}

export function assertOutputSize(size: number): void {
  if (!Number.isFinite(size) || size <= 0) throw new Error('The encoder produced an empty file. Please try again.');
  if (size > LIMITS.outputBytes) throw new Error(`This framed video exceeds the ${LIMITS.outputBytes / 1024 / 1024} MiB output limit. Choose 720p or a smaller background.`);
}

export function assertVideoDuration(duration: number): void {
  if (!Number.isFinite(duration) || duration <= 0) throw new Error('The video duration could not be read.');
  // Container timescales can round a final sample slightly past the nominal ending.
  if (duration > LIMITS.videoSeconds + 0.1) throw new Error(`Video export supports clips up to ${VIDEO_DURATION_LIMIT}. Choose another attachment or export a still image.`);
}
