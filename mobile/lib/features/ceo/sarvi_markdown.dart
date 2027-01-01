import 'package:flutter/gestures.dart';
// The whole app still imports material.dart (deprecated in this Flutter); this file does the same.
// ignore: deprecated_member_use
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../app/theme.dart';
import 'sarvi_draft_card.dart';

/// DEV-000263: Sarvi's replies as a chat app shows them — headings, lists, **bold**, *italic*, `code`, code blocks,
/// quotes and links. Small and dependency-free (same rules as the web `SarviMarkdown`). Display only: the stored text
/// is never changed.

/// One block of a reply. [kind]: `h1` `h2` `h3` `p` `ul` `ol` `code` `quote` `hr`.
class MdBlock {
  const MdBlock(this.kind, this.text, {this.indent = 0, this.number});
  final String kind;
  final String text;

  /// List nesting (0 = top level).
  final int indent;

  /// The number of an `ol` item as written ("3").
  final String? number;

  @override
  String toString() => '$kind${indent > 0 ? '/$indent' : ''}${number != null ? '#$number' : ''}:$text';
}

/// One run of inline text. [link] is an http(s) address only. [app] is a same-app path (DEV-000265): a Sarvi task
/// chat (`/ceo?task=<id>`) or a Dev ticket (`/dev-tickets/DEV-000123`).
class MdSpan {
  const MdSpan(this.text, {this.bold = false, this.italic = false, this.code = false, this.link, this.app});
  final String text;
  final bool bold;
  final bool italic;
  final bool code;
  final String? link;
  final String? app;

  @override
  String toString() => '${bold ? 'B' : ''}${italic ? 'I' : ''}${code ? 'C' : ''}${link != null ? 'L' : ''}${app != null ? 'A($app)' : ''}:$text';
}

/// DEV-000265: the in-app page of a Dev ticket id (same path as the web).
String ticketPath(String id) => '/dev-tickets/$id';

/// DEV-000265: the task id of a Sarvi task path, or the ticket id of a Dev ticket path; null for anything else.
({String? task, String? ticket})? appTarget(String path) {
  final task = RegExp(r'^/ceo\?task=([A-Za-z0-9_-]{1,64})$').firstMatch(path)?.group(1);
  if (task != null) return (task: task, ticket: null);
  final ticket = RegExp(r'^/dev-tickets/(DEV-\d{3,8})$').firstMatch(path)?.group(1);
  return ticket == null ? null : (task: null, ticket: ticket);
}

/// DEV-000265 (gap 6): the id in a Sarvi document link (`/ceo?doc=<id>`), or null.
String? docTarget(String path) => RegExp(r'^/ceo\?doc=([A-Za-z0-9]{1,64})$').firstMatch(path)?.group(1);

/// DEV-000265: what a tap on a same-app link does (the Sarvi screen opens the task chat or the ticket). Without one
/// above it, such a link is shown but does nothing.
class SarviAppLinks extends InheritedWidget {
  const SarviAppLinks({super.key, required this.onOpen, required super.child});
  final void Function(String path) onOpen;

  static void Function(String path)? of(BuildContext context) => context.dependOnInheritedWidgetOfExactType<SarviAppLinks>()?.onOpen;

  @override
  bool updateShouldNotify(SarviAppLinks old) => old.onOpen != onOpen;
}

final _ansi = RegExp(r'(?:\x1B)?\[(?:\d{1,3}(?:;\d{1,3})*)?[mK]');
final _fence = RegExp(r'^\s*```');
final _heading = RegExp(r'^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$');
final _rule = RegExp(r'^\s{0,3}([-*_])(\s*\1){2,}\s*$');
final _bullet = RegExp(r'^(\s*)[-*+•]\s+(.*)$');
final _numbered = RegExp(r'^(\s*)(\d{1,3})[.)]\s+(.*)$');
final _quote = RegExp(r'^\s{0,3}>\s?(.*)$');

