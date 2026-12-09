# Better Instagram Website (instaposter)

![Better Instagram Website – the Instagram tab in its tablet frame](docs/instagram-view.jpg)

A browser extension for Chrome, Firefox and Edge for creating and publishing **Instagram stories and feed posts from your desktop**: tappable **@mentions**, **people tags**, **#hashtags**, **locations**, **carousels**, text and **music**. It opens on Instagram's **mobile website in a tablet frame** (notes with music, the story camera, DMs – things the desktop site lacks), with a **Create story** tab for stories and posts with tappable stickers, a live phone preview, and a Material You interface.

> **Unofficial.** Better Instagram Website is not affiliated with, endorsed by, or connected to Instagram or Meta. It uses Instagram's private web endpoints through your own logged-in browser session. Automating Instagram may break its Terms of Use — use it on your own account, post at a human pace, and use at your own risk.

---

## Quick start, step by step

You need current **Chrome or Edge**, or **Firefox 142 or newer**, plus an Instagram account. Music stories require a browser that can record MP4 video; Chrome and Edge 126 or newer support it.

### Step 1: Download from GitHub

1. At the top of this repository page, click the green **`<> Code`** button.
2. In the menu, click **Download ZIP**. A file named `instaposter-main.zip` downloads, usually to your **Downloads** folder.
3. **Unzip it.**
   - **Windows:** right-click the ZIP → **Extract All…** → **Extract**.
   - **macOS:** double-click the ZIP.
   - **Linux:** right-click → **Extract Here**, or run `unzip instaposter-main.zip`.
4. Open the extracted folder and check that you can see **`manifest.json`** directly inside it, next to `editor.html`, `launcher.js` and the `docs` folder. This is the folder you'll select in Step 2.
5. **Tip:** move the folder somewhere permanent, for example `Documents/instaposter`. Chrome and Edge load it from that location, so don't delete or move it after installing. Firefox temporary add-ons must be loaded again after restarting Firefox.

![Step 1 – Download ZIP](docs/step1-download.svg)

### Step 2: Turn on Developer mode and load the extension

1. In Chrome, open **`chrome://extensions`**. In Edge, open **`edge://extensions`**. To test in Firefox, open **`about:debugging#/runtime/this-firefox`**.
2. In Chrome or Edge, turn on **Developer mode**. In Firefox, select **This Firefox** and then **Load Temporary Add-on…**.
3. In Chrome or Edge, click **Load unpacked**. In Firefox, select the `manifest.json` file in the extension folder.
4. In Chrome or Edge, choose the folder from Step 1 that **contains `manifest.json`**.
5. A **Better Instagram Website 0.10.5** card appears in the list. Make sure its switch is **on** (blue).
6. If a red **Errors** button appears on the card, see *Setup problems* below.

![Step 2 – Developer mode and Load unpacked](docs/step2-load-unpacked.svg)

### Step 3: Pin it to the toolbar

1. Click the **🧩 puzzle-piece** icon to the right of Chrome's address bar.
2. Find **Better Instagram Website** and click its **📌 pin**. The ✦ icon now stays in your toolbar.
3. Clicking the ✦ icon opens the editor at any time.

![Step 3 – Pin the extension](docs/step3-pin.svg)

### Step 4: Log in and open the editor

1. Go to **https://www.instagram.com** in the same browser profile and **log in**. Better Instagram Website uses this login and never asks for your password.
2. A **✦ Better Instagram Website** button appears in the **bottom-left corner** of the page. **Click it** to open the editor. You can also click the toolbar icon from Step 3.
3. Better Instagram Website opens on the **Instagram** tab, and the status chip at the top turns **green ("Logged in to Instagram")**. You're ready. Click **Create story** (or press **Alt+2**) to design a story or post; **Alt+1** goes back to Instagram. It reopens on the tab you used last.

### Setup problems

| What you see | Fix |
|---|---|
| **"Manifest file is missing or unreadable"** | You selected the wrong folder. Select the folder that has `manifest.json` directly inside it. Unzipping sometimes creates a folder inside a folder, so open one level deeper. |
| **No "Load unpacked" button** | In Chrome or Edge, turn on **Developer mode** on the extensions page. Firefox uses **Load Temporary Add-on…** in `about:debugging`. |
| **"Developer mode extensions" warning when Chrome starts** | Normal for extensions installed this way. Click ✕ to dismiss it. |
| **No ✦ button on instagram.com** | Refresh the Instagram tab (F5). It is intentionally hidden on DM pages and while a post or popup is open. The toolbar icon always works. |
| **Status chip is red, "Not logged in"** | Log in at instagram.com in **this** browser profile, then reload the editor. |
| **Extension disappeared or shows an error after moving the folder** | Chrome and Edge load it from the folder path. Put the folder back, or click **Remove** and **Load unpacked** again from its new location. Firefox temporary add-ons must be reloaded after a browser restart. |
| **Work or school browser won't allow developer extensions** | Your organisation's policy blocks them. Use a personal browser profile. |

