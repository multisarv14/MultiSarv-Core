import 'dart:convert';

import 'package:app/api/api_client.dart';
import 'package:app/main.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';

void main() {
  testWidgets('home screen backend cha status dakhavto', (tester) async {
    final client = MockClient((_) async => http.Response(jsonEncode({'status': 'ok'}), 200));
    await tester.pumpWidget(App(api: ApiClient(client: client, baseUrl: 'http://test')));
    await tester.pumpAndSettle();

    expect(find.text('Backend: ok'), findsOneWidget);
  });

  testWidgets('backend band asel tar retry button', (tester) async {
    final client = MockClient((_) async => http.Response(jsonEncode({'error': 'down'}), 503));
    await tester.pumpWidget(App(api: ApiClient(client: client, baseUrl: 'http://test')));
    await tester.pumpAndSettle();

    expect(find.text('Punha prayatna kara'), findsOneWidget);
  });
}
