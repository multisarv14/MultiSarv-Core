import 'package:flutter/material.dart';

import '../../app/filter_button.dart';
import '../../app/theme.dart';
import '../../app/ui.dart';
import '../conversation/widgets/avatar.dart';
import '../../core/ist.dart';
import '../../data/registry_repository.dart';
import 'registry_shared.dart';

/// All Projects (web `/registry/projects`) — every Core project with its mapped cloud / code / store data.
class RegistryProjectsView extends StatefulWidget {
  const RegistryProjectsView({super.key, this.filter = 'all'});
  final String filter;

  @override
  State<RegistryProjectsView> createState() => _RegistryProjectsViewState();
}

class _RegistryProjectsViewState extends State<RegistryProjectsView> {
  final _repo = RegistryRepository();
  String _q = '';
  late String _filter = widget.filter;

  @override
  Widget build(BuildContext context) => Scaffold(
    backgroundColor: Wa.bg(context),
    appBar: subBar(context, 'All Projects'),
    body: RegLoader<Map<String, dynamic>>(
      load: _repo.projects,
      builder: (context, data, reload) {
        final s = _q.trim().toLowerCase();
        final rows = asList(data['projects']).map(asMap).where((p) {
          final counts = asMap(p['counts']);
          final matchQ = s.isEmpty || '${p['name']}'.toLowerCase().contains(s) || '${p['id']}'.contains(s) || '${p['firebaseProjectId'] ?? ''}'.contains(s);
          final ok = switch (_filter) {
            'warnings' => asList(p['warnings']).isNotEmpty,
            'unmapped' => (counts['cloud'] ?? 0) == 0 && (counts['repos'] ?? 0) == 0,
            'live' => asMap(p['play'])['live'] == true || asMap(p['appStore'])['stage'] == 'Live',
            _ => true,
          };
          return matchQ && ok;
        }).toList();
        return ListView(
          padding: const EdgeInsets.only(bottom: Sp.xl),
          physics: const AlwaysScrollableScrollPhysics(),
          children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(Sp.side, Sp.sm, Sp.side, 0),
              child: RegSearch(hint: 'Search name or Firebase ID', onChanged: (v) => setState(() => _q = v)),
            ),
            Padding(
              padding: const EdgeInsets.fromLTRB(Sp.side, Sp.sm, Sp.side, Sp.md),
              // ONE Filter button at the far right.
              child: FilterButton(
                count: _filter != 'all' ? 1 : 0,
                onTap: () => showFilterPanel(
                  context,
                  count: () => _filter != 'all' ? 1 : 0,
                  onClear: () => setState(() => _filter = 'all'),
                  children: (ctx, rebuild) => [
                    RegFilter(
                      label: 'Show',
                      value: _filter,
                      options: const {'all': 'All projects', 'warnings': 'With naming warnings', 'unmapped': 'Nothing mapped', 'live': 'Live in a store'},
                      onChanged: (v) { setState(() => _filter = v); rebuild(); },
                    ),
                  ],
                ),
              ),
            ),
            if (rows.isEmpty) const EmptyState(icon: Icons.folder_off_outlined, title: 'No projects match'),
            for (final p in rows) _ProjectCard(p),
          ],
        );
      },
    ),
  );
}

class _ProjectCard extends StatelessWidget {
  const _ProjectCard(this.p);
  final Map<String, dynamic> p;

