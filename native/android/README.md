# Hanvika Speed Test for Android

This is a native Kotlin app. It has no WebView and does not load the website.
Build with JDK 17+, Gradle 8.9, and Android SDK 35:

```sh
gradle assembleDebug
```

The APK is written to `app/build/outputs/apk/debug/app-debug.apk`. Tagged
releases attach it as `Hanvika-Speed-Test-Android-debug.apk` with a SHA-256
checksum.

This debug APK is intended for testing and is signed with the build runner's
debug key. A later APK signed with a different key cannot update it in place;
production distribution requires a stable signing key stored outside the
repository and supplied securely to the release workflow.

The app sends download, upload, and HTTP latency test traffic to Cloudflare
after the user starts a test. Results are estimates, not guaranteed exact
measurements. HTTP probe failures are not IP packet loss, and the reported
Cloudflare edge code is not a precise physical server location.

Sideloaded APKs can be tampered with or malicious. Install only from a trusted
source, verify the publisher and checksum, and do not ignore Android or Play
Protect warnings.
