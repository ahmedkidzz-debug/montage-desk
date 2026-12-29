# Montage Desk

Review a video next to its script, mark exactly what is wrong, and hand a clear list to whoever fixes it (you, an editor or an AI assistant). Arabic and English in one build. No server, no account, no build step.

[اقرأ بالعربي](README.ar.md)

![Demo: notes on Version 1, then Version 2 with the fix](demo.gif)

## Use it
On first open it shows a sample (two versions of a short clip with notes and a voice note). **Delete sample** removes it.

1. Open `index.html` in Chrome or Edge (or run `npx serve .`).
2. Switch language with the button at the top.
3. Press **+ New video**, pick a video file, and paste or load a script (PDF, MD or TXT). Try `sample-script.md`.

## What it does
- Draw boxes, circles, arrows and freehand on any frame.
- Voice notes: press **🎤 Voice note** (or V), speak, save. The audio is kept with the note and can be played or downloaded.
- Notes on a moment, a time range, a script line or a scene, with category and priority.
- **Red** notes are still open, **green** are fixed. They stay on the video across its versions.
- Mark a note **Fixed** and type what changed: a frame from before and after the fix is kept with it.
- Timeline markers, previous/next note, undo/redo, scene approval.
- Versions of the same video with a before/after switch, project cards with title, description, tags and thumbnail.
- **Copy for AI** builds a ready message with every open note and the script.

## Privacy
Videos, scripts and notes are stored in your browser (IndexedDB) and the page does not upload them. Clearing site data deletes them. Fonts and the PDF reader load from public CDNs. Voice recordings stay in your browser. Turning speech into text uses the browser's speech recognition (where it exists), which may send the audio to the browser vendor. It follows the interface language and may not work when the page is opened from disk.

## Limits
- This is a review desk. It does not render or edit the video itself.
- Note status is set by hand; nothing replies inside the page.
- Scripts are not translated automatically.

## Extend it
- `app.js`: the desk.
- `standalone.js`: storage and voice. Replace it to add a server, sync or another speech engine.
- `i18n-en.js`: Arabic is the source text; this file maps it to English. Add another file to add a language.

Ideas: backup export and import, sharing a review, AI replies imported as JSON, more languages.

## License
MIT
