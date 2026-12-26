import 'package:flutter/material.dart';

import '../../app/theme.dart';
import '../../data/ceo_repository.dart';

/// Changed files of a Sarvi task. Web `CeoChanges.tsx` sarkhech.
///  - [live] (Sarvi is working): file + lines added / removed, last edit.
///  - review: real diff per file; "Keep" marks it checked, "Discard file" puts it back to the live version.
class ChangesCard extends StatefulWidget {
  const ChangesCard({super.key, required this.changes, required this.live, this.onDiscard, this.summary});
  final List<CeoChange> changes;
  final bool live;

  /// DEV-000252: plain-language "What changed" of a finished run (null = the changed areas are listed).
  final String? summary;

  /// null = discarding not possible (only in review, status `preview`).
  final void Function(String path)? onDiscard;

  @override
  State<ChangesCard> createState() => _ChangesCardState();
}

class _ChangesCardState extends State<ChangesCard> {
  String? _open;
  final _kept = <String>{};
  // DEV-000252: the file list starts collapsed.
  bool _show = false;

  static String _areas(List<CeoChange> rows) {
    final count = <String, int>{};
    for (final c in rows) {
      final area = c.path.startsWith('mobile/')
          ? 'Mobile app'
          : RegExp(r'(^|/)functions/').hasMatch(c.path)
          ? 'Server'
          : RegExp(r'^(src|web)/').hasMatch(c.path)
          ? 'Website'
          : 'Other';
      count[area] = (count[area] ?? 0) + 1;
    }
    return count.entries.map((e) => '${e.key} (${e.value} files)').join(', ');
  }

  @override
  Widget build(BuildContext context) {
    // Live: rows from the agent's edits. Review: only the real diff.
    final rows = widget.changes.where((c) => widget.live || c.isFinal).toList();
    if (rows.isEmpty) return const SizedBox.shrink();
    final add = rows.fold<int>(0, (n, c) => n + c.add);
    final del = rows.fold<int>(0, (n, c) => n + c.del);
    return Container(
      margin: const EdgeInsets.only(bottom: 16),
      decoration: BoxDecoration(
        color: Wa.surface(context),
        borderRadius: BorderRadius.circular(Rad.lg),
        border: Border.all(color: Wa.border(context)),
      ),
      clipBehavior: Clip.antiAlias,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          if (!widget.live)
            Padding(
              padding: const EdgeInsets.fromLTRB(12, 10, 12, 8),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Text('What changed', style: Ty.title),
                  const SizedBox(height: 4),
                  Text(widget.summary ?? _areas(rows), style: Ty.small),
                ],
              ),
            ),
          InkWell(
            onTap: () => setState(() => _show = !_show),
            child: Padding(
              padding: const EdgeInsets.fromLTRB(12, 10, 12, 10),
              child: Row(
                children: [
                  Icon(_show ? Icons.expand_more : Icons.chevron_right, size: 18),
                  const SizedBox(width: 8),
                  Expanded(
                    child: Text(
                      widget.live ? 'Files Sarvi is changing' : 'Changed files',
                      style: Ty.title,
                    ),
                  ),
                  Text('${rows.length} files · +$add −$del', style: Ty.caption.copyWith(color: Wa.muted(context))),
                ],
              ),
            ),
          ),
          if (_show && widget.live)
            Padding(
              padding: const EdgeInsets.fromLTRB(12, 0, 12, 8),
              child: Text('Last edit shown. The full diff appears when Sarvi finishes.', style: Ty.caption.copyWith(color: Wa.muted(context))),
            ),
          for (final c in _show ? rows : const <CeoChange>[]) ...[
            Divider(height: 1, color: Wa.border(context)),
            InkWell(
              onTap: () => setState(() => _open = _open == c.path ? null : c.path),
              child: Padding(
                padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 14),
                child: Row(
                  children: [
                    Icon(_open == c.path ? Icons.expand_more : Icons.chevron_right, size: 18, color: Wa.muted(context)),
                    const SizedBox(width: 6),
                    Expanded(child: Text(c.path, style: Ty.caption.copyWith(fontFamily: 'monospace'), overflow: TextOverflow.ellipsis)),
                    const SizedBox(width: 8),
                    Text(_label(c.status), style: Ty.small.copyWith(fontWeight: FontWeight.w600, color: _color(c.status))),
                    const SizedBox(width: 8),
                    Text('+${c.add}', style: Ty.caption.copyWith(fontFamily: 'monospace', color: Colors.green)),
                    const SizedBox(width: 4),
                    Text('−${c.del}', style: Ty.caption.copyWith(fontFamily: 'monospace', color: Colors.red)),
                  ],
                ),
              ),
            ),
            if (_open == c.path) ...[
              _Patch(patch: c.patch),
              if (!widget.live)
                Padding(
                  padding: const EdgeInsets.fromLTRB(12, 6, 12, 10),
                  child: Wrap(
                    spacing: 8,
                    children: [
                      OutlinedButton.icon(
                        onPressed: () => setState(() => _kept.contains(c.path) ? _kept.remove(c.path) : _kept.add(c.path)),
                        icon: Icon(_kept.contains(c.path) ? Icons.check_circle : Icons.check, size: 16),
                        label: Text(_kept.contains(c.path) ? 'Kept' : 'Keep'),
                      ),
                      if (widget.onDiscard != null)
                        TextButton.icon(onPressed: () => widget.onDiscard!(c.path), icon: const Icon(Icons.undo, size: 16), label: const Text('Discard file')),
                    ],
                  ),
                ),
            ],
          ],
        ],
      ),
    );
  }

  static String _label(String s) => switch (s) {
    'added' => 'New',
    'deleted' => 'Deleted',
    _ => 'Changed',
  };

  static Color _color(String s) => switch (s) {
    'added' => Colors.green,
    'deleted' => Colors.red,
    _ => Colors.blueGrey,
  };
}

/// Colored unified diff: green = added, red = removed, blue = `@@` header. Scrolls sideways for long lines.
class _Patch extends StatelessWidget {
  const _Patch({required this.patch});
  final String patch;

  @override
  Widget build(BuildContext context) {
    if (patch.trim().isEmpty) {
      return Padding(padding: const EdgeInsets.fromLTRB(12, 0, 12, 8), child: Text('No text diff to show.', style: Ty.caption.copyWith(color: Wa.muted(context))));
    }
    return Container(
      width: double.infinity,
      constraints: const BoxConstraints(maxHeight: 320),
      color: Wa.surface2(context),
      child: SingleChildScrollView(
        child: SingleChildScrollView(
          scrollDirection: Axis.horizontal,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              for (final l in patch.split('\n'))
                Container(
                  constraints: const BoxConstraints(minWidth: 320),
                  color: l.startsWith('+') ? Colors.green.withValues(alpha: .15) : (l.startsWith('-') ? Colors.red.withValues(alpha: .15) : null),
                  padding: const EdgeInsets.symmetric(horizontal: 12),
                  child: Text(
                    l.isEmpty ? ' ' : l,
                    style: Ty.small.copyWith(
                      fontFamily: 'monospace',
                      height: 1.5,
                      color: l.startsWith('@@') ? Colors.lightBlue : Wa.text(context),
                    ),
                  ),
                ),
            ],
          ),
        ),
      ),
    );
  }
}
