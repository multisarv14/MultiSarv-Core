import 'package:flutter/material.dart';

import '../../app/locator.dart';
import '../../app/theme.dart';
import '../../app/ui.dart';
import '../../core/backend.dart';
import '../../core/ist.dart';
import '../../data/registry_repository.dart';
import '../../services/session_service.dart';
import 'registry_checklist.dart';
import 'registry_history_view.dart';
import 'registry_integrations_view.dart';
import 'registry_pending_view.dart';
import 'registry_projects_view.dart';
import 'registry_report_view.dart';
import 'registry_shared.dart';

void _go(BuildContext c, Widget w) => Navigator.of(c).push(MaterialPageRoute(builder: (_) => w));

/// Project Registry (web `/registry`) — overview counts, integration status and the five pages.
/// Opened from Profile for super admin or anyone with Module Access "projectRegistry: view".
class RegistryHomeView extends StatelessWidget {
  const RegistryHomeView({super.key});

  @override
  Widget build(BuildContext context) {
    final repo = RegistryRepository();
    return Scaffold(
      backgroundColor: Wa.bg(context),
      appBar: subBar(context, 'Project Registry'),
      body: RegLoader<Map<String, dynamic>>(
        // The checklist fails on its own: its error is shown in its section, the rest of the page stays.
        load: () async {
          final overview = repo.overview();
          final checklist = repo.checklist().catchError((Object e) => <String, dynamic>{'error': errorText(e)});
          return {...await overview, 'checklist': await checklist};
        },
        builder: (context, data, reload) {
          final checklist = asMap(data['checklist']);
          final c = asMap(data['counts']);
          final ints = asList(data['integrations']).map(asMap).toList();
          final none = ints.isNotEmpty && ints.every((i) => i['status'] == 'notConnected');
          Widget stat(String label, String key, IconData icon, VoidCallback onTap, {Color? tone}) => _Stat(label: label, value: '${c[key] ?? 0}', icon: icon, tone: tone, onTap: onTap);
          return ListView(
            padding: const EdgeInsets.fromLTRB(Sp.side, Sp.sm, Sp.side, Sp.xl),
            physics: const AlwaysScrollableScrollPhysics(),
            children: [
              Text('Live technical picture of every Core project — read from Google Cloud, Firebase, GitHub and the stores. Last sync: ${istDateTime(data['lastSync'])}', style: Ty.caption.copyWith(color: Wa.muted(context))),
              const SizedBox(height: Sp.md),
              if (none)
                RegCard(
                  tint: Colors.amber,
                  onTap: () => _go(context, const RegistryIntegrationsView()),
                  child: Text('No integration is connected yet, so nothing is shown as verified. Tap to connect Google Cloud and GitHub →', style: Ty.caption.copyWith(color: Wa.text(context))),
                ),
              const RegSectionLabel('Setup checklist'),
              if (str(checklist['error']) != null)
                Text('${checklist['error']}', style: Ty.caption.copyWith(color: Colors.red))
              else
                SetupChecklist(projects: asList(checklist['projects']).map(asMap).toList(), canEdit: locator<SessionService>().me.superAdmin, reload: reload),
              const SizedBox(height: Sp.md),
              GridView.count(
                crossAxisCount: 2,
                shrinkWrap: true,
                physics: const NeverScrollableScrollPhysics(),
                mainAxisSpacing: Sp.sm,
                crossAxisSpacing: Sp.sm,
                childAspectRatio: 2.1,
                children: [
                  stat('Core projects', 'coreProjects', Icons.folder_copy_outlined, () => _go(context, const RegistryProjectsView())),
                  stat('Cloud projects', 'cloudProjects', Icons.cloud_outlined, () => _go(context, const RegistryPendingView(type: 'gcpProject', status: 'all')), tone: Colors.blue),
                  stat('GitHub repos', 'repos', Icons.account_tree_outlined, () => _go(context, const RegistryPendingView(type: 'repo', status: 'all')), tone: Colors.deepPurple),
                  stat('Web apps', 'webApps', Icons.language_rounded, () => _go(context, const RegistryPendingView(type: 'firebaseApp', status: 'all')), tone: Colors.blue),
                  stat('Android apps', 'androidApps', Icons.android_rounded, () => _go(context, const RegistryPendingView(type: 'firebaseApp', status: 'all')), tone: Colors.green),
                  stat('iOS apps', 'iosApps', Icons.phone_iphone_rounded, () => _go(context, const RegistryPendingView(type: 'firebaseApp', status: 'all'))),
                  stat('Live store apps', 'liveStoreApps', Icons.storefront_outlined, () => _go(context, const RegistryProjectsView(filter: 'live')), tone: Colors.green),
                  stat('Pending mappings', 'pendingMappings', Icons.link_off_rounded, () => _go(context, const RegistryPendingView()), tone: Colors.amber),
                  stat('Naming mismatches', 'namingMismatches', Icons.warning_amber_rounded, () => _go(context, const RegistryPendingView(tab: 'mismatch')), tone: Colors.amber),
                  stat('Inactive repos (30 d)', 'inactiveRepos', Icons.timer_off_outlined, () => _go(context, const RegistryPendingView(type: 'repo', status: 'all')), tone: Colors.amber),
                  stat('Failed syncs (7 d)', 'failedSyncs', Icons.cancel_outlined, () => _go(context, const RegistryIntegrationsView()), tone: Colors.red),
                  stat('Integration errors', 'integrationErrors', Icons.power_off_outlined, () => _go(context, const RegistryIntegrationsView()), tone: Colors.red),
                  stat('Domains expiring (30 d)', 'expiringDomains', Icons.public_rounded, () => _go(context, const RegistryProjectsView()), tone: Colors.red),
                ],
              ),
              const RegSectionLabel('Pages'),
              RegCard(
                child: Column(
                  children: [
                    _Nav(Icons.folder_copy_outlined, 'Projects', () => _go(context, const RegistryProjectsView())),
                    _Nav(Icons.link_rounded, 'Pending Mappings', () => _go(context, const RegistryPendingView())),
                    _Nav(Icons.table_chart_outlined, 'Report', () => _go(context, const RegistryReportView())),
                    _Nav(Icons.power_outlined, 'Integrations', () => _go(context, const RegistryIntegrationsView())),
                    _Nav(Icons.history_rounded, 'History', () => _go(context, const RegistryHistoryView())),
                  ],
                ),
              ),
              const RegSectionLabel('Integrations'),
              for (final i in ints)
                RegCard(
                  onTap: () => _go(context, const RegistryIntegrationsView()),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        children: [
                          Expanded(child: Text(regProviderLabel['${i['provider']}'] ?? '${i['provider']}', style: Ty.title.copyWith(color: Wa.text(context)))),
                          IntegrationBadge('${i['status']}'),
                        ],
                      ),
                      const SizedBox(height: 4),
                      Text('Last success ${istAgo(i['lastSuccessAt'])}', style: Ty.small.copyWith(color: Wa.muted(context))),
                      if (str(i['lastError']) != null) Padding(padding: const EdgeInsets.only(top: 4), child: Text('${i['lastError']}', maxLines: 2, overflow: TextOverflow.ellipsis, style: Ty.small.copyWith(color: Colors.red))),
                    ],
                  ),
                ),
            ],
          );
        },
      ),
    );
  }
}