/// Splits a reply into blocks. Single line breaks inside a paragraph are kept (Sarvi writes short lines).
List<MdBlock> parseMarkdown(String source) {
  final lines = source.replaceAll(_ansi, '').replaceAll('\r\n', '\n').split('\n');
  final out = <MdBlock>[];
  final para = <String>[];
  void flush() {
    if (para.isEmpty) return;
    out.add(MdBlock('p', para.join('\n').trim()));
    para.clear();
  }

  for (var i = 0; i < lines.length; i++) {
    final line = lines[i];
    if (_fence.hasMatch(line)) {
      flush();
      final code = <String>[];
      // A fence on one line ("```text```") is a code block of its own.
      final rest = line.trim().substring(3);
      if (rest.endsWith('```') && rest.length > 3) {
        out.add(MdBlock('code', rest.substring(0, rest.length - 3).trim()));
        continue;
      }
      i++;
      while (i < lines.length && !_fence.hasMatch(lines[i])) {
        code.add(lines[i]);
        i++;
      }
      // DEV-000265 (gap 9): a draft Sarvi wrote is drawn as a card.
      out.add(MdBlock(rest.trim() == 'sarvi-draft' ? 'draft' : 'code', code.join('\n').trimRight()));
      continue;
    }
    if (line.trim().isEmpty) {
      flush();
      continue;
    }
    final h = _heading.firstMatch(line);
    if (h != null) {
      flush();
      final level = h.group(1)!.length.clamp(1, 3);
      out.add(MdBlock('h$level', h.group(2)!));
      continue;
    }
    if (_rule.hasMatch(line)) {
      flush();
      out.add(const MdBlock('hr', ''));
      continue;
    }
    final q = _quote.firstMatch(line);
    if (q != null) {
      flush();
      if (out.isNotEmpty && out.last.kind == 'quote' && i > 0 && _quote.hasMatch(lines[i - 1])) {
        out[out.length - 1] = MdBlock('quote', '${out.last.text}\n${q.group(1)}');
      } else {
        out.add(MdBlock('quote', q.group(1)!));
      }
      continue;
    }
    final b = _bullet.firstMatch(line);
    final n = b == null ? _numbered.firstMatch(line) : null;
    if (b != null || n != null) {
      flush();
      final spaces = (b ?? n)!.group(1)!.replaceAll('\t', '    ').length;
      final indent = (spaces ~/ 2).clamp(0, 3);
      out.add(b != null ? MdBlock('ul', b.group(2)!, indent: indent) : MdBlock('ol', n!.group(3)!, indent: indent, number: n.group(2)));
      continue;
    }
    // An indented line right under a list item continues that item.
    if (para.isEmpty &&
        out.isNotEmpty &&
        (out.last.kind == 'ul' || out.last.kind == 'ol') &&
        line.startsWith(RegExp(r'\s{2,}')) &&
        i > 0 &&
        lines[i - 1].trim().isNotEmpty) {
      final last = out.last;
      out[out.length - 1] = MdBlock(last.kind, '${last.text}\n${line.trim()}', indent: last.indent, number: last.number);
      continue;
    }
    para.add(line);
  }
  flush();
  return out;
}

// Order matters: code first (nothing inside it is read), then links, bold, italic, bare addresses, then the same-app
// paths (DEV-000265): "/ceo?task=<id>" and a Dev ticket id ("DEV-000123"). Only these two become in-app links.
final _inlineToken = RegExp(
  r'`([^`\n]+)`'
  r'|\[([^\]\n]+)\]\((https?://[^\s)]+|/ceo\?task=[A-Za-z0-9_-]{1,64}|/ceo\?doc=[A-Za-z0-9]{1,64})\)'
  r'|\*\*(.+?)\*\*'
  r'|__(.+?)__'
  r'|(?<![\w*])\*(?![\s*])([^*\n]+?)\*(?![\w*])'
  r'|(?<![\w_])_(?![\s_])([^_\n]+?)_(?![\w_])'
  r"|(https?://[^\s<>()\[\]]*[^\s<>()\[\].,;:!?'"
  '"'
  r'])'
  r'|(?<![\w/=?&-])(/ceo\?task=[A-Za-z0-9_-]{1,64})(?![\w-])'
  r'|(?<![\w/-])(DEV-\d{3,8})(?![\w-])',
);

