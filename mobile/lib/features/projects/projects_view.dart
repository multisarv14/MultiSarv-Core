import 'dart:async';

import 'package:flutter/material.dart';
import 'package:intl/intl.dart';

import '../../app/locator.dart';
import '../../app/motion.dart';
import '../../app/theme.dart';
import '../../app/ui.dart';
import '../../core/backend.dart';
import '../../core/ist.dart';
import '../../data/project_repository.dart';
import '../../services/session_service.dart';
import '../conversation/widgets/avatar.dart';

/// Majhe projects (web `/projects`) — super admin la sagle, itaranna Module Access madhle.
class ProjectsView extends StatefulWidget {
  const ProjectsView({super.key});

  @override
  State<ProjectsView> createState() => _ProjectsViewState();
}

class _ProjectsViewState extends State<ProjectsView> with AutomaticKeepAliveClientMixin {
  final Me _me = locator<SessionService>().me;
  late final StreamSubscription<List<Project>> _sub;
  List<Project>? _projects;
  String? _error;
  String _query = '';

  @override
  bool get wantKeepAlive => true;

  @override
  void initState() {
    super.initState();
    _sub = locator<ProjectRepository>().all().listen(
      (p) {
        if (mounted) setState(() => _projects = p.where((x) => _me.canProject(x.id)).toList());
      },
      onError: (Object e) {
        if (mounted) setState(() => _error = errorText(e));
      },
    );
  }

  @override
  void dispose() {
    _sub.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    super.build(context);
    final q = _query.trim().toLowerCase();
    final list = (_projects ?? const <Project>[]).where((p) => q.isEmpty || p.name.toLowerCase().contains(q) || p.client.toLowerCase().contains(q)).toList();
    return Scaffold(
      appBar: SearchTopBar(hint: 'Search projects', onChanged: (v) => setState(() => _query = v)),
      body: _projects == null
          ? (_error != null ? EmptyState(icon: Icons.error_outline_rounded, title: "Couldn't load projects", body: _error) : const LoadingState())
          : list.isEmpty
          ? EmptyState(
              icon: Icons.folder_copy_outlined,
              title: _projects!.isEmpty ? 'No projects yet' : 'No projects match',
              body: _projects!.isEmpty ? 'No projects assigned to you yet.' : 'Try a different search.',
            )
          : ListView(
              padding: const EdgeInsets.only(bottom: Sp.xl),
              children: [
                for (var i = 0; i < list.length; i++)
                  Rise(
                    key: ValueKey(list[i].id),
                    index: i,
                    child: ProjectTile(
                      project: list[i],
                      onTap: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => ProjectDetailView(project: list[i]))),
                    ),
                  ),
              ],
            ),
    );
  }
}

/// Round project avatar (logo or first letter) — same 44px size as every other list avatar.
class ProjectMark extends StatelessWidget {
  const ProjectMark({super.key, required this.project, this.size = 40});
  final Project project;
  final double size;

  @override
  Widget build(BuildContext context) => project.id == 'multisarv'
      // DEV-000212: MultiSarv Core always shows the 4-colour ring, not the company logo.
      ? Logo(size: size)
      : ClipOval(
    child: SizedBox.square(
      dimension: size,
      child: project.logo != null ? Image.memory(project.logo!, fit: BoxFit.cover, errorBuilder: (_, _, _) => _letter()) : _letter(),
    ),
  );

  Widget _letter() => DecoratedBox(
    decoration: BoxDecoration(
      gradient: LinearGradient(colors: [project.accent, project.accent.withValues(alpha: .7)], begin: Alignment.topLeft, end: Alignment.bottomRight),
    ),
    child: Center(
      child: Text(
        project.name.isEmpty ? '?' : project.name[0].toUpperCase(),
        style: TextStyle(color: Colors.white, fontWeight: FontWeight.w600, fontSize: size * .42),
      ),
    ),
  );
}

/// THE project logo on mobile, by project id — live from [ProjectRepository.directory], so a logo changed in Projects
/// shows everywhere (Sarvi, Home, Tickets …). MultiSarv Core uses its company logo; no logo = letter on the accent.
class ProjectLogo extends StatelessWidget {
  const ProjectLogo({super.key, required this.projectId, this.name, this.size = 24});
  final String projectId;
  final String? name;
  final double size;

  @override
  Widget build(BuildContext context) => ValueListenableBuilder<Map<String, Project>>(
    valueListenable: locator<ProjectRepository>().directory,
    builder: (_, dir, _) => ProjectMark(project: _find(dir) ?? Project(id: projectId, name: name ?? projectId), size: size),
  );

  /// Sarvi id ("garageguru") vs registry id ("garage-guru"): exact id, else same id / name without dashes and spaces.
  Project? _find(Map<String, Project> dir) {
    final exact = dir[projectId];
    if (exact != null) return exact;
    String norm(String v) => v.toLowerCase().replaceAll(RegExp(r'[^a-z0-9]'), '');
    final keys = [projectId, name ?? ''].map(norm).where((k) => k.isNotEmpty).toSet();
    for (final p in dir.values) {
      if (keys.contains(norm(p.id)) || keys.contains(norm(p.name))) return p;
    }
    return null;
  }
}

