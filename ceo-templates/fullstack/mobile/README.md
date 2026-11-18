# mobile

Flutter app (Android + iOS). Backend URL build vela:

```bash
flutter run --dart-define=API_URL=http://10.0.2.2:8080/api           # emulator + local api
flutter build appbundle --dart-define=API_URL=https://<project>.web.app/api
```

Release signing: `android/key.properties` (git madhe nahi) — `storeFile`, `storePassword`, `keyAlias`, `keyPassword`.
