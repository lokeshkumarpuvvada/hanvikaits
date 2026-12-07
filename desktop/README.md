# Legacy Electron web wrapper

Do not distribute this installer as the speed-test app. It is an old Electron
wrapper that downloads the runtime and opens the full online tools website,
which makes installation large and startup dependent on the website/network.

The supported Windows app is a small portable native executable. It opens only
the speed test and does not need installation or a browser. Build it on Windows:

```sh
powershell -ExecutionPolicy Bypass -File native\windows\build.ps1
```

Run that command from the repository root. The executable is written to
`native\windows\dist\Hanvika-Speed-Test.exe`.
It requires the Windows .NET Framework and an internet connection to run the
network test. New tagged releases attach this portable executable instead of
the legacy Electron installer.
