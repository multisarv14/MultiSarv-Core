/**
 * DEV-000265: every APK gets a higher build number (Android versionCode), so a new APK installs as an update and the
 * owner can tell builds apart. The version name stays the one in pubspec.yaml.
 */

/** Builds are numbered by the minute since this moment (UTC); the number only goes up. */
const EPOCH = Date.UTC(2026, 0, 1);
/** Android's largest versionCode is 2100000000. */
const MAX_VERSION_CODE = 2_100_000_000;

/** Minutes since 2026-01-01 UTC (at least 1), e.g. 525600 at the start of 2027. */
export function apkBuildNumber(now: Date = new Date()): number {
  const n = Math.floor((now.getTime() - EPOCH) / 60_000);
  return Math.min(Math.max(n, 1), MAX_VERSION_CODE - 1);
}

/** The version name of a pubspec.yaml ("version: 1.2.0+4" → "1.2.0"); null when it has none. */
export function pubspecVersionName(pubspec: string): string | null {
  const m = /^version:\s*["']?(\d+(?:\.\d+){0,3})(?:\+\d+)?["']?\s*$/m.exec(pubspec);
  return m ? m[1] : null;
}

/** The flags added to `flutter build apk`: the build number, and both values for the app's version label. */
export function apkVersionFlags(pubspec: string | null, now: Date = new Date()): string {
  const build = apkBuildNumber(now);
  const name = pubspec ? pubspecVersionName(pubspec) : null;
  return ` --build-number=${build} --dart-define=APP_BUILD=${build}${name ? ` --dart-define=APP_VERSION=${name}` : ""}`;
}
