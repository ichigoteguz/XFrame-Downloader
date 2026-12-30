export type Theme = 'light' | 'dim' | 'dark';
export type Background = 'none' | 'white' | 'gray' | 'black' | 'blue' | 'sunset' | 'ocean' | 'grape' | 'mint' | 'peach' | 'night';
export interface TextFacet { start: number; end: number; type: 'link' | 'mention' | 'hashtag' | 'bold' | 'italic'; text?: string; url?: string }
export interface CommunityNote {
  text: string;
  links: { start: number; end: number; url: string }[];
}
export interface CommunityNotesLookup {
  notes: ReadonlyMap<string, CommunityNote>;
  incomplete: boolean;
}
export interface MediaFormat { url: string; bitrate?: number; width?: number; height?: number; type?: string; codec?: string }
export interface PostMedia { id: string; type: 'photo' | 'video' | 'gif'; url: string; thumbnail: string; width: number; height: number; duration?: number; formats: MediaFormat[] }
interface Repost { id: string; url: string; user: { id: string; name: string; handle: string } }
export interface Post { id: string; url: string; author: { name: string; handle: string; avatar: string; verified: boolean }; text: string; facets: TextFacet[]; requestedTranslationLanguage?: string; translation?: { text: string; language?: string; sourceLanguage?: string }; createdAt: string; media: PostMedia[]; quote?: Post; quoteUnavailable?: boolean; replyingTo?: string; parentId?: string; poll?: { options: { label: string; votes: number }[]; totalVotes: number; endsAt?: string }; repost?: Repost; repostAttributionUnavailable?: boolean; communityNote?: CommunityNote }
export interface FramedPost extends Post { parents?: Post[] }
export type PhotoLayout = 'crop' | 'fit' | 'natural' | 'stack';
export interface ExportSettings { photoLayout: PhotoLayout; theme: Theme; background: Background; padding: 's' | 'm' | 'l'; aspect: 'auto' | '1:1' | '4:5' | '16:9' | '9:16'; format: 'png' | 'jpg'; scale: 2 | 3 | 4; videoQuality: 720 | 1080 }
export const DEFAULT_SETTINGS: ExportSettings = { photoLayout: 'crop', theme: 'dark', background: 'none', padding: 'm', aspect: 'auto', format: 'png', scale: 2, videoQuality: 720 };
export interface MediaSelection { postId: string; mediaId: string }
export interface Aperture { x: number; y: number; width: number; height: number; radius: number }
export interface FrameSnapshot { blob: Blob; width: number; height: number; aperture?: Aperture }
export const LIMITS = {
  videoSeconds: 600, sourceBytes: 256 * 1024 * 1024, outputBytes: 512 * 1024 * 1024,
  videoPixels: 4096 * 2160, videoSide: 4096,
  // A single 80 MP RGBA canvas uses about 305 MiB before encoding.
  imagePixels: 80_000_000, imageSide: 16_384,
};
