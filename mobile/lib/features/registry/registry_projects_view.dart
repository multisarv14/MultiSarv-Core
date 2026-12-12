import 'package:flutter/material.dart';

import '../../app/theme.dart';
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
    appBar: AppBar(backgroundColor: Wa.bg(context), title: const Text('All Projects', style: TextStyle(fontWeight: FontWeight.w800))),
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
          padding: const EdgeInsets.fromLTRB(16, 4, 16, 32),
          physics: const AlwaysScrollableScrollPhysics(),
          children: [
            RegSearch(hint: 'Search name or Firebase ID', onChanged: (v) => setState(() => _q = v)),
            const SizedBox(height: 8),
            RegFilter(
              label: 'Show',
              value: _filter,
              options: const {'all': 'All projects', 'warnings': 'With naming warnings', 'unmapped': 'Nothing mapped', 'live': 'Live in a store'},
              onChanged: (v) => setState(() => _filter = v),
            ),
            const SizedBox(height: 12),
            if (rows.isEmpty) Padding(padding: const EdgeInsets.all(32), child: Center(child: Text('No projects match', style: TextStyle(color: Wa.muted(context))))),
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
    return RegCard(
      onTap: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => RegistryProjectView(id: '${p['id']}'))),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Expanded(child: Text('${p['name']}', style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 15))),
              if (warnings.isNotEmpty) const Padding(padding: EdgeInsets.only(right: 6), child: Icon(Icons.warning_amber_rounded, size: 18, color: Colors.amber)),
              DataBadge(str(p['syncStatus']) ?? 'notAvailable'),
            ],
          ),
          Text(str(p['firebaseProjectId']) ?? 'No Firebase project linked', style: TextStyle(fontSize: 11.5, color: Wa.muted(context))),
          const SizedBox(height: 8),
          Row(children: [if ((counts['apps'] ?? 0) > 0) PlatformIcons(asMap(p['platforms'])) else const DataBadge('notAvailable')]),
          KV('Last commit', commit['date'] == null ? null : '${istAgo(commit['date'])} · ${commit['author'] ?? ''}'),
          KV('Last deploy', deploy['time'] == null ? null : istAgo(deploy['time'])),
          if (p['play'] != null || p['appStore'] != null)
            KV('Stores', [if (p['play'] != null) 'Play ${asMap(p['play'])['live'] == true ? (asMap(p['play'])['version'] ?? 'live') : 'not live'}', if (p['appStore'] != null) 'iOS ${asMap(p['appStore'])['stage'] ?? '—'}'].join(' · ')),
          if (warnings.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 6), child: Text('${warnings.first}', style: const TextStyle(fontSize: 12, color: Colors.amber))),
        ],
      ),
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
      appBar: AppBar(backgroundColor: Wa.bg(context), title: const Text('Project', style: TextStyle(fontWeight: FontWeight.w800))),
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
            padding: const EdgeInsets.fromLTRB(16, 4, 16, 32),
            physics: const AlwaysScrollableScrollPhysics(),
            children: [
              Text('${p['name']}', style: const TextStyle(fontSize: 22, fontWeight: FontWeight.w800)),
              Text(str(p['tagline']) ?? '${p['id']}', style: TextStyle(color: Wa.muted(context))),
              const SizedBox(height: 8),
              Row(children: [PlatformIcons(asMap(p['platforms'])), const SizedBox(width: 10), DataBadge(str(p['syncStatus']) ?? 'notAvailable')]),
              const SizedBox(height: 12),
              if (warnings.isNotEmpty)
                RegCard(
                  tint: Colors.amber,
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [for (final w in warnings) Padding(padding: const EdgeInsets.only(bottom: 2), child: Text('⚠ $w', style: const TextStyle(fontSize: 13)))],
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
              if (deployments.isEmpty) RegCard(child: Text('No deployments found — no hosting site is mapped, or it has no releases.', style: TextStyle(fontSize: 13, color: Wa.muted(context)))),
              for (final d in deployments.take(8))
                RegCard(
                  child: Row(
                    children: [
                      Expanded(child: Text('${istDateTime(d['at'])}\n${d['actor'] ?? ''}', style: const TextStyle(fontSize: 12.5))),
                      RegBadge('${d['type'] ?? d['status'] ?? 'release'}', d['status'] == 'FINALIZED' ? Colors.green : Colors.grey),
                    ],
                  ),
                ),
              const RegSectionLabel('Resources'),
              if (resources.isEmpty) RegCard(child: Text('Nothing mapped yet. Link resources to this project from Pending Mappings.', style: TextStyle(fontSize: 13, color: Wa.muted(context)))),
              for (final t in _order)
                if (resources.any((r) => r['type'] == t)) ...[
                  Padding(padding: const EdgeInsets.fromLTRB(4, 4, 0, 6), child: Text('${regTypeLabel[t]} · ${resources.where((r) => r['type'] == t).length}', style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 13))),
                  for (final r in resources.where((r) => r['type'] == t))
                    RegCard(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Row(
                            children: [
                              Expanded(child: Text('${r['name']}', style: const TextStyle(fontWeight: FontWeight.w600))),
                              if (asMap(r['mapping'])['mappedBy'] == 'admin') const Padding(padding: EdgeInsets.only(right: 6), child: RegBadge('Linked by admin', Colors.deepPurple)),
                              DataBadge(str(r['dataStatus'])),
                            ],
                          ),
                          if (resourceDetail(r).isNotEmpty) Text(resourceDetail(r), style: TextStyle(fontSize: 12, color: Wa.muted(context))),
                          if (str(r['statusDetail']) != null) Text('${r['statusDetail']}', style: const TextStyle(fontSize: 11.5, color: Colors.amber)),
                        ],
                      ),
                    ),
                ],
              const RegSectionLabel('Domains (expiry from RDAP)'),
              if (domains.isEmpty) RegCard(child: Text('No custom domains', style: TextStyle(fontSize: 13, color: Wa.muted(context)))),
              for (final d in domains)
                RegCard(
                  child: Row(
                    children: [
                      Expanded(child: Text('${d['domain']}\n${d['expiry'] == null ? '' : 'expires ${istDate(d['expiry'])}'}', style: const TextStyle(fontSize: 12.5))),
                      DataBadge(str(d['status'])),
                    ],
                  ),
                ),
              const RegSectionLabel('History'),
              if (acts.isEmpty) RegCard(child: Text('No activity yet', style: TextStyle(fontSize: 13, color: Wa.muted(context)))),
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
            Expanded(child: Text(istDateTime(a['at']), style: TextStyle(fontSize: 11.5, color: Wa.muted(context)))),
          ],
        ),
        const SizedBox(height: 4),
        Text('${a['title']}', style: const TextStyle(fontSize: 13)),
        Text([if (project != null) project, '${a['actor'] ?? ''}'].join(' · '), style: TextStyle(fontSize: 11.5, color: Wa.muted(context))),
      ],
    ),
  );
}
