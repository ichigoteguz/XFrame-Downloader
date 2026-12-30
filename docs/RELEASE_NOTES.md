# v1.4.0 — Photo galleries, deeper quotes and Nell’s Newsroom

Published December 30, 2026.

- **Photo selection:** numbered photos are independent toggles. Include any combination or clear and restore all visible photos, without removing their original posts or attribution. One selected video still plays in a framed MP4.
- **Photo layouts:** Crop grid preserves the compact mosaic; Fit grid shows whole photos inside fixed tiles; Natural rows preserves aspect ratios in side-by-side rows; Full width stacks uncropped photos. The layout preference is remembered, and each newly loaded post starts with its photos included.
- **Quote context:** expand or collapse nested quotes separately for each post in the reply chain. Media stays attached to its original author, and deeper quotes retain readable widths.
- **Translations:** a two-letter language suffix such as `/en` now carries through nested quotes and reply context, including when expanding or restoring a quote.
- **Nell’s Newsroom:** a new optional dark site theme adds a reporter-inspired design without changing the generated post artwork or export preferences.

All 154 tests, TypeScript, and the production build passed. The live [eight-photo example](https://x.com/hey_sucheol/status/2138102782305726606) was verified with independent toggles, all four layout presets, and an uncropped two-photo 1,200 × 1,262 PNG download. See [verification](https://github.com/ichigoteguz/XFrame-Downloader/blob/v1.4.0/docs/VERIFICATION.md) for details.

[Open XFrame Downloader](https://ichigoteguz.github.io/XFrame-Downloader/).

Developed with OpenAI Codex.

---

# v1.3.0 — Reply context and Community Notes

Published December 13, 2026.

- Replies now show the post they answer, including its images. Use **−** and **+** above the preview to choose how many earlier posts to include. Choose **Reply only** to show just the linked reply.
- The preview and downloaded frame show the conversation oldest first. If an earlier post is unavailable, you can still export the posts already shown.
- Select **Include Community Notes** to show available notes alongside the posts they describe, including earlier posts and quotes.

All 133 tests, TypeScript, and the production build passed. Browser checks covered a direct reply, a three-post conversation, reply-only mode, and PNG exports.

[Open XFrame Downloader](https://ichigoteguz.github.io/XFrame-Downloader/).

Developed with OpenAI Codex.

---

# v1.2.1 — Larger image and video exports

Published December 5, 2026.

- Export framed MP4s up to 8,847,360 pixels per frame, with up to 4,096 pixels per side. Larger layouts scale proportionally to fit, and the preview shows the resulting export dimensions.
- Export PNG and JPG images up to 80 million pixels, with up to 16,384 pixels per side. Image export uses one canvas to reduce peak memory while preserving the selected scale.
- The reported translated repost now exports at 1,302 × 3,106 with 1080p media. The wide layout also exported as a 3,964 × 2,230 MP4 and as 11,324 × 6,368 PNG and JPG images. [Post used for verification](https://x.com/nayibbukele/status/2129078761974862119/en).

All 115 tests, TypeScript, and the production build passed.

[Open XFrame Downloader](https://ichigoteguz.github.io/XFrame-Downloader/).

Developed with OpenAI Codex.

---

# v1.2.0 — Repost attribution and Frame It

Published December 5, 2026.

- Paste a public repost URL to show the reposter’s name and icon above the original author in the preview and in PNG, JPEG, and framed MP4 exports. Quoted posts and their media stay with the original post.
- Use the Frame It bookmarklet from an individual X or Twitter post to open XFrame Downloader, load the post automatically, and center the preview.
- If FxTwitter returns the original post without usable repost metadata, the app shows a warning and keeps export available. To preserve attribution, use the URL containing the repost’s own status ID.

All 110 tests, TypeScript, and the production build passed. Browser checks covered the live Bukele repost and the original link, all three post themes, a 9:16 background layout, and PNG and framed MP4 exports. [Repost used for verification](https://x.com/nayibbukele/status/2129078761974862119).

[Open XFrame Downloader](https://ichigoteguz.github.io/XFrame-Downloader/).

Developed with OpenAI Codex.

---

# v1.1.2 — Translated post links

Published November 22, 2026.

- Accept X and Twitter post links with a two-letter translation suffix, such as `/en`.
- Show the translated text first in previews and exports, label the source language when available, and place the original text below. If no translation is available, show the original post.

All 88 tests, TypeScript, and the production build passed. The [reported post](https://x.com/kenzoma1995/status/2124310644971208818/en) loaded in the browser with the English translation above the original Chinese text.

[Open XFrame Downloader](https://ichigoteguz.github.io/XFrame-Downloader/).

Developed with OpenAI Codex.

---

# v1.1.1 — Post text rendering fix

Published November 21, 2026.

- Fixed ampersands appearing as `&amp;` in post previews and exports. The app decodes X's text escapes while preserving link and formatting positions.

All 86 tests, TypeScript, and the production build passed. The [reported post](https://x.com/YaseenK7212/status/2124099643797836028) rendered with the correct ampersand in the shared post card.

[Open XFrame Downloader](https://ichigoteguz.github.io/XFrame-Downloader/).

Developed with OpenAI Codex.

---

# v1.1.0 — Ten-minute videos

Published November 20, 2026.

- Extend video exports to ten minutes, with 256 MiB input and 512 MiB output limits.
- Assemble regular fast-start MP4 output from bounded chunks while retaining original compatible AAC audio.
- Show source-download progress and allow cancellation and retry before export.
- Add a configurable long-video acceptance test with active export cancellation, retry, audio packet comparison, and first/middle/final playback checks.

Start with 720p for longer videos and keep the tab open until the download starts. Desktop Chrome and Edge with H.264/WebCodecs support remain the video target; maximum sizes and device compatibility still apply.

Verification: all 83 tests, TypeScript, and the production build passed. A full ten-minute H.264/AAC test exported successfully at 1440 × 1746, preserved all 28,125 AAC packet payloads, and passed beginning/middle/ending frame checks, cancellation, and retry. See [verification](VERIFICATION.md) for details and [the roadmap](LONGER_VIDEOS.md) for the next step toward practical disk-space limits.

[Open XFrame Downloader](https://ichigoteguz.github.io/XFrame-Downloader/).

Developed with OpenAI Codex.

---

# v1.0.1 — Emoji export fix

Published November 20, 2026.

- Fixed “URI malformed” when downloading posts containing emoji, including post `2123796985161322997`. Text ranges now preserve complete Unicode characters, and links and formatting after emoji map to the correct text.
- Updated the GitHub repository links and GitHub Pages asset path for the rename to `XFrame-Downloader`.
- Includes the distinct Precision Studio light theme and Night Signal dark theme introduced since v1.0.0.

Verification: all 69 tests, TypeScript, and the production build passed. The reported post successfully exported as a 720p framed MP4 in the in-app browser against the fixed local app.

[Open XFrame Downloader](https://ichigoteguz.github.io/XFrame-Downloader/).

Developed with OpenAI Codex.

---

# v1.0.0 — XFrame Downloader

First stable release, published November 10, 2026.

## What's included

- XFrame Downloader branding with the approved framed-X and gold download-arrow SVG logo, light/dark marks, and favicon.
- Logo-inspired ink, teal, and gold interface.
- System, Light, and Dark site themes with saved preferences and live system-theme updates, independent of exported post styling.
- Public X/Twitter posts exported as PNG/JPG images or framed MP4 video with audio.
- Quoted posts, attachment selection, post themes, backgrounds, padding, aspect ratios, and resolution controls.
- Rebranded download filenames and automatic migration of existing export preferences.
- Page dedication retained; README dedication removed.

Developed utilizing Codex.

## Verification

64 tests pass; TypeScript and the production build pass. GitHub Actions validated and deployed the rebrand. Live checks confirmed both site themes and logo assets; desktop/mobile interface checks, saved theme preference after reload, and a sample PNG export passed. Earlier release validation covered desktop Edge MP4 exports, audio preservation, cancellation, and two-minute synthetic video export (see [verification notes](VERIFICATION.md)).

## Supported scope and limits

Video export targets desktop Chromium with H.264 WebCodecs support. Desktop Edge video export was directly verified; mobile video export is not guaranteed. Video input is limited to two minutes and 100 MiB. Only public posts are supported; retrieval depends on FxTwitter and X CDN availability. Full threads, batch export, trimming, WebM, and GIF output remain outside this release.

[Open XFrame Downloader](https://ichigoteguz.github.io/PostFrame/). The existing repository and Pages path remain PostFrame so existing links continue to work.
