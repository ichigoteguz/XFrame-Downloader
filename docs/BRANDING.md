# XFrame Downloader

The approved identity combines frame corners, a geometric X, and a gold download arrow. The production marks are SVGs, recreated from the approved concept for sharp rendering at header and favicon sizes.

- `public/logo-mark.svg`: teal frame and ink X for light surfaces.
- `public/logo-mark-dark.svg`: reversed ivory frame and X for dark surfaces.
- `public/favicon.svg`: reversed mark on an ink tile.
- `src/Brand.tsx`: shared mark and typeset wordmark.

The user selected two complementary art directions from the [Reality Fabricator samples](visual-exploration/2026-11-11/README.md): **Precision Studio (A)** for Light and **Night Signal (B)** for Dark. They share the product identity and controls, with different compositions, artwork, surfaces, and accents.

Light uses ink `#122C36`, teal `#087F80`, gold `#E6AE45`, and ivory `#F7F8F5`. It has an open editorial header, a dimensional frame sculpture, an integrated rounded studio, and gold download actions. Dark uses near-black navy `#0B111B`, slate `#172331`, icy cyan `#63E6E2`, and amber `#F4B95B`. It has a cinematic glass-frame header, technical framing, separate matte studio panels, and cyan download actions. Interface colors are semantic CSS variables in `src/styles.css`; structural rules give the themes distinct treatments.

Dedicated text-free artwork was generated through the user's Reality Fabricator API using `replicate:google/nano-banana-2.1` at the base tier. `public/art/precision-studio.jpg` and `public/art/night-signal.jpg` are production assets, not crops of the concept screenshots. Prompts and asset provenance are retained with the exploration documents; the two artwork jobs charged 6,720 tokens in total. Small interface text, logos, and controls remain HTML/CSS/SVG. No source code, credentials, or unrelated private material was sent to the generation service.

## Nell · The Newsroom

Choose **Nell** for a third art direction. The estate photojournalist checks a print in her notebook beside a brass bellows camera. A serif headline, a mounted photograph and fine brass rules distinguish the newsroom. The controls keep their familiar labels and sans serif type.

The palette pairs aubergine `#251C2A` with cream `#F3E8DD` and muted text `#CBBAC8`. Rose plum actions use `#DDA5C9` with dark labels `#1A131D`. Brass `#DDB06C` highlights keyboard focus and editorial details. The rules in `src/nell.css` apply only when the site theme is `nell`.

The [illustration](../public/art/nell-newsroom.webp) uses the approved Nell character sheet as its reference. The [art record](visual-exploration/2026-12-18/nell.json) includes the generation prompt. Only the finished WebP ships with the site. Selecting Nell loads that file. At 560 CSS pixels and below, a close crop keeps Nell beside the headline and leaves the full width for the URL field and Load post.

## Site and export preferences

The header's Site theme selector offers System, Light, Dark and Nell. System follows the operating system between Light and Dark, including changes while the app is open. An explicit choice persists on this device when storage is available. The site theme is independent of the exported post theme, background, and media. Existing export preferences migrate from the previous brand's storage key.

All themes use the original SVG logo family. Site artwork and decorative framing stay outside the captured post component. The page retains its dedication and the credit “Developed with OpenAI Codex”.

As of November 20, 2026, the repository and deployment path are `XFrame-Downloader`. Product names, document title, user-facing errors, download filenames, and license introductions use XFrame Downloader. Historical verification notes retain the names and paths used when those checks ran.
