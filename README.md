# XFrame Downloader

**Stable release: [v1.3.0](https://github.com/ichigoteguz/XFrame-Downloader/releases/tag/v1.3.0).**

Keep the whole post. Export public X/Twitter posts as images, or download a video playing inside its original post frame.

For that one friend who doesn't want to create a Twitter account, so sharing memes becomes more difficult than it has to be.

Developed with OpenAI Codex.

[Open XFrame Downloader](https://ichigoteguz.github.io/XFrame-Downloader/)

XFrame Downloader is a static, browser-based app designed for GitHub Pages. Post data comes from [FxEmbed's public FxTwitter API](https://docs.fxembed.com/api/introduction/); media comes from X's media CDN. Files are composed on your device. There are no XFrame Downloader accounts, backend, public download gallery, or stored post history. Loading a post necessarily sends its ID to FxTwitter and retrieves its assets from X.

The repository and GitHub Pages path are now `XFrame-Downloader`, matching the product name.

## Features

- Text, photos, quoted posts, and framed MP4 video up to 10 minutes with audio.
- Request translations by appending a two-letter language suffix to a post URL (such as `/en` or `/es`); translations appear above original text.
- Replies include the post they answer by default. Use **Reply context** above the live preview to choose how far back to go.
- Use **Quote context** to include as many levels of a quote chain as you want, or hide all quotes.
- Select **Include Community Notes** to show available notes on the posts they describe, including earlier posts and quotes.
- Public repost-specific URLs add a “reposted” attribution above the original author in previews and exports.
- Toggle individual numbered photos on or off, or use **All photos** to include or exclude them together. Post attribution, text, and context stay intact. Choose one video to play in the MP4; selected photos and still previews of other videos remain visible.
- **Photo layout** offers Crop grid (the original compact tiles), Fit grid (uncropped with possible blank margins), Natural rows (uncropped side-by-side photos with proportional widths), and Full width (uncropped vertical stack). Browse the live preview before downloading; the layout applies to visible galleries across the thread. Your layout choice is remembered, while photo selections reset for a new post.
- Choose System, Light (Precision Studio), Dark (Night Signal), or **Nell** (The Newsroom) under **Site theme**. Nell adds a darkroom illustration on desktop and a compact portrait on phones. The browser remembers your choice on this device. Site themes never appear in downloads.
- Light, Dim, and Dark cards; solid and gradient backgrounds; padding and aspect-ratio controls.
- PNG and JPG images at 2×, 3×, or 4×; 720p Fast and 1080p video presets.
- Live preview, exact output dimensions, download/export progress, cancellation, and source-download retry.
- Animated GIF attachments supplied as MP4 use the video export path.

Video preset names describe the moving media inside the card. The complete MP4 includes the surrounding text and frame, so its dimensions can be larger. Video is never cropped or enlarged beyond its source resolution. PNG can preserve transparency; JPEG and MP4 are opaque.

## Translated posts

To request an English translation, paste `https://x.com/example/status/123/en` into XFrame. For Spanish, use `/es`. Place the suffix after the post ID and before any `?` query parameters, or remove those parameters. The selected language carries through quote and reply expansion. When FxTwitter supplies a translation, the preview and export show it above the original text; when it does not, the original remains visible.

## Reply context

Load a reply and use **+** to include one more earlier post or **−** to remove the oldest one. At **Reply only**, the frame shows just the linked reply and its “Replying to” label. Each new reply starts one post back. The preview and download show the same posts, oldest first.

XFrame follows the direct reply chain through FxTwitter. It stops at the start of the conversation and skips other branches. If an earlier post is unavailable, you can still export the posts already shown. For very tall images, try fewer posts or a lower resolution.

## Quote context

Each post starts with its first quote visible. Press **+** above the preview to follow the next quote or **−** to remove the deepest one. **No quotes** hides the whole chain. If several posts in a reply thread have quotes, each has its own control. XFrame stops at the last available quote and keeps the posts already shown if a lookup fails.

When expanding a quote reveals the first video, XFrame selects it automatically unless you already picked an attachment. Choose **Image** to keep a still preview instead. The preview and download use the same quote depth. For very tall frames, try fewer quotes or a lower image resolution.

## Frame It bookmark

Select **Add Frame It** below the post URL field and drag **Frame It** to your bookmarks bar. You can also copy the bookmark URL and paste it into a new bookmark’s URL field. Open an individual X or Twitter post, then click the saved bookmark. XFrame Downloader opens in the same tab, loads the post, and scrolls to center the live preview.

## Run locally

Use Node.js 24 and pnpm 11.25.0:

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Open the printed URL ending in `/XFrame-Downloader/`. For a production build:

```sh
pnpm test
pnpm build
pnpm preview
```

## Compatibility and limits

Desktop Chromium browsers with WebCodecs H.264 support are the video target. Codec availability depends on the device and browser; image exports remain available when video encoding is unsupported. Phone video export is not a launch guarantee.

Framed video exports support up to 10 minutes, 256 MiB input, 512 MiB output, 30 fps, 8,847,360 pixels per frame, and 4,096 pixels per side. Larger video layouts scale down as a whole, and the preview shows the export dimensions. PNG and JPG exports support up to 80 million pixels and 16,384 pixels per side at the selected scale. Large exports depend on the browser's canvas, encoder, and available memory. Start with 720p for longer videos and keep the tab open until the download starts.

Encoded output is assembled from bounded chunks with support for normal MP4 metadata rewrites, avoiding one growing JavaScript buffer. The complete input and output still use browser-managed Blob storage, so these limits do not guarantee a particular amount of RAM or support for every device. Input download progress, cancellation, and retry are available. [The longer-video roadmap](docs/LONGER_VIDEOS.md) describes the next step toward practical limits based on disk space.

Only public posts are supported. Deleted, protected, restricted, external-player, and live-broadcast content may be unavailable. FxTwitter is an unofficial external dependency and can change or become unavailable. No X credentials are requested. Exporting all branches of a conversation, batch exports, trimming, WebM, and GIF output are outside this version.

Paste the URL containing the repost’s own status ID to preserve attribution. X may replace that URL with the original post’s link after opening it. The original link, including one copied after that redirect, opens the post without attribution. If FxTwitter resolves the requested ID to another post but omits usable repost metadata, XFrame Downloader shows a warning and lets you export the returned post.

## Deployment

The public repository deploys to GitHub Pages through GitHub Actions. The workflow tests and builds pushes and pull requests, then deploys successful pushes to `main` (or manual workflow runs). Pull requests do not deploy. Its deploy job runs only for a public repository. `vite.config.ts` uses `/XFrame-Downloader/`; change `base` if the repository path changes. No runtime API tokens or build secrets are required. Worker and app assets are bundled and served from the same site.

The repository is public and the app is hosted on GitHub Pages. The actual workflow is in `.github/workflows/pages.yml`, with a reference copy under `docs/`.

## Architecture

The provider adapter normalizes FxTwitter v2 into application-owned types. React/CSS owns the shared post layout. `html-to-image` rasterizes the frame once; a dedicated Mediabunny/WebCodecs worker draws decoded video samples into the measured rounded media rectangle and creates H.264 MP4 while preserving compatible AAC audio. A seekable chunked output target preserves regular fast-start MP4 and enforces the output limit before retaining each chunk. Cancellation terminates the export worker. Preferences are stored locally; source media and exports use temporary browser-managed Blob storage.

## Development acceptance test

Run the dev server and open `/XFrame-Downloader/?benchmark`. The development-only harness offers three-second, two-minute, and configurable tests up to ten minutes. It generates a synthetic H.264/AAC source, captures a dark frame plus quote, cancels an active export, retries, verifies duration/audio/dimensions, and extracts first/middle/final playback frames. Local artifacts are saved under ignored `.qa/` by a dev-server-only endpoint; output above 128 MiB is verified in the browser without copying the full MP4 to that endpoint. The harness and artifact endpoint are absent from the production app.

See [verification notes](docs/VERIFICATION.md) for measured results and remaining limitations. Dependency licenses and source links are listed in [third-party notices](THIRD_PARTY_NOTICES.md).
