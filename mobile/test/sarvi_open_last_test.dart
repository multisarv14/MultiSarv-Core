// DEV-000265: Sarvi opens on the last chat, a talk that raised a ticket keeps its ticket, in-app links in messages are
// tappable, and the app shows which build it is.
// ignore: deprecated_member_use
import 'package:flutter/material.dart';
import 'package:flutter/gestures.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:multisarv_core/core/app_version.dart';
import 'package:multisarv_core/data/ceo_repository.dart';
import 'package:multisarv_core/features/ceo/chat_bits.dart';
import 'package:multisarv_core/features/ceo/sarvi_draft_card.dart';
import 'package:multisarv_core/features/ceo/sarvi_markdown.dart';

CeoSavedChat _talk(String id, int at, {String? task, String? ticket}) =>
    CeoSavedChat(chatId: id, title: id, updatedAt: DateTime.fromMillisecondsSinceEpoch(at), startedTaskId: task, ticketId: ticket);

void main() {
  test('the chat to open: the last one, else the newest of this user', () {
    final talks = [_talk('talk-old', 1000), _talk('talk-ticket', 5000, task: 'taskFromTalk', ticket: 'DEV-000265')];
    final tasks = [
      (id: 'mine', createdBy: 'u1', at: DateTime.fromMillisecondsSinceEpoch(3000)),
      (id: 'someoneElse', createdBy: 'u2', at: DateTime.fromMillisecondsSinceEpoch(9000)),
    ];
    expect(pickSarviResume((kind: 'talk', id: 'saved'), talks, tasks, 'u1'), (kind: 'talk', id: 'saved'));
    // A talk that raised a ticket opens that ticket's task chat; another user's task never counts.
    expect(pickSarviResume(null, talks, tasks, 'u1'), (kind: 'task', id: 'taskFromTalk'));
    expect(pickSarviResume(null, talks.take(1).toList(), tasks, 'u1'), (kind: 'task', id: 'mine'));
    expect(pickSarviResume(null, talks.take(1).toList(), const [], 'u1'), (kind: 'talk', id: 'talk-old'));
    expect(pickSarviResume(null, const [], tasks, null), isNull);
    expect(CeoSavedChat.fromMap({'chatId': 'c', 'title': 't', 'updatedAt': 1, 'startedTaskId': 'x', 'ticketId': 'DEV-000265'}).ticketId, 'DEV-000265');
  });

  test('same-app links: a Sarvi task path and a Dev ticket id only', () {
    expect(parseInline('Sarvi task: /ceo?task=YwJ3cDtyTARpQgsuP2H8.').map((x) => '$x').toList(), [
      ':Sarvi task: ',
      'A(/ceo?task=YwJ3cDtyTARpQgsuP2H8):/ceo?task=YwJ3cDtyTARpQgsuP2H8',
      ':.',
    ]);
    expect(parseInline('Raised DEV-000265 and started')[1].app, '/dev-tickets/DEV-000265');
    expect(parseInline('**DEV-000265**').single.toString(), 'BA(/dev-tickets/DEV-000265):DEV-000265');
    expect(parseInline('[open it](/ceo?task=abc123)').single.app, '/ceo?task=abc123');
    for (final text in ['/settings?task=abc', 'XDEV-000265', 'DEV-000265x', 'https://evil.example/ceo?task=abc', '`DEV-000265`', '[x](/admin)']) {
      expect(parseInline(text).every((s) => s.app == null), isTrue, reason: text);
    }
    expect(parseInline('https://core.multisarv.com/ceo?task=abc').single.link, 'https://core.multisarv.com/ceo?task=abc');
    expect(appTarget('/ceo?task=abc'), (task: 'abc', ticket: null));
    expect(appTarget('/dev-tickets/DEV-000265'), (task: null, ticket: 'DEV-000265'));
    expect(appTarget('/settings'), isNull);
    // DEV-000265 (gap 6): a document link.
    expect(docTarget('/ceo?doc=abc123'), 'abc123');
    expect(docTarget('/ceo?task=abc'), isNull);
    expect(parseInline('[Plan](/ceo?doc=a1)').single.app, '/ceo?doc=a1');
    // DEV-000265 (gap 9): a draft fence is its own block, and Copy gives the message.
    const fence = '```sarvi-draft\n{"kind":"email","to":"a@b.com","subject":"Hi","body":"See you"}\n```';
    expect(parseMarkdown(fence).single.kind, 'draft');
    expect(markdownPlain(fence), 'See you');
    expect(draftUri(SarviDraftData.parse('{"kind":"whatsapp","to":"98765 43210","body":"x"}')!, 'Hi there').toString(), 'https://wa.me/919876543210?text=Hi%20there');
  });

  testWidgets('a tap on an in-app link opens it in the app', (tester) async {
    final opened = <String>[];
    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: SarviAppLinks(onOpen: opened.add, child: const SarviMarkdown(text: 'Raised DEV-000265')),
        ),
      ),
    );
    final rich = tester.widgetList<RichText>(find.byType(RichText)).firstWhere((r) => r.text.toPlainText().contains('DEV-000265'));
    TapGestureRecognizer? tap;
    rich.text.visitChildren((span) {
      if (span is TextSpan && span.text == 'DEV-000265') tap = span.recognizer as TapGestureRecognizer?;
      return true;
    });
    expect(tap, isNotNull);
    tap!.onTap!();
    expect(opened, ['/dev-tickets/DEV-000265']);
  });

  testWidgets('a talk that raised a ticket shows its ticket chip', (tester) async {
    await tester.pumpWidget(const MaterialApp(home: Scaffold(body: Center(child: TalkTicketChip(ticketId: 'DEV-000265')))));
    expect(find.text('Ticket DEV-000265'), findsOneWidget);
  });

  test('version label shows the build number', () {
    expect(appVersionLabel(name: '1.2.0', build: '525600'), 'Version 1.2.0 · build 525600');
    expect(appVersionLabel(name: '', build: ''), 'Development build');
    expect(appVersionLabel(name: '1.2.0', build: ''), 'Version 1.2.0');
  });
}