/// Inline marks of one block. Unpaired markers stay as written.
List<MdSpan> parseInline(String text, {bool bold = false, bool italic = false}) {
  final out = <MdSpan>[];
  var at = 0;
  for (final m in _inlineToken.allMatches(text)) {
    if (m.start > at) out.add(MdSpan(text.substring(at, m.start), bold: bold, italic: italic));
    if (m.group(1) != null) {
      out.add(MdSpan(m.group(1)!, bold: bold, italic: italic, code: true));
    } else if (m.group(2) != null) {
      final to = m.group(3)!;
      out.add(to.startsWith('/') ? MdSpan(m.group(2)!, bold: bold, italic: italic, app: to) : MdSpan(m.group(2)!, bold: bold, italic: italic, link: to));
    } else if (m.group(4) != null || m.group(5) != null) {
      out.addAll(parseInline(m.group(4) ?? m.group(5)!, bold: true, italic: italic));
    } else if (m.group(6) != null || m.group(7) != null) {
      out.addAll(parseInline(m.group(6) ?? m.group(7)!, bold: bold, italic: true));
    } else if (m.group(8) != null) {
      out.add(MdSpan(m.group(8)!, bold: bold, italic: italic, link: m.group(8)));
    } else if (m.group(9) != null) {
      out.add(MdSpan(m.group(9)!, bold: bold, italic: italic, app: m.group(9)));
    } else {
      out.add(MdSpan(m.group(10)!, bold: bold, italic: italic, app: ticketPath(m.group(10)!)));
    }
    at = m.end;
  }
  if (at < text.length) out.add(MdSpan(text.substring(at), bold: bold, italic: italic));
  return out;
}

/// The plain text of a reply, for Copy (marks removed, line breaks kept).
String markdownPlain(String source) {
  final out = StringBuffer();
  MdBlock? last;
  for (final b in parseMarkdown(source)) {
    final list = b.kind == 'ul' || b.kind == 'ol';
    if (last != null) out.write(list && (last.kind == 'ul' || last.kind == 'ol') ? '\n' : '\n\n');
    out.write(switch (b.kind) {
      'hr' => '—',
      'ul' => '${'  ' * b.indent}• ${_plainInline(b.text)}',
      'ol' => '${'  ' * b.indent}${b.number}. ${_plainInline(b.text)}',
      'code' => b.text,
      'draft' => SarviDraftData.parse(b.text)?.body ?? '',
      _ => _plainInline(b.text),
    });
    last = b;
  }
  return out.toString();
}

String _plainInline(String t) => [for (final s in parseInline(t)) s.link != null && s.link != s.text ? '${s.text} (${s.link})' : s.text].join();

/// Renders a reply. Long-press selects text; links open in the browser; a code block has its own Copy.
class SarviMarkdown extends StatefulWidget {
  const SarviMarkdown({super.key, required this.text, this.style});
  final String text;
  final TextStyle? style;

  @override
  State<SarviMarkdown> createState() => _SarviMarkdownState();
}

class _SarviMarkdownState extends State<SarviMarkdown> {
  final _taps = <TapGestureRecognizer>[];

  void _clearTaps() {
    for (final t in _taps) {
      t.dispose();
    }
    _taps.clear();
  }

  @override
  void dispose() {
    _clearTaps();
    super.dispose();
  }

  TextSpan _spans(String text, TextStyle base) {
    final color = Wa.text(context);
    final onApp = SarviAppLinks.of(context);
    return TextSpan(
      style: base,
      children: [
        for (final s in parseInline(text))
          TextSpan(
            text: s.text,
            style: TextStyle(
              fontWeight: s.bold ? FontWeight.w700 : null,
              fontStyle: s.italic ? FontStyle.italic : null,
              fontFamily: s.code ? 'monospace' : null,
              fontSize: s.code ? (base.fontSize ?? 14) * .92 : null,
              backgroundColor: s.code ? Wa.surface2(context) : null,
              color: s.link != null || s.app != null ? Wa.accent : color,
              decoration: s.link != null || s.app != null ? TextDecoration.underline : null,
              decorationColor: Wa.accent,
            ),
            recognizer: s.link != null
                ? _tap(() => _open(s.link!))
                : s.app != null && onApp != null
                ? _tap(() => onApp(s.app!))
                : null,
          ),
      ],
    );
  }