### Updating to a new version

1. Download the new ZIP from GitHub and unzip it **over the old folder** (replace the files).
2. Reload Better Instagram Website from `chrome://extensions` (Chrome), `edge://extensions` (Edge), or `about:debugging` (Firefox).
3. Close and reopen any instagram.com tabs.

**Step 4 in pictures:** the ✦ button on instagram.com.

![Step 4 – The ✦ button on instagram.com](docs/step4-launcher.svg)

**Step 5: Make a story.** Click the **Create story** tab. Add an image (drop it on the phone or click **Choose image**). Then add a **Mention** (exact username + Enter), a **Hashtag**, a **Place** or **Text**, and drag the stickers into place. Optionally add music under **Music → Audio file**. Click **Share story**.

![Step 5 – Story editor](docs/editor-story.jpg)

**Step 6: Edit stickers.** Click a sticker on the preview to resize it, change its style, bring it to front or delete it. Turn on **Dry run** in **Activity** to test without posting.

![Step 6 – Stickers and Activity](docs/step-stickers.jpg)

**Step 7: Make a feed post or carousel.** In **Create story**, switch the top bar to **Post**. Pick the shape (4:5, square or landscape) and add up to 10 images. Tag people (drag the tag bubble onto the photo), write the caption, set a location, then click **Share post**.

![Step 7 – Post mode](docs/editor-post.jpg)

**Dark mode** follows your system theme automatically:

![Dark mode](docs/editor-dark.jpg)

> Screenshots show Better Instagram Website in preview mode with sample content (the Instagram tab shows its placeholder there; with the extension loaded it shows your Instagram). Steps 1–4 are illustrations of Chrome and GitHub screens.

## Features

| | |
|---|---|
| **Stories and posts** | Switch between **Story** and **Post** in the top bar. Each mode keeps its own work. |
| **Live phone preview** | The phone frame shows the story or feed post as Instagram shows it. "Instagram look" adds the story chrome (progress bar, profile, reply bar) or the feed chrome (account, location, actions, caption). |
| **Rotate and arrange** | Rotate any sticker with the Rotation slider. In a carousel, reorder slides with the ◀ ▶ buttons, drag and drop, or Alt+←/→. |
| **Emoji, photo stickers and drawing** | Add emoji, drop in extra photos as resizable stickers, or draw with a pen or highlighter. All of it is baked into the image or video. |
| **Close Friends** | Switch on "Close Friends only" to send a story to your Close Friends list only. |
| **Link sticker** | Experimental. Add a web address as a `🔗 domain` sticker. Always drawn on the story; Instagram may only make it tappable for eligible accounts, otherwise the drawn version is posted and logged. |
| **Poll, question and slider stickers** | Experimental. Drawn on the story always; Instagram's website may refuse to make them tappable, in which case Better Instagram Website posts the drawn version and logs it. |
| **Feed posts and carousels** | Portrait 4:5, square or landscape posts. Up to 10 images make a carousel. Includes caption (2,200 characters, with a hashtag counter), post location and people tags on each image. |
| **The whole Instagram, built in** | The **Instagram** tab shows the real instagram.com as on a Samsung Galaxy Tab (mobile site) – feed, reels, DMs, notes with music, the story camera, notifications. **Full screen** shows only Instagram on the whole screen. Better Instagram Website also sends its requests through it, so no separate tab is needed. |
| **@Mentions** | Type an exact username — the account is resolved to its user ID and the sticker becomes tappable on the story. |
| **#Hashtags** | Type any tag; it becomes a tappable hashtag sticker. |
| **Locations** | Live place search; the sticker becomes a tappable location. |
| **Text stickers** | Decorative text in four styles. |
| **Music** | Add any audio file, pick the exact 5–60 s clip (15 s default), set the volume — the story is rendered to an MP4 video with that audio in browsers that support MP4 recording. Chrome and Edge 126 or newer support it. Optional "♫ Song title" label. |
| **Sticker styling** | Drag anywhere, resize, choose white / dark / gradient pill or plain text, bring to front, delete. |
| **Background** | Fill the frame or fit with a blurred backdrop; zoom, pan by dragging, background colour. |
| **Save** | Export the finished story as `story.jpg` or `story.mp4` instead of posting. |
| **Dry run** | Log exactly what would be sent to Instagram, without posting. |
| **Diagnose** | One click checks your login and every Instagram endpoint Better Instagram Website uses (never logs your personal data). |
| **Light & dark** | Follows your system theme. |