  @override
  Widget build(BuildContext context) {
    final warnings = asList(p['warnings']);
    final commit = asMap(p['lastCommit']);
    final deploy = asMap(p['lastDeploy']);
    final counts = asMap(p['counts']);
    final name = '${p['name']}';
    final stores = [
      if (p['play'] != null) 'Play ${asMap(p['play'])['live'] == true ? (asMap(p['play'])['version'] ?? 'live') : 'not live'}',
      if (p['appStore'] != null) 'iOS ${asMap(p['appStore'])['stage'] ?? '—'}',
    ].join(' · ');
    final activity = [
      if (commit['date'] != null) 'Commit ${istAgo(commit['date'])}',
      if (deploy['time'] != null) 'Deploy ${istAgo(deploy['time'])}',
      if (stores.isNotEmpty) stores,
    ].join(' · ');
    return AppRow(
      onTap: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => RegistryProjectView(id: '${p['id']}'))),
      leading: Avatar(name: name, seed: '${p['id']}', radius: 20),
      title: Text(name),
      lines: [
        Text(str(p['firebaseProjectId']) ?? 'No Firebase project linked'),
        if (warnings.isNotEmpty) Text('${warnings.first}', style: const TextStyle(color: Colors.amber)) else Text(activity.isEmpty ? 'No activity yet' : activity),
      ],
      trailing: (counts['apps'] ?? 0) > 0 ? PlatformIcons(asMap(p['platforms'])) : null,
      trailingBottom: DataBadge(str(p['syncStatus']) ?? 'notAvailable'),
    );
  }
}

/// One project, 360° (web `/registry/projects/:id`).
class RegistryProjectView extends StatelessWidget {
  const RegistryProjectView({super.key, required this.id});
  final String id;

  static const _order = ['gcpProject', 'firebaseApp', 'hostingSite', 'database', 'repo', 'playApp', 'iosApp', 'domain'];