  TapGestureRecognizer _tap(VoidCallback run) {
    final r = TapGestureRecognizer()..onTap = run;
    _taps.add(r);
    return r;
  }

  Future<void> _open(String url) async {
    final uri = Uri.tryParse(url);
    if (uri == null || !(uri.scheme == 'https' || uri.scheme == 'http')) return;
    await launchUrl(uri, mode: LaunchMode.externalApplication);
  }

  @override
  Widget build(BuildContext context) {
    _clearTaps();
    final base = (widget.style ?? Ty.body).copyWith(height: 1.5, color: Wa.text(context));
    final muted = Wa.muted(context);
    final blocks = parseMarkdown(widget.text);
    final kids = <Widget>[];
    for (final (i, b) in blocks.indexed) {
      final gap = i == 0
          ? 0.0
          : (b.kind == 'ul' || b.kind == 'ol') && (blocks[i - 1].kind == 'ul' || blocks[i - 1].kind == 'ol')
          ? 3.0
          : 8.0;
      if (gap > 0) kids.add(SizedBox(height: gap));
      kids.add(switch (b.kind) {
        'h1' || 'h2' || 'h3' => Text.rich(
          _spans(
            b.text,
            base.copyWith(
              fontSize: b.kind == 'h1'
                  ? 18
                  : b.kind == 'h2'
                  ? 16
                  : 15,
              fontWeight: FontWeight.w700,
              height: 1.4,
            ),
          ),
        ),
        'hr' => Divider(height: 8, color: Wa.border(context)),
        'code' => _CodeBlock(code: b.text),
        'draft' => switch (SarviDraftData.parse(b.text)) {
          final d? => SarviDraftCard(draft: d),
          null => const SizedBox.shrink(),
        },
        'quote' => Container(
          padding: const EdgeInsets.only(left: 10),
          decoration: BoxDecoration(
            border: Border(left: BorderSide(color: Wa.border(context), width: 3)),
          ),
          child: Text.rich(_spans(b.text, base.copyWith(color: muted))),
        ),
        'ul' || 'ol' => Padding(
          padding: EdgeInsets.only(left: 16.0 * b.indent),
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              SizedBox(
                width: b.kind == 'ol' ? 24 : 16,
                child: Text(b.kind == 'ol' ? '${b.number}.' : (b.indent == 0 ? '•' : '◦'), style: base.copyWith(color: muted)),
              ),
              Expanded(child: Text.rich(_spans(b.text, base))),
            ],
          ),
        ),
        _ => Text.rich(_spans(b.text, base)),
      });
    }
    return SelectionArea(
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: kids),
    );
  }
}

class _CodeBlock extends StatelessWidget {
  const _CodeBlock({required this.code});
  final String code;

  @override
  Widget build(BuildContext context) => Container(
    width: double.infinity,
    decoration: BoxDecoration(color: Wa.surface2(context), borderRadius: BorderRadius.circular(10)),
    child: Stack(
      children: [
        SingleChildScrollView(
          scrollDirection: Axis.horizontal,
          padding: const EdgeInsets.fromLTRB(10, 10, 40, 10),
          child: Text(
            code,
            style: Ty.small.copyWith(fontFamily: 'monospace', height: 1.5, color: Wa.text(context)),
          ),
        ),
        Positioned(
          top: 0,
          right: 0,
          child: IconButton(
            tooltip: 'Copy code',
            visualDensity: VisualDensity.compact,
            icon: Icon(Icons.copy_rounded, size: 16, color: Wa.muted(context)),
            onPressed: () => copyText(context, code),
          ),
        ),
      ],
    ),
  );
}

/// Copies [text] and says so.
Future<void> copyText(BuildContext context, String text) async {
  await Clipboard.setData(ClipboardData(text: text));
  if (context.mounted) ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Copied'), duration: Duration(seconds: 2)));
}