class _Stat extends StatelessWidget {
  const _Stat({required this.label, required this.value, required this.icon, required this.onTap, this.tone});
  final String label;
  final String value;
  final IconData icon;
  final Color? tone;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final c = tone ?? Wa.accent;
    return Material(
      color: Wa.surface(context),
      borderRadius: BorderRadius.circular(Rad.lg),
      child: InkWell(
        borderRadius: BorderRadius.circular(Rad.lg),
        onTap: onTap,
        child: Container(
          padding: const EdgeInsets.symmetric(horizontal: Sp.md, vertical: Sp.sm),
          decoration: BoxDecoration(borderRadius: BorderRadius.circular(Rad.lg), border: Border.all(color: Wa.border(context))),
          child: Row(
            children: [
              Icon(icon, color: c, size: 22),
              const SizedBox(width: Sp.md),
              Expanded(
                child: Column(
                  mainAxisAlignment: MainAxisAlignment.center,
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(value, style: Ty.screenTitle.copyWith(color: Wa.text(context))),
                    Text(label, maxLines: 1, overflow: TextOverflow.ellipsis, style: Ty.small.copyWith(color: Wa.muted(context))),
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _Nav extends StatelessWidget {
  const _Nav(this.icon, this.title, this.onTap);
  final IconData icon;
  final String title;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) => ListTile(
    contentPadding: EdgeInsets.zero,
    leading: Icon(icon, color: Wa.accent),
    title: Text(title, style: Ty.title.copyWith(color: Wa.text(context))),
    trailing: Icon(Icons.chevron_right_rounded, color: Wa.muted(context)),
    onTap: onTap,
  );
}
