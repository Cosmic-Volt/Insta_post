# Store submission kit – Better Instagram Website 0.8.0

Everything to paste into the Firefox Add-ons (AMO) and Microsoft Edge Add-ons forms.

## Files

| What | File | Used by |
|---|---|---|
| Firefox package | `dist/instaposter-firefox-0.8.0.zip` | AMO |
| Edge package (also works for Chrome) | `dist/instaposter-edge-0.8.0.zip` | Edge Partner Center |
| Store logo 300×300 | `store/logo-300.png` | Edge (required) |
| Screenshots 1280×800 | `store/screenshot-1-story.png`, `-2-post.png`, `-3-dark.png` | Both (Edge: at least 1) |
| Icon 128×128 | `icons/icon-128.png` | AMO picks it up from the package |

Rebuild packages with `python3 build.py`.

## Name

Better Instagram Website

## Summary / short description (max 132 characters)

Create Instagram stories and posts on your desktop with tappable mentions, hashtags, locations, carousels and music.

## Description

Better Instagram Website is a desktop editor for Instagram stories and feed posts. It uses the Instagram login already in your browser, so there is nothing new to sign in to.

STORIES
• Tappable @mentions, #hashtags and location stickers
• Text stickers in four styles; drag, resize and restyle anything
• Music: add an audio file, pick the exact 5–60 s clip and volume, and the story is rendered to video (Chrome/Edge)
• Background fill or fit with a blurred backdrop, zoom and pan

POSTS
• Portrait 4:5, square or landscape
• Carousels of up to 10 images
• Caption with hashtag counter, people tags on each image, post location

AND
• Live phone preview that looks like Instagram
• The full instagram.com built into the phone frame: feed, DMs, notifications
• Save as JPG/MP4 instead of posting
• Dry run and Diagnose tools
• Light and dark theme

HOW TO USE
Log in at instagram.com, then click the ✦ Better Instagram Website button in the bottom-left corner of Instagram or the toolbar icon.

PRIVACY
No analytics, no tracking, no developer server. Your content goes only to Instagram, and only when you post.

Better Instagram Website is unofficial and is not affiliated with, endorsed by or connected to Instagram or Meta. Automating Instagram may conflict with its Terms of Use; use it on your own account at a human pace.

## Category

- AMO: **Social & Communication**
- Edge: **Social**

## Support / homepage

- Homepage: https://github.com/Cosmic-Volt/Insta_post
- Support: https://github.com/Cosmic-Volt/Insta_post/issues
- Privacy policy: https://github.com/Cosmic-Volt/Insta_post/blob/main/PRIVACY.md

## License

MIT

## Permission justifications (Edge asks for these)

- **Host access (instagram.com, cdninstagram.com, fbcdn.net)**: posts through the user's existing Instagram session and shows Instagram media in the editor.
- **declarativeNetRequestWithHostAccess**: removes Instagram's frame-blocking headers only for frames inside the extension's own editor tab (session rule scoped to that tab ID, removed on tab close), so instagram.com can show in the editor's phone frame.
- **scripting**: injects the extension's own content scripts into an instagram.com tab that was open before install/update.
- **storage**: session storage of which tab/frame hosts the embedded Instagram view.

## Data collection answers

- AMO: declared in the manifest as `websiteContent` (required): content the user creates is sent to Instagram when they post.
- Edge privacy form: handles **website content** and **personally identifiable information** (usernames typed for mentions and tags). Not sold, not used for unrelated purposes, not used for creditworthiness.

## Notes for reviewers (paste into both stores)

Better Instagram Website is an editor for Instagram stories and posts. To test it you need an Instagram account logged in at https://www.instagram.com in the same browser profile.

1. Open instagram.com and log in.
2. Click the "✦ Better Instagram Website" button in the bottom-left corner (or the toolbar icon). The editor opens in a new tab and shows "Logged in to Instagram".
3. Add an image and a sticker, then turn on Activity → "Dry run" and click "Share story". Dry run logs the request without posting.

Technical notes:
• All code is unminified and written by hand; no build step, no bundler, no remote code.
• Requests run in instagram.com's own page context (page.js, MAIN world) so they use the browser's existing session. The extension never reads or stores cookies or passwords.
• background.js adds a declarativeNetRequest session rule, scoped to the editor's own tab ID, that removes X-Frame-Options/CSP from instagram.com sub-frames so instagram.com can be shown in the editor's phone frame. It is removed when the tab closes.
• The only network destinations are instagram.com and Instagram's CDNs. There is no developer backend or analytics.
