import 'package:flutter/material.dart';

import '../../app/filter_button.dart';
import '../../app/theme.dart';
import '../../app/ui.dart';
import '../../core/ist.dart';
import '../../data/registry_repository.dart';
import 'registry_shared.dart';

/// Registry Report (web `/registry/report`) — read-only grids per provider as cards. Shows only what
/// the registry already stored; nothing is fetched from the providers here.
class RegistryReportView extends StatefulWidget {
  const RegistryReportView({super.key});

  @override
  State<RegistryReportView> createState() => _RegistryReportViewState();
}

/// One row of a grid: `cells` in column order (label → text, null = no data).
class _Row {
  _Row({required this.id, required this.title, required this.projectId, required this.mapping, required this.cells, this.missing = const [], this.missingProviders = const [], this.unmapped = 0, this.naming = 0});
  final String id;
  final String title;
  final String? projectId;

  /// mapped / pending / ignored.
  final String mapping;
  final List<(String key, String label, String? text)> cells;

  /// Cell keys that are empty or wrong.
  final List<String> missing;
  final List<String> missingProviders;
  final int unmapped;
  final int naming;
}

const _tabs = {'overview': 'Overview', 'gcp': 'Google Cloud & Firebase', 'github': 'GitHub', 'play': 'Google Play', 'asc': 'App Store Connect'};

class _RegistryReportViewState extends State<RegistryReportView> {
  final _repo = RegistryRepository();
  String _tab = 'overview';
  String _q = '';
  String _project = '';
  String _filter = '';

