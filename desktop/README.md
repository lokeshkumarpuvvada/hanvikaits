# Hanvika Speed Test for Windows

The Windows installer creates a desktop and Start menu shortcut that opens
Hanvika's online tools page in a dedicated app window. An internet connection
is required; the speed test measures against Cloudflare's automatically routed
edge, just like the website. The installer does not include or impersonate
Ookla's Speedtest app.

Build the x64 NSIS installer on Windows:

```sh
npm ci
npm run dist:win
```

The versioned installer is written to `dist/Hanvika-Speed-Test-Setup-1.0.0.exe`.
It is unsigned, so Windows may show a SmartScreen warning. Tagged website
releases build and attach the installer to the GitHub Release.
