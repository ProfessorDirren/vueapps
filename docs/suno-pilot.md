# VINYL-VUE Suno pilot

Optional, private-session, link-only demo. No music loads or plays automatically; no key, API generation, download, embedded player or network request is introduced. Clicking the disclosed link opens the original song on Suno in a new tab. Language selection follows VUECORE and never plays an English track for another language.

For a personal demo, open `/?vue=vinylvue#suno-pilot=en:<song-uuid>,sv:<song-uuid>` with real Suno song UUIDs (only include available tracks). The fragment is removed and valid mappings are stored in session storage. No song IDs are committed. The music panel appears only in VINYL-VUE for the configured session. An unavailable language explicitly says there is no song yet. Closing the tab ends the session. 

To expand the public catalog, add only tracks with the appropriate commercial/public use permission to `PUBLISHED_SUNO_TRACKS` in `core/suno-pilot.js`. Free-plan songs are for personal non-commercial use; keep these to personal demo sharing and do not use them in commercial marketing. No credits are spent by this implementation. See https://help.suno.com/en/articles/9601601.
