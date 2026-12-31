/// DEV-000265: which APK this is. The release build (ceo-runner `buildApk`) passes the version name from pubspec.yaml
/// and an increasing build number (`--build-number`, the Android versionCode) as dart-defines too, so the app can show
/// them. A local `flutter run` has neither.
const appVersionName = String.fromEnvironment('APP_VERSION');
const appBuildNumber = String.fromEnvironment('APP_BUILD');

/// "Version 1.2.0 · build 525600", or "Development build" when the build passed nothing.
String appVersionLabel({String name = appVersionName, String build = appBuildNumber}) {
  if (name.isEmpty && build.isEmpty) return 'Development build';
  return [if (name.isNotEmpty) 'Version $name', if (build.isNotEmpty) 'build $build'].join(' · ');
}
