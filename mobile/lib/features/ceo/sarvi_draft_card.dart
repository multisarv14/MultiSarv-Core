import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart' show Clipboard, ClipboardData;
import 'package:url_launcher/url_launcher.dart';

import '../../app/theme.dart';

/// DEV-000265 (gap 9): a draft Sarvi wrote (`sarvi-draft` fence, one JSON line).
class SarviDraftData {
  const SarviDraftData({required this.kind, required this.to, required this.subject, required this.body});
  final String kind; // email | whatsapp | sms | message
  final String to;
  final String subject;
  final String body;

  static SarviDraftData? parse(String json) {
    try {
      final m = jsonDecode(json);
      if (m is! Map || m['body'] is! String || (m['body'] as String).isEmpty) return null;
      final k = m['kind'];
      return SarviDraftData(
        kind: k == 'email' || k == 'whatsapp' || k == 'sms' ? k as String : 'message',
        to: m['to'] is String ? m['to'] as String : '',
        subject: m['subject'] is String ? m['subject'] as String : '',
        body: m['body'] as String,
      );
    } catch (_) {
      return null;
    }
  }
}

/// The address that opens the owner's own app with the draft filled in (nothing is sent from Core).
Uri? draftUri(SarviDraftData d, String body) {
  final digits = d.to.replaceAll(RegExp(r'\D'), '');
  return switch (d.kind) {
    'email' => Uri.parse(
      'mailto:${d.to.split(RegExp(r'[,;\s]+')).where((x) => x.isNotEmpty).map(Uri.encodeComponent).join(',')}'
      '?${d.subject.isEmpty ? '' : 'subject=${Uri.encodeComponent(d.subject)}&'}body=${Uri.encodeComponent(body)}',
    ),
    'whatsapp' => Uri.parse('https://wa.me/${digits.isEmpty ? '' : (digits.length == 10 ? '91$digits' : digits)}?text=${Uri.encodeComponent(body)}'),
    'sms' => Uri.parse('sms:$digits?body=${Uri.encodeComponent(body)}'),
    _ => null,
  };
}

/// DEV-000265 (gap 9): a draft card, as Claude shows a draft to send: who, subject, the message (editable), Copy, and
/// "Open in Mail / WhatsApp / Messages", which fills the owner's app. The owner sends it there.
class SarviDraftCard extends StatefulWidget {
  const SarviDraftCard({super.key, required this.draft});
  final SarviDraftData draft;

  @override
  State<SarviDraftCard> createState() => _SarviDraftCardState();
}

class _SarviDraftCardState extends State<SarviDraftCard> {
  late final _body = TextEditingController(text: widget.draft.body);

  @override
  void dispose() {
    _body.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final d = widget.draft;
    final muted = Wa.muted(context);
    final (icon, label, open) = switch (d.kind) {
      'email' => (Icons.mail_outline_rounded, 'Email draft', 'Open in Mail'),
      'whatsapp' => (Icons.chat_outlined, 'WhatsApp draft', 'Open in WhatsApp'),
      'sms' => (Icons.sms_outlined, 'Text message draft', 'Open in Messages'),
      _ => (Icons.edit_note_rounded, 'Message draft', ''),
    };
    final small = Ty.caption.copyWith(color: muted);
    return Container(
      padding: const EdgeInsets.all(Sp.md),
      decoration: BoxDecoration(
        border: Border.all(color: Wa.border(context)),
        borderRadius: BorderRadius.circular(12),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(children: [Icon(icon, size: 18, color: Wa.accent), const SizedBox(width: 6), Text(label, style: Ty.title.copyWith(color: Wa.text(context)))]),
          const SizedBox(height: 6),
          Text('To: ${d.to.isEmpty ? 'add when you send' : d.to}', style: small),
          if (d.subject.isNotEmpty) Text('Subject: ${d.subject}', style: small),
          const SizedBox(height: Sp.sm),
          TextField(
            controller: _body,
            minLines: 3,
            maxLines: 14,
            style: Ty.body.copyWith(color: Wa.text(context), height: 1.4),
            decoration: const InputDecoration(border: OutlineInputBorder(), isDense: true),
          ),
          const SizedBox(height: 6),
          Text('Nothing is sent until you send it from your app.', style: small),
          const SizedBox(height: 6),
          Wrap(
            alignment: WrapAlignment.end,
            spacing: Sp.sm,
            children: [
              OutlinedButton.icon(
                icon: const Icon(Icons.copy_rounded, size: 18),
                label: const Text('Copy'),
                onPressed: () async {
                  await Clipboard.setData(ClipboardData(text: d.kind == 'email' && d.subject.isNotEmpty ? '${d.subject}\n\n${_body.text}' : _body.text));
                  if (context.mounted) ScaffoldMessenger.maybeOf(context)?.showSnackBar(const SnackBar(content: Text('Copied')));
                },
              ),
              if (open.isNotEmpty)
                FilledButton.icon(
                  icon: const Icon(Icons.send_rounded, size: 18),
                  label: Text(open),
                  onPressed: () {
                    final uri = draftUri(d, _body.text);
                    if (uri != null) launchUrl(uri, mode: LaunchMode.externalApplication);
                  },
                ),
            ],
          ),
        ],
      ),
    );
  }
}
