import 'package:flutter/material.dart';

import 'api/api_client.dart';
import 'config.dart';
import 'screens/home_screen.dart';

void main() => runApp(App(api: ApiClient()));

class App extends StatelessWidget {
  const App({super.key, required this.api});

  final ApiClient api;

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: AppConfig.appName,
      theme: ThemeData(colorSchemeSeed: Colors.indigo, useMaterial3: true),
      home: HomeScreen(api: api),
    );
  }
}
