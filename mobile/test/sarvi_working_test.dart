// DEV-000239: "Sarvi is working…" shows while the reply is awaited and hides after the 5 minute limit.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:multisarv_core/features/conversation/widgets/sarvi_working.dart';

Widget _app(DateTime since) => MaterialApp(home: Scaffold(body: SarviWorking(since: since)));

void main() {
  testWidgets('shows for a fresh message, hides after the time limit', (tester) async {
    await tester.pumpWidget(_app(DateTime.now()));
    expect(find.text('Sarvi is working…'), findsOneWidget);
    await tester.pump(SarviWorking.limit);
    expect(find.text('Sarvi is working…'), findsNothing);
  });

  testWidgets('not shown for an old message', (tester) async {
    await tester.pumpWidget(_app(DateTime.now().subtract(const Duration(hours: 1))));
    expect(find.text('Sarvi is working…'), findsNothing);
  });
}