  Future<List<Map<String, dynamic>>> _projectsAndResources() async {
    final r = await Future.wait([_repo.resources(), _repo.projects()]);
    return r;
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    backgroundColor: Wa.bg(context),
    appBar: subBar(context, 'Registry Report'),
    body: RegLoader<List<Map<String, dynamic>>>(
      load: _projectsAndResources,
      builder: (context, data, reload) {
        final res = data[0];
        final all = asList(res['resources']).map(asMap).toList();
        final projRows = asList(data[1]['projects']).map(asMap).toList();
        final mism = asList(res['mismatches']).map(asMap).toList();
        final ascConnected = asMap(res['integrations'])['asc'] == 'connected';
        final overview = _tab == 'overview';
        final (rows, synced) = _grid(_tab, all, projRows, mism);
        final s = _q.trim().toLowerCase();
        bool issue(_Row r) => overview ? r.missing.isNotEmpty || r.unmapped > 0 || r.naming > 0 : r.mapping == 'pending' || r.missing.isNotEmpty;
        final shown = rows.where((r) {
          if (_project.isNotEmpty && (_project == 'none' ? r.projectId != null : (r.projectId != _project && !(overview && r.id == _project)))) return false;
          if (overview) {
            if (_filter == 'issues' && !issue(r)) return false;
            if (_filter == 'clean' && issue(r)) return false;
          } else if (_filter.isNotEmpty && r.mapping != _filter) {
            return false;
          }
          return s.isEmpty || r.cells.any((c) => (c.$3 ?? '').toLowerCase().contains(s));
        }).toList();
        final tiles = overview
            ? [('Core projects', rows.length), ('With issues', rows.where(issue).length), ('Missing cloud / repo / Play', rows.where((r) => r.missing.isNotEmpty).length), ('Unmapped (suggested)', rows.fold<int>(0, (n, r) => n + r.unmapped)), ('Naming mismatches', rows.where((r) => r.naming > 0).length)]
            : [('Total', rows.length), ('Mapped', rows.where((r) => r.mapping == 'mapped').length), ('Pending', rows.where((r) => r.mapping == 'pending').length), ('Ignored', rows.where((r) => r.mapping == 'ignored').length), ('Missing data', rows.where((r) => r.missing.isNotEmpty).length)];
        return ListView(
          padding: const EdgeInsets.fromLTRB(Sp.side, Sp.sm, Sp.side, Sp.xl),
          physics: const AlwaysScrollableScrollPhysics(),
          children: [
            Text('What each provider returned, what is mapped to a Core project and what is missing. Read-only.', style: Ty.caption.copyWith(color: Wa.muted(context))),
            const SizedBox(height: Sp.md),
            RegFilter(
              label: 'Report',
              value: _tab,
              options: _tabs,
              onChanged: (v) => setState(() {
                _tab = v;
                _filter = '';
                _project = '';
              }),
            ),
            const SizedBox(height: 10),
            if (_tab == 'asc' && !ascConnected)
              RegCard(child: Text('App Store Connect is not connected yet. Once it is connected under Integrations, its apps will show here.', style: TextStyle(color: Wa.muted(context))))
            else ...[
              Wrap(
                spacing: 8,
                runSpacing: 8,
                children: [for (final t in tiles) _Tile(t.$1, t.$2)],
              ),
              const SizedBox(height: 12),
              RegSearch(hint: 'Search this report', onChanged: (v) => setState(() => _q = v)),
              const SizedBox(height: 8),
              // ONE Filter button at the far right: Core project and issues / mapping.
              FilterButton(
                count: (_project.isNotEmpty ? 1 : 0) + (_filter.isNotEmpty ? 1 : 0),
                onTap: () => showFilterPanel(
                  context,
                  count: () => (_project.isNotEmpty ? 1 : 0) + (_filter.isNotEmpty ? 1 : 0),
                  onClear: () => setState(() {
                    _project = '';
                    _filter = '';
                  }),
                  children: (ctx, rebuild) => [
                    RegFilter(
                      label: 'Core project',
                      value: _project,
                      options: {'': 'All Core projects', if (!overview) 'none': 'Not mapped to a project', for (final p in projRows) '${p['id']}': '${p['name']}'},
                      onChanged: (v) { setState(() => _project = v); rebuild(); },
                    ),
                    RegFilter(
                      label: overview ? 'Issues' : 'Mapping',
                      value: _filter,
                      options: overview ? const {'': 'All projects', 'issues': 'With issues', 'clean': 'No issues'} : const {'': 'Mapped, pending, ignored', 'mapped': 'Mapped', 'pending': 'Pending', 'ignored': 'Ignored'},
                      onChanged: (v) { setState(() => _filter = v); rebuild(); },
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 6),
              Text('Last synced: ${synced == null ? 'never' : istDateTime(synced)}', style: Ty.small.copyWith(color: Wa.muted(context))),
              if (overview) Padding(padding: const EdgeInsets.only(top: 4), child: Text('Unmapped = suggested resources waiting for this project. Missing = no cloud project, no repo, or an Android app without a Play listing.', style: Ty.small.copyWith(color: Wa.muted(context)))),
              const SizedBox(height: Sp.md),
              if (shown.isEmpty) const EmptyState(icon: Icons.table_chart_outlined, title: 'Nothing to show — no rows match, or the provider has not returned data yet.'),
              for (final r in shown) _card(context, r, overview),
            ],
          ],
        );
      },
    ),
  );

  Widget _card(BuildContext context, _Row r, bool overview) {
    final tint = r.missing.isNotEmpty ? Colors.red : (r.mapping == 'pending' || (overview && (r.unmapped > 0 || r.naming > 0)) ? Colors.amber : null);
    return RegCard(
      tint: tint,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Expanded(child: Text(r.title, style: Ty.title.copyWith(color: Wa.text(context)))),
              if (!overview) RegBadge(r.mapping == 'pending' ? 'Pending' : (r.mapping == 'mapped' ? 'Mapped' : 'Ignored'), r.mapping == 'mapped' ? Colors.green : (r.mapping == 'pending' ? Colors.amber : Colors.grey)),
            ],
          ),
          for (final c in r.cells) KV(c.$2, c.$3, missing: r.missing.contains(c.$1)),
          if (!overview && r.mapping == 'pending') Padding(padding: const EdgeInsets.only(top: 6), child: Text('Fix in Pending Mappings', style: Ty.small.copyWith(fontWeight: FontWeight.w600, color: Wa.accent))),
        ],
      ),
    );
  }

  /// Port of web `buildGrid` — same columns, same "missing" rules.
  (List<_Row>, String?) _grid(String tab, List<Map<String, dynamic>> all, List<Map<String, dynamic>> projectRows, List<Map<String, dynamic>> mismatches) {
    final names = {for (final p in projectRows) '${p['id']}': '${p['name']}'};
    String mapOf(Map<String, dynamic> r) {
      final st = '${asMap(r['mapping'])['status']}';
      return st == 'mapped' ? 'mapped' : (st == 'ignored' ? 'ignored' : 'pending');
    }

    String? pid(Map<String, dynamic> r) => str(asMap(r['mapping'])['projectId']);
    String pname(Map<String, dynamic> r) => pid(r) == null ? 'Unmapped' : (names[pid(r)] ?? pid(r)!);
    List<Map<String, dynamic>> of(String t) => all.where((r) => r['type'] == t).toList();
    String? latest(Iterable<Object?> xs) => (xs.whereType<String>().toList()..sort()).lastOrNull;
    Map<String, dynamic> meta(Map<String, dynamic> r) => asMap(r['metadata']);
    String? join(Iterable<String?> xs) {
      final j = xs.whereType<String>().where((x) => x.isNotEmpty).join('; ');
      return j.isEmpty ? null : j;
    }

    if (tab == 'gcp') {
      final cloud = of('gcpProject');
      return (
        [
          for (final r in cloud)
            () {
              final m = meta(r);
              final cid = str(m['projectId']) ?? '';
              final kids = all.where((k) => k['parent'] == cid).toList();
              final apps = kids.where((k) => k['type'] == 'firebaseApp').toList();
              int count(String p) => apps.where((a) => asMap(a['metadata'])['platform'] == p).length;
              final billing = m['billingEnabled'] as bool?;
              final fns = m['functions'];
              return _Row(
                id: '${r['id']}',
                title: pname(r),
                projectId: pid(r),
                mapping: mapOf(r),
                missing: [if (billing == null) 'billing', if (fns is! List) 'functions'],
                cells: [
                  ('name', 'Cloud project', '${r['name']}'),
                  ('id', 'Project ID', cid),
                  ('billing', 'Billing', billing == null ? null : (billing ? 'On' : 'Off')),
                  ('functions', 'Functions', fns is List ? '${fns.length}' : null),
                  ('apps', 'Apps', 'Web ${count('web')} · Android ${count('android')} · iOS ${count('ios')}'),
                  ('sites', 'Hosting', join(kids.where((k) => k['type'] == 'hostingSite').map((s) => '${s['name']}${str(meta(s)['defaultUrl']) == null ? '' : ' (${meta(s)['defaultUrl']})'}'))),
                  ('dbs', 'Databases', join(kids.where((k) => k['type'] == 'database').map((d) => '${meta(d)['kind']}${str(meta(d)['location']) == null ? '' : ' · ${meta(d)['location']}'}'))),
                  ('domains', 'Domains', join(kids.where((k) => k['type'] == 'domain').map((d) => '${d['name']}'))),
                ],
              );
            }(),
        ],
        latest(cloud.map((r) => r['lastFetchedAt'])),
      );
    }
    if (tab == 'github') {
      final repos = of('repo');
      return (
        [
          for (final r in repos)
            () {
              final m = meta(r);
              final c = asMap(m['lastCommit']);
              final run = asMap(m['lastRun']);
              final prs = m['openPrs'];
              final ci = run.isEmpty ? null : '${run['conclusion'] ?? run['status']}';
              return _Row(
                id: '${r['id']}',
                title: str(m['fullName']) ?? '${r['name']}',
                projectId: pid(r),
                mapping: mapOf(r),
                missing: [if (c.isEmpty) 'commitAt', if (c.isEmpty) 'author', if (prs == null) 'prs', if (r['dataStatus'] != 'verified') 'repo'],
                cells: [
                  ('visibility', 'Visibility', str(m['visibility'])),
                  ('branch', 'Default branch', str(m['defaultBranch'])),
                  ('commitAt', 'Last commit', c['date'] == null ? null : istDateTime(c['date'])),
                  ('author', 'Author', str(c['author'])),
                  ('prs', 'Open PRs', prs == null ? null : '$prs'),
                  ('ci', 'CI', ci ?? 'No runs'),
                  ('project', 'Core project', pname(r)),
                ],
              );
            }(),
        ],
        latest(repos.map((r) => r['lastFetchedAt'])),
      );
    }
    if (tab == 'play') {
      final apps = of('playApp');
      return (
        [
          for (final r in apps)
            () {
              final m = meta(r);
              final tracks = asList(m['tracks']).map(asMap);
              final rel = [
                for (final t in tracks)
                  for (final x in asList(t['releases']).map(asMap)) '${t['track']}: ${x['name'] ?? asList(x['versionCodes']).join(',')}${str(x['status']) == null ? '' : ' (${x['status']})'}',
              ];
              final live = m['live'] == true;
              final ds = '${r['dataStatus']}';
              final state = live ? 'Live' : (ds == 'notPublished' ? 'Not published' : (ds == 'verified' ? 'Not live' : ds));
              return _Row(
                id: '${r['id']}',
                title: str(m['packageName']) ?? '${r['externalId']}',
                projectId: pid(r),
                mapping: mapOf(r),
                missing: [if (ds != 'verified' && ds != 'notPublished') 'state'],
                cells: [('name', 'App name', '${r['name']}'), ('track', 'Track & version', join(rel)), ('state', 'State', state), ('project', 'Core project', pname(r))],
              );
            }(),
        ],
        latest(apps.map((r) => r['lastFetchedAt'])),
      );
    }
    if (tab == 'asc') {
      final apps = of('iosApp');
      return (
        [
          for (final r in apps)
            _Row(
              id: '${r['id']}',
              title: str(meta(r)['bundleId']) ?? '${r['externalId']}',
              projectId: pid(r),
              mapping: mapOf(r),
              missing: [if (r['dataStatus'] != 'verified') 'stage'],
              cells: [('name', 'App name', '${r['name']}'), ('version', 'Version', str(meta(r)['version'])), ('stage', 'Stage', str(meta(r)['stage'])), ('project', 'Core project', pname(r))],
            ),
        ],
        latest(apps.map((r) => r['lastFetchedAt'])),
      );
    }
    // Overview — one row per Core project.
    final rows = <_Row>[
      for (final p in projectRows)
        () {
          final id = '${p['id']}';
          final mine = all.where((r) => asMap(r['mapping'])['status'] == 'mapped' && pid(r) == id).toList();
          final cloud = mine.where((r) => r['type'] == 'gcpProject').toList();
          final repos = mine.where((r) => r['type'] == 'repo').toList();
          int appCount(String pl) => mine.where((r) => r['type'] == 'firebaseApp' && meta(r)['platform'] == pl).length;
          final hasAndroid = appCount('android') > 0;
          final unmapped = all.where((r) => asMap(r['mapping'])['status'] == 'suggested' && asMap(r['mapping'])['suggested'] == id).length;
          final naming = mismatches.where((m) => '${m['projectId']}' == id).expand((m) => asList(m['issues'])).length;
          final play = asMap(p['play']);
          final noPlay = hasAndroid && p['play'] == null;
          final gaps = [if (cloud.isEmpty) 'Cloud project', if (repos.isEmpty) 'GitHub repo', if (noPlay) 'Google Play'];
          final commit = asMap(p['lastCommit']);
          final deploy = asMap(p['lastDeploy']);
          return _Row(
            id: id,
            title: '${p['name']}',
            projectId: id,
            mapping: 'mapped',
            unmapped: unmapped,
            naming: naming,
            missing: [if (cloud.isEmpty) 'cloud', if (repos.isEmpty) 'repo', if (noPlay) 'play'],
            missingProviders: [if (cloud.isEmpty) 'gcp', if (repos.isEmpty) 'github', if (noPlay) 'play'],
            cells: [
              ('cloud', 'Cloud project', join(cloud.map((c) => str(meta(c)['projectId']) ?? '${c['name']}'))),
              ('repo', 'GitHub repo', join(repos.map((r) => str(meta(r)['fullName']) ?? '${r['name']}'))),
              ('apps', 'Apps', 'Web ${appCount('web')} · Android ${appCount('android')} · iOS ${appCount('ios')}'),
              ('play', 'Google Play', p['play'] == null ? null : (play['live'] == true ? 'Live${str(play['version']) == null ? '' : ' ${play['version']}'}' : 'Not live')),
              ('commit', 'Last commit', commit['date'] == null ? null : istDateTime(commit['date'])),
              ('deploy', 'Last deploy', deploy['time'] == null ? null : istDateTime(deploy['time'])),
              ('unmapped', 'Unmapped', '$unmapped'),
              ('naming', 'Naming issues', '$naming'),
              ('missingTxt', 'Missing', join(gaps)),
            ],
          );
        }(),
    ];
    return (rows, latest(all.where((r) => r['provider'] != 'rdap').map((r) => r['lastFetchedAt'])));
  }
}

class _Tile extends StatelessWidget {
  const _Tile(this.label, this.value);
  final String label;
  final int value;

  @override
  Widget build(BuildContext context) => Container(
    width: 104,
    padding: const EdgeInsets.all(Sp.md),
    decoration: BoxDecoration(color: Wa.surface(context), borderRadius: BorderRadius.circular(Rad.md), border: Border.all(color: Wa.border(context))),
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [Text('$value', style: Ty.screenTitle.copyWith(color: Wa.text(context))), Text(label, style: Ty.small.copyWith(color: Wa.muted(context)))],
    ),
  );
}
