# Native Windows speed-test app

This folder contains the Windows app only. It is independent of the website,
its assets, and its npm dependencies. Change `Program.cs` to update the app;
the website's tools remain under `public/` and `views/`.

Build from the repository root on Windows:

```powershell
powershell -ExecutionPolicy Bypass -File native\windows\build.ps1
```

The script compiles `Program.cs` with the Windows .NET Framework compiler and
writes `dist\Hanvika-Speed-Test.exe` plus its SHA-256 checksum. No website
server, browser, or installation step is needed. The speed test itself requires
internet access and sends measurement requests to Cloudflare.
