import 'package:flutter/material.dart';

import '../../app/theme.dart';
import '../../core/backend.dart';
import '../../core/ist.dart';
import '../../data/registry_repository.dart';
import 'registry_shared.dart';

const _status = {
  'done': ('Done', Color(0xFF10B981)),
  'missing': ('Missing', Color(0xFFEF4444)),
  'na': ('Not applicable', Color(0xFF8A91A6)),
  'notChecked': ('Not checked', Color(0xFFF59E0B)),
};

/// DEV-000244: setup checklist per project (web `registry/Checklist.tsx`) — a plain list; tapping a
/// project opens its items. [canEdit] (super admin) adds hand entry.
class SetupChecklist extends StatelessWidget {
  const SetupChecklist({super.key, required this.projects, required this.canEdit, required this.reload});
  final List<Map<String, dynamic>> projects;
  final bool canEdit;
  final Future<void> Function() reload;

  @override
  Widget build(BuildContext context) => Column(
    children: [
      for (final p in projects) _project(context, p),
    ],
  );

  Widget _project(BuildContext context, Map<String, dynamic> p) {
    final items = asList(p['items']).map(asMap).toList();
    int count(String s) => items.where((i) => i['status'] == s).length;
    final na = count('na');
    return ExpansionTile(
      key: PageStorageKey('checklist-${p['id']}'),
      tilePadding: EdgeInsets.zero,
      childrenPadding: const EdgeInsets.only(left: Sp.md),
      title: Text('${p['name']}', style: Ty.title.copyWith(color: Wa.text(context))),
      subtitle: Text(
        '${count('done')} done · ${count('missing')} missing · ${count('notChecked')} not checked${na > 0 ? ' · $na not applicable' : ''}',
        style: Ty.small.copyWith(color: Wa.muted(context)),
      ),
      children: [for (final i in items) _item(context, p, i)],
    );
  }

  Widget _item(BuildContext context, Map<String, dynamic> p, Map<String, dynamic> i) {
    final s = _status[i['status']] ?? _status['notChecked']!;
    final manual = i['manual'] == null ? null : asMap(i['manual']);
    return InkWell(
      onTap: !canEdit ? null : () => i['key'] == 'chat' ? _link(context, p, i) : _edit(context, '${p['id']}', i),
      child: Padding(
        padding: const EdgeInsets.symmetric(vertical: Sp.sm),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Expanded(child: Text('${i['label']}', style: Ty.caption.copyWith(color: Wa.text(context), fontWeight: FontWeight.w600))),
                const SizedBox(width: Sp.sm),
                RegBadge(s.$1, s.$2),
                if (canEdit) Padding(padding: const EdgeInsets.only(left: Sp.sm), child: Icon(Icons.edit_outlined, size: 16, color: Wa.muted(context))),
              ],
            ),
            const SizedBox(height: 2),
            Text('${i['detail']}', style: Ty.small.copyWith(color: Wa.muted(context))),
            if (manual != null) Text('Entered by ${manual['byName']}, ${istDateTime(manual['at'])}', style: Ty.small.copyWith(color: Wa.muted(context))),
          ],
        ),
      ),
    );
  }

  /// The chat item: link an existing group, remove the link, or "Not applicable".
  Future<void> _link(BuildContext context, Map<String, dynamic> p, Map<String, dynamic> item) async {
    final current = str(p['chatId']) ?? '';
    final groups = asList(p['linkable']).map(asMap).toList();
    final choice = await showDialog<String>(
      context: context,
      builder: (ctx) {
        Widget option(String value, String label) => SimpleDialogOption(onPressed: () => Navigator.of(ctx).pop(value), child: Text(label));
        return SimpleDialog(
          title: const Text('Chat group'),
          children: [
            for (final g in groups) option('${g['id']}', '${g['name']} (${g['members']})${g['id'] == current ? ' · linked' : ''}'),
            if (current.isNotEmpty || item['manual'] != null) option('', 'No linked group'),
            option('na', 'Not applicable'),
          ],
        );
      },
    );
    if (choice == null) return;
    final id = '${p['id']}';
    try {
      final repo = RegistryRepository();
      if (choice == 'na') {
        await repo.setChecklistItem(id, 'chat', 'na', '');
      } else {
        if (item['manual'] != null) await repo.setChecklistItem(id, 'chat', '', '');
        if (choice != current) await repo.linkChatGroup(id, choice);
      }
      await reload();
    } catch (e) {
      if (context.mounted) regToast(context, errorText(e));
    }
  }

  Future<void> _edit(BuildContext context, String projectId, Map<String, dynamic> item) async {
    final manual = item['manual'] == null ? null : asMap(item['manual']);
    final entry = await showDialog<(String, String)>(context: context, builder: (_) => _EntryDialog(label: '${item['label']}', status: str(manual?['status']), note: str(manual?['note'])));
    if (entry == null) return;
    try {
      await RegistryRepository().setChecklistItem(projectId, '${item['key']}', entry.$1, entry.$2);
      await reload();
    } catch (e) {
      if (context.mounted) regToast(context, errorText(e));
    }
  }
}

/// Returns (status, note); status "" removes the hand entry.
class _EntryDialog extends StatefulWidget {
  const _EntryDialog({required this.label, this.status, this.note});
  final String label;
  final String? status;
  final String? note;

  @override
  State<_EntryDialog> createState() => _EntryDialogState();
}

class _EntryDialogState extends State<_EntryDialog> {
  late String _value = widget.status ?? 'done';
  late final _note = TextEditingController(text: widget.note);

  @override
  void dispose() {
    _note.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => AlertDialog(
    title: Text(widget.label),
    scrollable: true,
    content: Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        const Text('Enter by hand what Core cannot read. It does not replace a Done found automatically, except “Not applicable”.'),
        const SizedBox(height: Sp.md),
        RegFilter(
          label: 'Status',
          value: _value,
          options: {'done': 'Done', 'missing': 'Missing', 'na': 'Not applicable', if (widget.status != null) '': 'Remove hand entry'},
          onChanged: (v) => setState(() => _value = v),
        ),
        if (_value.isNotEmpty)
          TextField(
            controller: _note,
            maxLength: 300,
            onChanged: (_) => setState(() {}),
            decoration: InputDecoration(labelText: _value == 'done' ? 'What is it? (required)' : 'Note (optional)'),
          ),
      ],
    ),
    actions: [
      TextButton(onPressed: () => Navigator.of(context).pop(), child: const Text('Cancel')),
      FilledButton(
        onPressed: _value == 'done' && _note.text.trim().isEmpty ? null : () => Navigator.of(context).pop((_value, _note.text.trim())),
        child: const Text('Save'),
      ),
    ],
  );
}
