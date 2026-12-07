# Native speed-test apps

These are standalone app windows with native UI; neither loads the website or
opens an external browser. Both use Cloudflare's public speed-test endpoint,
so running a test needs internet access and transfers data to Cloudflare.

## Windows

Build on Windows with the .NET Framework C# compiler:

```powershell
powershell -ExecutionPolicy Bypass -File native/windows/build.ps1
```

The executable is written to `native/windows/dist/Hanvika-Speed-Test.exe`.
It uses the Windows .NET Framework already present on supported Windows
systems; it is independent of the installed browser, but not a self-contained
copy of the .NET Framework.

## Android

Open `native/android` in Android Studio or build with Gradle, JDK 17+, and
Android SDK 35:

```sh
gradle assembleDebug
```

The debug APK is written to `native/android/app/build/outputs/apk/debug/`.
This workspace has no Android SDK or modern JDK, so the APK cannot be built or
verified locally. Tagged GitHub releases build it on an Android-enabled
runner.

## Measurement and security notes

Download and upload are timed HTTP transfers to Cloudflare. Latency and jitter
are sampled estimates for those requests; measured values vary with the
device, Wi-Fi/mobile network, VPN, load, and server route. “HTTP probe loss”
counts failed HTTP latency probes. It is not IP packet loss and must not be
presented as such. The Cloudflare point-of-presence code is approximate and
does not identify the exact physical server location. No network test can
guarantee exact results on every connection.

The Android app sends test traffic only after the user starts a test. APKs
installed outside Google Play can be altered or malicious. Install only from a
trusted publisher, verify the APK checksum and source, and do not bypass
Android or Play Protect warnings.
