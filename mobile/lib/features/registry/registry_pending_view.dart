import 'package:flutter/material.dart';

import '../../app/locator.dart';
import '../../app/theme.dart';
import '../../core/backend.dart';
import '../../data/registry_repository.dart';
import '../../services/session_service.dart';
import 'registry_shared.dart';

const _mapColor = {'mapped': Colors.green, 'suggested': Colors.blue, 'pending': Colors.amber, 'ignored': Colors.grey};

/// Pending Mappings (web `/registry/pending`) — resources not tied to a Core project, plus naming mismatches.
/// Accept / Link / Ignore / Unlink are super admin only (same as web; the server checks too).
class RegistryPendingView extends StatefulWidget {
  const RegistryPendingView({super.key, this.tab = 'pending', this.type = '', this.status = 'open'});
  final String tab;
  final String type;
  final String status;

  @override
  State<RegistryPendingView> createState() => _RegistryPendingViewState();
}

class _RegistryPendingViewState extends State<RegistryPendingView> {
  final _repo = RegistryRepository();
  final bool _canEdit = locator<SessionService>().me.superAdmin;
  late String _tab = widget.tab;
  late String _type = widget.type;
  late String _status = widget.status;
  String _q = '';
  String? _busy;

  Future<void> _act(Map<String, dynamic> r, String action, Future<void> Function() reload, {String? projectId}) async {
    setState(() => _busy = '${r['id']}');
    try {
      await _repo.map('${r['id']}', action, projectId: projectId);
      if (mounted) regToast(context, action == 'ignore' ? 'Ignored' : (action == 'unlink' ? 'Unlinked' : 'Linked'));
      await reload();
    } catch (e) {
      if (mounted) regToast(context, errorText(e));
    } finally {
      if (mounted) setState(() => _busy = null);
    }
  }