  @override
  Widget build(BuildContext context) {
    final repo = RegistryRepository();
    return Scaffold(
      backgroundColor: Wa.bg(context),
      appBar: subBar(context, 'Project'),
      body: RegLoader<Map<String, dynamic>>(
        load: () => repo.project(id),
        builder: (context, data, reload) {
          final p = asMap(data['project']);
          final resources = asList(data['resources']).map(asMap).toList();
          final deployments = asList(data['deployments']).map(asMap).toList();
          final domains = asList(data['domains']).map(asMap).toList();
          final acts = asList(data['activities']).map(asMap).toList();
          final warnings = asList(p['warnings']);
          final commit = asMap(p['lastCommit']);
          final deploy = asMap(p['lastDeploy']);
          final play = asMap(p['play']);
          final dbs = asList(p['databases']).map(asMap).toList();
          return ListView(
            padding: const EdgeInsets.fromLTRB(Sp.side, Sp.sm, Sp.side, Sp.xl),
            physics: const AlwaysScrollableScrollPhysics(),
            children: [
              Row(
                children: [
                  Avatar(name: '${p['name']}', seed: '${p['id']}', radius: 22),
                  const SizedBox(width: Sp.md),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text('${p['name']}', style: Ty.screenTitle.copyWith(color: Wa.text(context))),
                        Text(str(p['tagline']) ?? '${p['id']}', style: Ty.caption.copyWith(color: Wa.muted(context))),
                      ],
                    ),
                  ),
                ],
              ),
              const SizedBox(height: Sp.md),
              Row(children: [PlatformIcons(asMap(p['platforms'])), const SizedBox(width: Sp.md), DataBadge(str(p['syncStatus']) ?? 'notAvailable')]),
              const SizedBox(height: Sp.md),
              if (warnings.isNotEmpty)
                RegCard(
                  tint: Colors.amber,
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [for (final w in warnings) Padding(padding: const EdgeInsets.only(bottom: 2), child: Text('⚠ $w', style: Ty.caption.copyWith(color: Wa.text(context))))],
                  ),
                ),
              RegCard(
                child: Column(
                  children: [
                    KV('Firebase project', str(p['firebaseProjectId'])),
                    KV('Last commit', commit['date'] == null ? null : '${istDateTime(commit['date'])} · ${commit['author'] ?? ''}'),
                    KV('Last deploy', deploy['time'] == null ? null : '${istDateTime(deploy['time'])} · ${deploy['site'] ?? ''}'),
                    KV('Google Play', play.isEmpty ? null : (play['live'] == true ? 'Live ${play['version'] ?? ''}'.trim() : 'Not live')),
                    KV('App Store', str(asMap(p['appStore'])['stage'])),
                    KV('Databases', dbs.isEmpty ? null : dbs.map((d) => '${d['kind']} (${d['name']})').join(', ')),
                  ],
                ),
              ),
              const RegSectionLabel('Recent deployments (Firebase Hosting)'),
              if (deployments.isEmpty) RegCard(child: Text('No deployments found — no hosting site is mapped, or it has no releases.', style: Ty.caption.copyWith(color: Wa.muted(context)))),
              for (final d in deployments.take(8))
                RegCard(
                  child: Row(
                    children: [
                      Expanded(child: Text('${istDateTime(d['at'])}\n${d['actor'] ?? ''}', style: Ty.caption.copyWith(color: Wa.text(context)))),
                      RegBadge('${d['type'] ?? d['status'] ?? 'release'}', d['status'] == 'FINALIZED' ? Colors.green : Colors.grey),
                    ],
                  ),
                ),
              const RegSectionLabel('Resources'),
              if (resources.isEmpty) RegCard(child: Text('Nothing mapped yet. Link resources to this project from Pending Mappings.', style: Ty.caption.copyWith(color: Wa.muted(context)))),
              for (final t in _order)
                if (resources.any((r) => r['type'] == t)) ...[
                  Padding(padding: const EdgeInsets.fromLTRB(0, Sp.xs, 0, Sp.sm), child: Text('${regTypeLabel[t]} · ${resources.where((r) => r['type'] == t).length}', style: Ty.caption.copyWith(fontWeight: FontWeight.w700, color: Wa.text(context)))),
                  for (final r in resources.where((r) => r['type'] == t))
                    RegCard(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Row(
                            children: [
                              Expanded(child: Text('${r['name']}', style: Ty.title.copyWith(color: Wa.text(context)))),
                              if (asMap(r['mapping'])['mappedBy'] == 'admin') const Padding(padding: EdgeInsets.only(right: 6), child: RegBadge('Linked by admin', Colors.deepPurple)),
                              DataBadge(str(r['dataStatus'])),
                            ],
                          ),
                          if (resourceDetail(r).isNotEmpty) Text(resourceDetail(r), style: Ty.small.copyWith(color: Wa.muted(context))),
                          if (str(r['statusDetail']) != null) Text('${r['statusDetail']}', style: Ty.small.copyWith(color: Colors.amber)),
                        ],
                      ),
                    ),
                ],
              const RegSectionLabel('Domains (expiry from RDAP)'),
              if (domains.isEmpty) RegCard(child: Text('No custom domains', style: Ty.caption.copyWith(color: Wa.muted(context)))),
              for (final d in domains)
                RegCard(
                  child: Row(
                    children: [
                      Expanded(child: Text('${d['domain']}\n${d['expiry'] == null ? '' : 'expires ${istDate(d['expiry'])}'}', style: Ty.caption.copyWith(color: Wa.text(context)))),
                      DataBadge(str(d['status'])),
                    ],
                  ),
                ),
              const RegSectionLabel('History'),
              if (acts.isEmpty) RegCard(child: Text('No activity yet', style: Ty.caption.copyWith(color: Wa.muted(context)))),
              for (final a in acts) ActivityTile(a),
            ],
          );
        },
      ),
    );
  }
}

/// One history row — used by the project page and the History page.
class ActivityTile extends StatelessWidget {
  const ActivityTile(this.a, {super.key, this.project});
  final Map<String, dynamic> a;

  /// Project name (History page only).
  final String? project;

  @override
  Widget build(BuildContext context) => RegCard(
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Row(
          children: [
            RegBadge('${a['type']}', a['source'] == 'system' ? Colors.deepPurple : (a['type'] == 'error' ? Colors.red : Colors.grey)),
            const SizedBox(width: 8),
            Expanded(child: Text(istDateTime(a['at']), style: Ty.small.copyWith(color: Wa.muted(context)))),
          ],
        ),
        const SizedBox(height: 4),
        Text('${a['title']}', style: Ty.caption.copyWith(color: Wa.text(context))),
        Text([if (project != null) project, '${a['actor'] ?? ''}'].join(' · '), style: Ty.small.copyWith(color: Wa.muted(context))),
      ],
    ),
  );
}
