// DEV-000244: the setup checklist fits a 320 dp phone with large text, and a project opens its items.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:multisarv_core/features/registry/registry_checklist.dart';

const _projects = [
  {
    'id': 'demo',
    'name': 'A project with a rather long name',
    'chatId': null,
    'linkable': [
      {'id': 'g1', 'name': 'A group with another and very long name', 'members': 4},
    ],
    'items': [
      {'key': 'chat', 'label': 'Chat group (linked group and members)', 'status': 'missing', 'detail': 'No chat group linked', 'manual': null},
      {'key': 'gcpConnection', 'label': 'Google Cloud connection', 'status': 'na', 'detail': 'A long explanation of what the automatic check found for this item', 'manual': null},
      {
        'key': 'facebook',
        'label': 'Facebook page',
        'status': 'done',
        'detail': 'facebook.com/demo',
        'manual': {'status': 'done', 'note': 'facebook.com/demo', 'byName': 'Owner', 'at': '2026-12-25T10:00:00Z'},
      },
    ],
  },
];

void main() {
  for (final brightness in Brightness.values) {
    testWidgets('fits 320 dp with large text (${brightness.name})', (tester) async {
      tester.view.physicalSize = const Size(320, 640);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      await tester.pumpWidget(
        MaterialApp(
          theme: ThemeData(brightness: brightness),
          home: MediaQuery(
            data: const MediaQueryData(size: Size(320, 640), textScaler: TextScaler.linear(1.5)),
            child: Scaffold(
              body: ListView(children: [SetupChecklist(projects: _projects, canEdit: true, reload: () async {})]),
            ),
          ),
        ),
      );
      expect(find.text('Facebook page'), findsNothing);
      await tester.tap(find.text('A project with a rather long name'));
      await tester.pumpAndSettle();
      expect(find.text('Not applicable'), findsOneWidget);
      expect(tester.takeException(), isNull);

      // The chat item offers existing groups to link.
      await tester.tap(find.text('Chat group (linked group and members)'));
      await tester.pumpAndSettle();
      expect(find.text('A group with another and very long name (4)'), findsOneWidget);
      expect(tester.takeException(), isNull);
      Navigator.of(tester.element(find.byType(SimpleDialog))).pop();
      await tester.pumpAndSettle();

      // Hand entry: "Done" cannot be saved without saying what it is.
      await tester.ensureVisible(find.text('Google Cloud connection'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Google Cloud connection'));
      await tester.pumpAndSettle();
      expect(find.byType(AlertDialog), findsOneWidget);
      expect(tester.takeException(), isNull);
    });
  }
}