---

## Install

1. Download this repository (green **Code** button → **Download ZIP**) and unzip it, or `git clone` it.
2. In Chrome or Edge, open **`chrome://extensions`** or **`edge://extensions`**, turn on **Developer mode**, and click **Load unpacked**. Select the folder that contains `manifest.json`.
3. In Firefox, open **`about:debugging#/runtime/this-firefox`**, select **Load Temporary Add-on…**, and select `manifest.json`. Firefox removes temporary add-ons when it closes.
4. Pin it: click the puzzle-piece icon 🧩 in Chrome/Edge or the extensions icon in Firefox, then pin **Better Instagram Website**.

Requirements: current Chrome or Edge, Firefox 142 or newer, and an Instagram account logged in at instagram.com in the same browser profile. Chrome and Edge 126 or newer are needed to record MP4 for music stories.

## Open Better Instagram Website

- On **instagram.com**, click the **✦ Better Instagram Website** button in the **bottom-left corner**, just right of Instagram's sidebar (on phones, above the bottom tab bar). It opens the editor, or switches to it if it's already open. It steps aside while Instagram shows a post or other popup, in full-screen video, on DM pages (the chat list is there), and on Reels on phones.
- Click the **Better Instagram Website** icon in the toolbar, **or**
- open the extension's `editor.html` page from its browser details page (the extension URL scheme and ID vary by browser).

There is no separate login: Better Instagram Website uses the Instagram session already in your browser. The status chip in the top bar turns green (**Logged in to Instagram**) when it can reach your account.

---

## How to make a story

