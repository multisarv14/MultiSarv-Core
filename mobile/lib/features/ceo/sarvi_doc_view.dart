import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart' show Clipboard, ClipboardData;
import 'package:path_provider/path_provider.dart';
import 'package:share_plus/share_plus.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../app/theme.dart';
import '../../app/ui.dart';
import '../../data/ceo_repository.dart';
import 'sarvi_markdown.dart';

/// DEV-000265 (gap 6): a document or page Sarvi made, opened from its link in a chat, as Claude opens a Doc.
/// A document reads here (markdown); a page opens on the web (this app has no web view), and both can be copied or
/// shared as a file.
class SarviDocView extends StatefulWidget {
  const SarviDocView({super.key, required this.repo, required this.id});
  final CeoRepository repo;
  final String id;

  @override
  State<SarviDocView> createState() => _SarviDocViewState();
}

class _SarviDocViewState extends State<SarviDocView> {
  SarviDoc? _doc;
  String? _error;

  @override
  void initState() {
    super.initState();
    widget.repo.doc(widget.id).then(
      (d) {
        if (mounted) setState(() => _doc = d);
      },
      onError: (Object _) {
        if (mounted) setState(() => _error = 'Could not open this document. Try again.');
      },
    );
  }

  Future<void> _copy() async {
    final d = _doc;
    if (d == null) return;
    await Clipboard.setData(ClipboardData(text: d.body));
    if (mounted) ScaffoldMessenger.maybeOf(context)?.showSnackBar(const SnackBar(content: Text('Copied')));
  }

  Future<void> _share() async {
    final d = _doc;
    if (d == null) return;
    final name = d.title.replaceAll(RegExp(r'[^\w.\- ()]+'), '_').trim();
    final file = File('${(await getTemporaryDirectory()).path}/${name.isEmpty ? 'document' : name}.${d.page ? 'html' : 'md'}');
    await file.writeAsString(d.body);
    await SharePlus.instance.share(ShareParams(files: [XFile(file.path, mimeType: d.page ? 'text/html' : 'text/markdown')]));
  }

  @override
  Widget build(BuildContext context) {
    final d = _doc;
    return Scaffold(
      backgroundColor: Wa.bg(context),
      appBar: AppBar(
        title: Text(d?.title ?? 'Document', maxLines: 1, overflow: TextOverflow.ellipsis),
        actions: [
          if (d != null) IconButton(tooltip: 'Copy', icon: const Icon(Icons.copy_rounded), onPressed: _copy),
          if (d != null) IconButton(tooltip: 'Share', icon: const Icon(Icons.ios_share_rounded), onPressed: _share),
        ],
      ),
      body: SafeArea(
        child: _error != null
            ? Center(child: Padding(padding: const EdgeInsets.all(Sp.side), child: Text(_error!, textAlign: TextAlign.center)))
            : d == null
            ? const LoadingState()
            : d.page
            ? Center(
                child: Padding(
                  padding: const EdgeInsets.all(Sp.side),
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Icon(Icons.public_rounded, size: 40, color: Wa.accent),
                      const SizedBox(height: Sp.sm),
                      const Text('This page opens in Core on the web.', textAlign: TextAlign.center),
                      const SizedBox(height: Sp.md),
                      FilledButton.icon(
                        icon: const Icon(Icons.open_in_new_rounded),
                        label: const Text('Open page'),
                        onPressed: () => launchUrl(Uri.parse('https://core.multisarv.com/ceo?doc=${d.id}'), mode: LaunchMode.externalApplication),
                      ),
                    ],
                  ),
                ),
              )
            : ListView(padding: const EdgeInsets.all(Sp.side), children: [SarviMarkdown(text: d.body)]),
      ),
    );
  }
}
