import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:multisarv_core/data/ticket_repository.dart';
import 'package:multisarv_core/features/tickets/pick_bar.dart';

// DEV-000222: the Working / Review / Live / More buttons always fit the width (More is never cut off at the right edge).
void main() {
  for (final scale in [1.0, 2.0]) {
    testWidgets('pick bar fits 320 dp at font x$scale, More fully visible', (t) async {
      t.view.physicalSize = const Size(320, 640);
      t.view.devicePixelRatio = 1;
      addTearDown(t.view.reset);
      await t.pumpWidget(
        MaterialApp(
          home: MediaQuery(
            data: MediaQueryData(size: const Size(320, 640), textScaler: TextScaler.linear(scale)),
            child: Scaffold(
              body: TicketPickBar(
                selected: TicketPick.working,
                counts: {for (final p in TicketPick.values) p: 106},
                onChanged: (_) {},
                leading: const [Text('Project')],
              ),
            ),
          ),
        ),
      );
      expect(t.takeException(), isNull);
      final more = t.getRect(find.textContaining('More'));
      expect(more.right, lessThanOrEqualTo(320));
    });
  }
}