1. **Background** → **Choose image** (or drag an image onto the phone). Pick *Fill frame* or *Fit + blurred backdrop*, adjust zoom, drag the image to reposition.
2. **Stickers**
   - **Mention** – type the exact username (e.g. `natgeo`) and press **Enter**/**Add**.
   - **Hashtag** – type the tag and press **Enter**.
   - **Place** – start typing and pick a place from the list.
   - **Text** – type and press **Enter**.
   - Drag stickers on the preview; select one to resize, restyle, bring to front or delete (**Del** key works too).
3. **Music** (optional) → **Audio file** → **Choose audio file**. Drag **Clip** to choose the part, pick the **Length** (15 s default), **Preview** it, set the **Volume**. Toggle the song label and edit its text.
4. **Share story** (top-right). Music stories take as long as the clip to record, then upload.
   - Turn on **Dry run** (in Activity) first if you want to see what would be sent.
   - Or click **Save** to export the file instead.

## Instagram tab

The **Instagram** tab is the real Instagram, logged in with your browser session, shown as Instagram's mobile website on a Samsung Galaxy Tab. Only this tab is changed; your normal instagram.com tabs stay on the desktop site.

- **Notes with music** – open Messages, tap **Your note**, then the music button: Instagram's own song picker (For you, Trending, Saved, with previews).
- **Stories** – tap **Your story** to use Instagram's mobile story camera (pick a photo, *Add to your story*). Instagram's mobile website has only basic story tools; for **mentions, hashtags, locations, polls, questions, sliders, music and carousels**, use the **Create story** tab.
- **Tagged you** – the button below the tablet (bottom left) lists stories where someone mentioned you, with a badge counting the live ones. **Add to your story** posts their story to yours exactly as they posted it – the original file, with its own sound – plus a mention of them (after you confirm). **Edit first** instead opens it in **Create story** as a reshare card (rounded card on the story's colours, their picture and name in the corner) that you can change before sharing. In **Messages**, each "Mentioned you in their story" also gets an **Add to your story** button (Instagram's website doesn't have one) that posts the original the same way, and so does the story viewer when you open a story.
- **Full screen** – the button below the tablet (bottom right) shows only Instagram on the whole screen, like F11. Press **Esc** to leave.
- **Shortcuts** – **Alt+1** Instagram, **Alt+2** Create story.

## How to make a feed post

1. Click **Post** in the top bar.
2. In the **Post** card choose the shape: **Portrait 4:5**, **Square** or **Landscape**.
3. Add images: **Choose image** or drop them on the phone. Drop several at once for a carousel, or use the **+** tile; up to 10. Click a thumbnail to edit that image (zoom, pan, background, text), and use its **×** to remove it.
4. **Tags & text**
   - **Tag people**: type the exact username and press **Enter**, then drag the tag bubble to the right spot on the photo. Tags are saved with the post, not drawn on the image.
   - **Hashtag**: adds the tag to the end of the caption.
   - **Place**: search and pick a place to set the post's location. Remove it with the × on the location chip.
   - **Text**: text drawn on the image.
5. Write the **Caption**.
6. Click **Share post**, or **Save** to download the images (`post_1.jpg`, `post_2.jpg`, …).

You can also use Instagram's own **Create** button inside the **Instagram** view. That's useful for reels, which Better Instagram Website doesn't create.

### Instagram's own music library

Instagram only offers its licensed music library (the official music sticker with song credit) inside its **phone apps** — instagram.com has no music endpoints, and getting at them would require impersonating the official app, which Better Instagram Website deliberately does not do. To get an official music sticker:

1. Build the story in Better Instagram Website and click **Save**.
2. Send the file to your phone and open it as a new story in the Instagram app.
3. Add the **Music** sticker there (and re-add mentions in the app — mentions burned into a saved image are not tappable).

---

## Troubleshooting

| Problem | Fix |
|---|---|
| Status chip says **Not logged in** | Log in at instagram.com in this browser profile (or in the **Instagram** tab), then reload Better Instagram Website. |
| Instagram tab asks to **rotate your device** or shows the desktop site | Reload Better Instagram Website on the extensions page, then reload its tab. Make sure the version in the Activity log is current. |
| **No Instagram account named "…"** | Check the exact spelling — mentions need the exact username. |
| Changes don't seem to apply after updating | Reload Better Instagram Website on the browser's extensions page, then close and reopen any instagram.com tabs and the editor. The editor's first log line shows both versions; they should match. |
| **Instagram** view stays blank | Better Instagram Website falls back to an instagram.com tab automatically; posting still works. |
| Post fails | Open **Activity** → **Diagnose**, then **Copy** the log. Every request and Instagram's reply is listed there. |
| Music story says MP4 recording is unavailable | Use a current Chrome or Edge version with MP4 recording support. Story and post image features work without MP4 recording. |

---

## How it works

```
editor.html / editor.js     the editor (extension page): canvas compositor, stickers, music → MP4
        │  chrome.runtime messages
background.js               service worker: routes commands, embeds Instagram in the phone frame
        │  chrome.tabs.sendMessage
bridge.js                   content script on instagram.com (isolated world): relays to page.js
        │  window.postMessage
page.js                     runs in instagram.com's own page context: makes the requests
```

- Requests are made from inside instagram.com's own page, so they carry your normal session cookies and CSRF token — exactly like the website itself.
- The phone view embeds instagram.com in an iframe. To allow that, Better Instagram Website removes Instagram's frame-blocking headers **only for frames inside its own editor tab** (a session rule scoped to that tab ID, removed when the tab closes).
- Endpoints used (verified November 2026):
  - `POST /rupload_igphoto/…`, `POST /rupload_igvideo/…` – upload
  - `POST /api/v1/media/configure_to_story/` – publish a story (`reel_mentions`, `story_hashtags`, `story_locations`)
  - `POST /api/v1/media/configure/` – publish a single-photo post (`caption`, `usertags`, `location`)
  - `POST /api/v1/media/configure_sidecar/` – publish a carousel (JSON `children_metadata`)
  - `GET /api/v1/fbsearch/places/` – location search
  - `GET /<username>/` – resolve a username to its user ID
- Instagram's web user/hashtag search endpoints reject non-app clients, which is why mentions use exact usernames.

### Privacy

- Better Instagram Website never sees or stores your password.
- Better Instagram Website has no analytics or developer backend. When you choose to post, your media, captions and post details are sent directly to Instagram using your existing browser session.
- It only talks to instagram.com and Instagram's CDNs. The Activity log stays on your computer; **Diagnose** never logs response bodies.

---

## Files

| File | Purpose |
|---|---|
| `manifest.json` | Extension manifest (MV3) |
| `background.js` | Background script/service worker: editor tab, phone-frame rules, message routing |
| `bridge.js` | Content script relay on instagram.com |
| `launcher.js` | The ✦ Better Instagram Website button (bottom-left on instagram.com) that opens the editor |
| `page.js` | Instagram requests (search, upload, configure, diagnostics) |
| `capture.js` | Keeps (in memory) the story media Instagram's own page loads, so **Add to your story** can repost the original file |
| `editor.html` / `editor.css` / `editor.js` | The editor UI (Material You) |

