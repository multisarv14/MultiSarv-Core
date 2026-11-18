/// Build vel che settings — `--dart-define=API_URL=https://<project>.web.app/api`.
class AppConfig {
  static const appName = 'CEO Template';

  /// Backend cha base URL (shevti `/` nahi). Default = Android emulator madhun local api.
  static const apiUrl = String.fromEnvironment(
    'API_URL',
    defaultValue: 'http://10.0.2.2:8080/api',
  );
}
