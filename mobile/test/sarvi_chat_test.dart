// DEV-000263: the Sarvi chat reads like a chat app — markdown replies, live "Working · 2 min", one compact chip row.
// ignore: deprecated_member_use
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:multisarv_core/features/ceo/chat_bits.dart';
import 'package:multisarv_core/features/ceo/pick_chips.dart';
import 'package:multisarv_core/features/ceo/sarvi_markdown.dart';

Widget _app(Widget child) => MaterialApp(home: Scaffold(body: child));

void main() {
  test('blocks: headings, lists, code, quote, rule, paragraphs', () {
    final b = parseMarkdown('# Plan\nFirst line\nsecond line\n\n- one\n  - two\n1. first\n2) second\n```dart\nfinal x = 1;\n```\n> note\n---\nend');
    expect(b.map((x) => '$x').toList(), [
      'h1:Plan',
      'p:First line\nsecond line',
      'ul:one',
      'ul/1:two',
      'ol#1:first',
      'ol#2:second',
      'code:final x = 1;',
      'quote:note',
      'hr:',
      'p:end',
    ]);
    // An unclosed fence keeps the rest as code; terminal colour codes are dropped.
    expect(parseMarkdown('```\n\x1B[1mlog').single.toString(), 'code:log');
    expect(parseMarkdown('#### Small').single.toString(), 'h3:Small');
  });

  test('inline: bold, italic, code, links, bare addresses; snake_case stays', () {
    expect(parseInline('**Done** and *now* `npm test`').map((x) => '$x').toList(), ['B:Done', ': and ', 'I:now', ': ', 'C:npm test']);
    final link = parseInline('See [the preview](https://x.web.app/a) or https://core.multisarv.com/ceo.');
    expect(link[1].link, 'https://x.web.app/a');
    expect(link[1].text, 'the preview');
    expect(link[3].link, 'https://core.multisarv.com/ceo');
    expect(link.last.text, '.');
    expect(parseInline('ceo_view.dart and 2 * 3 * 4').single.text, 'ceo_view.dart and 2 * 3 * 4');
    // Only http(s) becomes a link.
    expect(parseInline('[x](javascript:alert(1))').every((s) => s.link == null), isTrue);
    expect(parseInline('**मराठी** उत्तर').first.toString(), 'B:मराठी');
  });

  test('copy gives plain text', () {
    expect(markdownPlain('## Done\n- **one**\n- two\n\nSee [it](https://a.b/c)'), 'Done\n\n• one\n• two\n\nSee it (https://a.b/c)');
  });

  test('elapsed time and the model chip label', () {
    expect(elapsedText(const Duration(seconds: 12)), '12s');
    expect(elapsedText(const Duration(minutes: 2, seconds: 59)), '2 min');
    expect(elapsedText(const Duration(hours: 1, minutes: 5)), '1 h 5 min');
    expect(elapsedText(const Duration(hours: 2)), '2 h');
    expect(elapsedText(const Duration(seconds: -3)), '0s');
    expect(pickLabel(null, null), 'Model');
    expect(pickLabel('Opus 5', 'High'), 'Opus 5 · High');
    expect(pickLabel(null, 'Low'), 'Low');
  });

  testWidgets('a reply renders heading, list and Devanagari text', (tester) async {
    await tester.pumpWidget(_app(const SarviMarkdown(text: '## काय केलं\n- **Saved** the rules\n- `npm test` चालवलं')));
    expect(find.text('काय केलं'), findsOneWidget);
    expect(find.text('•'), findsNWidgets(2));
    expect(find.textContaining('Saved', findRichText: true), findsOneWidget);
    expect(find.textContaining('चालवलं', findRichText: true), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  testWidgets('working line counts up', (tester) async {
    await tester.pumpWidget(_app(WorkingLine(label: 'Working', since: DateTime.now().subtract(const Duration(minutes: 2, seconds: 5)))));
    expect(find.text('Working · 2 min'), findsOneWidget);
    await tester.pumpWidget(_app(const WorkingLine(label: 'Working', since: null)));
    expect(find.text('Working'), findsOneWidget);
  });

  testWidgets('a long project name fits the small chip', (tester) async {
    await tester.pumpWidget(
      _app(
        const Center(
          child: ComposerChip(label: 'A very long project name that never fits', icon: Icons.folder_outlined, maxWidth: 120),
        ),
      ),
    );
    expect(tester.takeException(), isNull);
    expect(tester.getSize(find.byType(ComposerChip)).width, lessThanOrEqualTo(120));
  });
}
