import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:multisarv_core/app/locator.dart';
import 'package:multisarv_core/data/ticket_repository.dart';
import 'package:multisarv_core/features/tickets/make_live_bar.dart';
import 'package:multisarv_core/services/session_service.dart';

class _Repo implements TicketRepository {
  @override
  dynamic noSuchMethod(Invocation i) => super.noSuchMethod(i);
}

class _Session implements SessionService {
  @override
  Me get me => const Me(uid: 'u1', name: 'Owner', email: 'owner@example.com', superAdmin: true);

  @override
  dynamic noSuchMethod(Invocation i) => super.noSuchMethod(i);
}

Ticket _ticket(TicketStatus status) => Ticket(
  id: 'DEV-000001',
  kind: TicketKind.dev,
  title: 'Title',
  description: '',
  projectId: 'multisarv',
  priority: TicketPriority.values.first,
  module: null,
  status: status,
  raisedBy: null,
  assignedTo: null,
  createdAt: null,
  updatedAt: null,
);

// DEV-000227 / 252: the one main button and ⋮ stay on one row, without overflow; no APK drop-down, Back to work is in ⋮.
void main() {
  setUp(() {
    locator.registerSingleton<TicketRepository>(_Repo());
    locator.registerSingleton<SessionService>(_Session());
  });
  tearDown(locator.reset);

  for (final status in [TicketStatus.approved, TicketStatus.readyForApproval]) {
    for (final scale in [1.0, 2.0]) {
      testWidgets('one row at 320 dp, font x$scale, ${status.name}', (t) async {
        t.view.physicalSize = const Size(320, 640);
        t.view.devicePixelRatio = 1;
        addTearDown(t.view.reset);
        await t.pumpWidget(
          MaterialApp(
            home: MediaQuery(
              data: MediaQueryData(size: const Size(320, 640), textScaler: TextScaler.linear(scale)),
              child: Scaffold(body: MakeLiveBar(ticket: _ticket(status))),
            ),
          ),
        );
        expect(t.takeException(), isNull);
        final label = status == TicketStatus.approved ? 'Make Live' : 'Approve';
        final main = t.getRect(find.text(label));
        final more = t.getRect(find.byIcon(Icons.more_vert_rounded));
        expect(more.center.dy, closeTo(main.center.dy, 4));
        expect(main.right, lessThanOrEqualTo(more.left));
        expect(more.right, lessThanOrEqualTo(320));
        expect(find.byType(FilledButton), findsOneWidget);
        expect(find.text('Next APK'), findsNothing);
        expect(find.text('Back to work'), findsNothing);
        await t.tap(find.byIcon(Icons.more_vert_rounded));
        await t.pumpAndSettle();
        expect(find.text('Back to work'), findsOneWidget);
      });
    }
  }
}