  Future<void> _link(Map<String, dynamic> r, List<Map<String, dynamic>> projects, Future<void> Function() reload) async {
    final pid = await showDialog<String>(
      context: context,
      builder: (ctx) => SimpleDialog(
        title: Text('Link ${r['name']}'),
        children: [
          const Padding(padding: EdgeInsets.fromLTRB(24, 0, 24, 8), child: Text('Pick the Core project this resource belongs to. Apps and sites inside a cloud project follow it automatically.', style: TextStyle(fontSize: 12.5))),
          for (final p in projects) SimpleDialogOption(onPressed: () => Navigator.pop(ctx, '${p['id']}'), child: Text('${p['name']}')),
        ],
      ),
    );
    if (pid != null) await _act(r, 'link', reload, projectId: pid);
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    backgroundColor: Wa.bg(context),
    appBar: AppBar(backgroundColor: Wa.bg(context), title: const Text('Pending Mappings', style: TextStyle(fontWeight: FontWeight.w800))),
    body: RegLoader<Map<String, dynamic>>(
      load: _repo.resources,
      builder: (context, data, reload) {
        final projects = asList(data['projects']).map(asMap).toList();
        final names = {for (final p in projects) '${p['id']}': '${p['name']}'};
        final all = asList(data['resources']).map(asMap).where((r) => r['provider'] != 'rdap').toList();
        final mism = asList(data['mismatches']).map(asMap).toList();
        String ms(Map<String, dynamic> r) => '${asMap(r['mapping'])['status']}';
        final open = all.where((r) => ms(r) == 'pending' || ms(r) == 'suggested').length;
        final s = _q.trim().toLowerCase();
        final rows =
            all.where((r) {
              if (_type.isNotEmpty && r['type'] != _type) return false;
              final st = ms(r);
              if (!(_status == 'all' || (_status == 'open' ? st == 'pending' || st == 'suggested' : st == _status))) return false;
              return s.isEmpty || '${r['name']}'.toLowerCase().contains(s) || '${r['externalId']}'.toLowerCase().contains(s);
            }).toList()..sort((a, b) {
              final c = '${a['type']}'.compareTo('${b['type']}');
              return c != 0 ? c : '${a['name']}'.compareTo('${b['name']}');
            });
        return ListView(
          padding: const EdgeInsets.fromLTRB(16, 4, 16, 32),
          physics: const AlwaysScrollableScrollPhysics(),
          children: [
            Text('Cloud projects, apps, repos and domains not tied to a Core project yet. Admin links are never changed by automatic mapping.', style: TextStyle(fontSize: 12.5, color: Wa.muted(context))),
            const SizedBox(height: 10),
            SegmentedButton<String>(
              showSelectedIcon: false,
              segments: [ButtonSegment(value: 'pending', label: Text('Resources ($open)')), ButtonSegment(value: 'mismatch', label: Text('Naming mismatches (${mism.length})'))],
              selected: {_tab},
              onSelectionChanged: (v) => setState(() => _tab = v.first),
            ),
            const SizedBox(height: 12),
            if (_tab == 'mismatch') ...[
              if (mism.isEmpty) Padding(padding: const EdgeInsets.all(32), child: Center(child: Text('No naming mismatches', style: TextStyle(color: Wa.muted(context))))),
              for (final m in mism)
                RegCard(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [Text('${m['name']}', style: const TextStyle(fontWeight: FontWeight.w700)), for (final i in asList(m['issues'])) Padding(padding: const EdgeInsets.only(top: 4), child: Text('⚠ $i', style: const TextStyle(fontSize: 13, color: Colors.amber)))],
                  ),
                ),
            ] else ...[
              RegSearch(hint: 'Search name or ID', onChanged: (v) => setState(() => _q = v)),
              const SizedBox(height: 8),
              RegFilter(label: 'Type', value: _type, options: {'': 'All types', ...regTypeLabel}, onChanged: (v) => setState(() => _type = v)),
              const SizedBox(height: 8),
              RegFilter(
                label: 'Status',
                value: _status,
                options: const {'open': 'Pending + suggested', 'suggested': 'Suggested', 'mapped': 'Mapped', 'ignored': 'Ignored', 'all': 'All'},
                onChanged: (v) => setState(() => _status = v),
              ),
              const SizedBox(height: 12),
              if (rows.isEmpty) Padding(padding: const EdgeInsets.all(32), child: Center(child: Text('Nothing pending — every resource found is mapped or ignored.', textAlign: TextAlign.center, style: TextStyle(color: Wa.muted(context))))),
              for (final r in rows) _row(context, r, names, projects, reload),
            ],
          ],
        );
      },
    ),
  );

  Widget _row(BuildContext context, Map<String, dynamic> r, Map<String, String> names, List<Map<String, dynamic>> projects, Future<void> Function() reload) {
    final m = asMap(r['mapping']);
    final st = '${m['status']}';
    final label = switch (st) {
      'mapped' => '→ ${names['${m['projectId']}'] ?? m['projectId']}',
      'suggested' => 'Suggested: ${names['${m['suggested']}'] ?? m['suggested']}',
      _ => st,
    };
    final busy = _busy == '${r['id']}';
    return RegCard(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text('${r['name']}', style: const TextStyle(fontWeight: FontWeight.w700)),
          Text('${regTypeLabel['${r['type']}'] ?? r['type']} · ${regProviderLabel['${r['provider']}'] ?? r['provider']}${str(r['parent']) == null ? '' : ' · ${r['parent']}'}', style: TextStyle(fontSize: 11.5, color: Wa.muted(context))),
          const SizedBox(height: 6),
          Wrap(spacing: 6, runSpacing: 4, children: [RegBadge(label, _mapColor[st] ?? Colors.grey), DataBadge(str(r['dataStatus']))]),
          if (str(m['reason']) != null) Padding(padding: const EdgeInsets.only(top: 4), child: Text('${m['reason']}', style: TextStyle(fontSize: 11.5, color: Wa.muted(context)))),
          if (_canEdit)
            Padding(
              padding: const EdgeInsets.only(top: 8),
              child: busy
                  ? const SizedBox(height: 28, width: 28, child: CircularProgressIndicator(strokeWidth: 2))
                  : Wrap(
                      spacing: 8,
                      children: [
                        if (st == 'suggested') FilledButton.tonal(onPressed: () => _act(r, 'accept', reload), child: const Text('Accept')),
                        OutlinedButton(onPressed: () => _link(r, projects, reload), child: Text(st == 'mapped' ? 'Change' : 'Link')),
                        if (st == 'mapped' || st == 'ignored') TextButton(onPressed: () => _act(r, 'unlink', reload), child: const Text('Unlink')) else TextButton(onPressed: () => _act(r, 'ignore', reload), child: const Text('Ignore')),
                      ],
                    ),
            ),
        ],
      ),
    );
  }
}
