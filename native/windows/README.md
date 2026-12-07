# Native Windows speed-test app

This folder contains the Windows app only. It is independent of the website,
its assets, and its npm dependencies. Change `Program.cs` to update the app;
the website's tools remain under `public/` and `views/`.

Build from the repository root on Windows:

```powershell
powershell -ExecutionPolicy Bypass -File native\windows\build.ps1
```

The script compiles `Program.cs` with the Windows .NET Framework compiler and
writes `dist\Speed-Test.exe` plus its SHA-256 checksum. No website
server, browser, or installation step is needed. The speed test itself requires
internet access and sends measurement requests to Cloudflare.

On launch, the app requests public-IP, network-provider (ASN organization), and
region metadata from Cloudflare. It displays the provider and public IP on the
left, and the Cloudflare test destination on the right. During a test it shows
live download/upload throughput and estimated browsing, gaming, and streaming
indicators. The indicators are estimates based on the measured latency and
throughput, not guarantees. The gauge uses evenly spaced 0-1000 Mbps marks and
clamps its needle at 1000 Mbps; the numeric result continues to show the
measured speed. See the in-app disclosure for the measurement limitations.
