import 'dart:async';

import 'package:flutter/material.dart';

import '../../app/filter_button.dart';
import '../../app/theme.dart';
import '../../app/ui.dart';
import '../../core/backend.dart';
import '../../core/ist.dart';
import '../../data/registry_repository.dart';
import 'registry_projects_view.dart';
import 'registry_shared.dart';

const _types = ['commit', 'pullRequest', 'actionsRun', 'deploy', 'storeRelease', 'mapping', 'integration', 'sync', 'error'];

/// History (web `/registry/history`) — provider + system activity, newest first, with filters.
/// "Load more" pages back in time using the oldest row's time as the cursor.
class RegistryHistoryView extends StatefulWidget {
  const RegistryHistoryView({super.key});

  @override
  State<RegistryHistoryView> createState() => _RegistryHistoryViewState();
}

class _RegistryHistoryViewState extends State<RegistryHistoryView> {
  final _repo = RegistryRepository();
  final _f = <String, String>{};
  List<Map<String, dynamic>> _projects = const [];
  final _rows = <Map<String, dynamic>>[];
  String? _cursor;
  bool _more = false;
  bool _loading = true;
  String? _error;
  Timer? _debounce;

  @override
  void initState() {
    super.initState();
    _repo.projects().then((d) {
      if (mounted) setState(() => _projects = asList(d['projects']).map(asMap).toList());
    }).catchError((_) {});
    _load(reset: true);
  }

  @override
  void dispose() {
    _debounce?.cancel();
    super.dispose();
  }

  Future<void> _load({required bool reset}) async {
    setState(() {
      _loading = true;
      _error = null;
      if (reset) {
        _rows.clear();
        _cursor = null;
      }
    });
    try {
      final d = await _repo.history({..._f, if (!reset && _cursor != null) 'before': _cursor!});
      final rows = asList(d['rows']).map(asMap).toList();
      if (!mounted) return;
      setState(() {
        _rows.addAll(rows);
        // Server returns at most 200 rows from the 500 newest it scanned: continue from the last shown row, or from the last scanned.
        final full = rows.length >= 200;
        _more = full || d['more'] == true;
        _cursor = full ? str(rows.last['at']) : str(d['last']);
        if (rows.isEmpty && !full && d['more'] != true) _more = false;
      });
    } catch (e) {
      if (mounted) setState(() => _error = errorText(e));
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  void _set(String k, String v) {
    _f[k] = v;
    if (v.isEmpty) _f.remove(k);
    _load(reset: true);
  }

  Future<void> _pickDate(String k) async {
    final now = DateTime.now();
    final d = await showDatePicker(context: context, initialDate: now, firstDate: DateTime(2020), lastDate: now.add(const Duration(days: 1)));
    if (d != null) _set(k, istDay(d));
  }

  @override
  Widget build(BuildContext context) {
    final names = {for (final p in _projects) '${p['id']}': '${p['name']}'};
    return Scaffold(
      backgroundColor: Wa.bg(context),
      appBar: subBar(context, 'History'),
      body: RefreshIndicator(
        onRefresh: () => _load(reset: true),
        child: ListView(
          padding: const EdgeInsets.fromLTRB(Sp.side, Sp.sm, Sp.side, Sp.xl),
          physics: const AlwaysScrollableScrollPhysics(),
          children: [
            Text('Commits, CI runs, deployments, store releases, mapping and integration changes — newest first. Times are in IST.', style: Ty.caption.copyWith(color: Wa.muted(context))),
            const SizedBox(height: Sp.md),
            // ONE Filter button at the far right; the panel holds project, type, source, provider, actor and dates.
            FilterButton(
              count: _f.length,
              onTap: () => showFilterPanel(
                context,
                count: () => _f.length,
                onClear: () {
                  _f.clear();
                  _load(reset: true);
                },
                children: (ctx, rebuild) => [
                  RegFilter(label: 'Project', value: _f['projectId'] ?? '', options: {'': 'All projects', for (final e in names.entries) e.key: e.value}, onChanged: (v) { _set('projectId', v); rebuild(); }),
                  RegFilter(label: 'Type', value: _f['type'] ?? '', options: {'': 'All types', for (final t in _types) t: t}, onChanged: (v) { _set('type', v); rebuild(); }),
                  RegFilter(label: 'Source', value: _f['source'] ?? '', options: const {'': 'Any source', 'provider': 'Provider', 'system': 'System'}, onChanged: (v) { _set('source', v); rebuild(); }),
                  RegFilter(label: 'Provider', value: _f['provider'] ?? '', options: {'': 'All providers', for (final p in ['gcp', 'github', 'play', 'asc']) p: regProviderLabel[p]!}, onChanged: (v) { _set('provider', v); rebuild(); }),
                  TextFormField(
                    initialValue: _f['actor'] ?? '',
                    decoration: const InputDecoration(labelText: 'Actor'),
                    onChanged: (v) {
                      _debounce?.cancel();
                      _debounce = Timer(const Duration(milliseconds: 500), () {
                        _set('actor', v.trim());
                        rebuild();
                      });
                    },
                  ),
                  Row(
                    children: [
                      Expanded(child: OutlinedButton.icon(onPressed: () async { await _pickDate('from'); rebuild(); }, icon: const Icon(Icons.event_rounded, size: 18), label: Text(_f['from'] == null ? 'From date' : 'From ${_f['from']}'))),
                      const SizedBox(width: 8),
                      Expanded(child: OutlinedButton.icon(onPressed: () async { await _pickDate('to'); rebuild(); }, icon: const Icon(Icons.event_rounded, size: 18), label: Text(_f['to'] == null ? 'To date' : 'To ${_f['to']}'))),
                    ],
                  ),
                ],
              ),
            ),
            const SizedBox(height: 12),
            if (_error != null) ErrorCard(title: "Couldn't load history", message: _error, onRetry: () => _load(reset: true)),
            if (_rows.isEmpty && !_loading && _error == null) const EmptyState(icon: Icons.history_rounded, title: 'No activity for these filters'),
            for (final a in _rows) ActivityTile(a, project: str(a['projectId']) == null ? null : (names['${a['projectId']}'] ?? '${a['projectId']}')),
            if (_loading) const LoadingState(),
            if (!_loading && _more) Center(child: OutlinedButton(onPressed: () => _load(reset: false), child: const Text('Load more'))),
          ],
        ),
      ),
    );
  }
}