class ProjectStatusPill extends StatelessWidget {
  const ProjectStatusPill(this.status, {super.key});
  final String status;

  @override
  Widget build(BuildContext context) => Tag(projectStatusLabels[status] ?? status, projectStatusColors[status] ?? Wa.accent);
}

/// List row: avatar, name, client · type, tagline, status on the right.
class ProjectTile extends StatelessWidget {
  const ProjectTile({super.key, required this.project, required this.onTap});
  final Project project;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final p = project;
    final sub = [if (p.client.isNotEmpty) p.client, if (p.type != null) projectTypeLabels[p.type]!].join(' · ');
    return AppRow(
      leading: ProjectMark(project: p),
      title: Text(p.name),
      lines: [Text(sub.isNotEmpty ? sub : (p.tagline.isNotEmpty ? p.tagline : '—')), if (sub.isNotEmpty && p.tagline.isNotEmpty) Text(p.tagline)],
      trailing: p.status != null ? ProjectStatusPill(p.status!) : null,
      onTap: onTap,
    );
  }
}

/// Project overview (web ProjectOverview) — mahiti ani team.
class ProjectDetailView extends StatelessWidget {
  const ProjectDetailView({super.key, required this.project});
  final Project project;

  String _date(String? d) {
    final v = d == null ? null : DateTime.tryParse(d);
    if (v == null) return '—';
    // Date-only values (yyyy-MM-dd) are calendar days — no zone shift; full timestamps show in IST.
    return d!.contains('T') ? istDate(v) : DateFormat('dd MMM yyyy').format(v);
  }

  @override
  Widget build(BuildContext context) {
    final p = project;
    final muted = Wa.muted(context);
    return Scaffold(
      backgroundColor: Wa.bg(context),
      appBar: subBar(context, p.name),
      body: ListView(
        padding: const EdgeInsets.all(Sp.side),
        children: [
          Row(
            children: [
              ProjectMark(project: p, size: 56),
              const SizedBox(width: Sp.md),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(p.name, style: Ty.screenTitle.copyWith(color: Wa.text(context))),
                    if (p.tagline.isNotEmpty) Text(p.tagline, style: Ty.caption.copyWith(color: muted)),
                    if (p.status != null) ...[const SizedBox(height: 6), ProjectStatusPill(p.status!)],
                  ],
                ),
              ),
            ],
          ),
          if (p.description.isNotEmpty) ...[
            const SizedBox(height: Sp.lg),
            SelectableText(p.description, style: Ty.body.copyWith(color: Wa.text(context))),
          ],
          const SizedBox(height: Sp.lg),
          _Section(
            children: [
              _Info('Client', p.client.isEmpty ? '—' : p.client),
              _Info('Type', projectTypeLabels[p.type] ?? '—'),
              _Info('Start', _date(p.startDate)),
              _Info('End', _date(p.endDate)),
              _Info('Manager', p.manager?.label ?? '—'),
            ],
          ),
          if (p.team.isNotEmpty) ...[
            const SizedBox(height: Sp.xl),
            Text('Team (${p.team.length})', style: Ty.title.copyWith(color: Wa.text(context))),
            const SizedBox(height: Sp.sm),
            _Section(
              children: [
                for (final m in p.team)
                  Padding(
                    padding: const EdgeInsets.symmetric(vertical: 6),
                    child: Row(
                      children: [
                        Avatar(name: m.label, seed: m.uid, radius: 22),
                        const SizedBox(width: Sp.md),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(m.label, style: Ty.title.copyWith(color: Wa.text(context))),
                              Text(m.email, style: Ty.caption.copyWith(color: muted)),
                            ],
                          ),
                        ),
                      ],
                    ),
                  ),
              ],
            ),
          ],
        ],
      ),
    );
  }
}

class _Section extends StatelessWidget {
  const _Section({required this.children});
  final List<Widget> children;

  @override
  Widget build(BuildContext context) => Container(
    padding: const EdgeInsets.symmetric(horizontal: Sp.md, vertical: 6),
    decoration: BoxDecoration(
      color: Wa.surface(context),
      borderRadius: BorderRadius.circular(Rad.lg),
      border: Border.all(color: Wa.border(context)),
    ),
    child: Column(children: children),
  );
}

class _Info extends StatelessWidget {
  const _Info(this.label, this.value);
  final String label;
  final String value;

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.symmetric(vertical: 8),
    child: Row(
      children: [
        SizedBox(width: 90, child: Text(label, style: Ty.caption.copyWith(color: Wa.muted(context)))),
        Expanded(child: Text(value, style: Ty.caption.copyWith(fontWeight: FontWeight.w600, color: Wa.text(context)))),
      ],
    ),
  );
}
