import 'package:flutter/material.dart';

import '../../app/locator.dart';
import '../../app/motion.dart';
import '../../app/theme.dart';
import '../../core/backend.dart';
import '../../services/session_service.dart';
import '../../data/ceo_repository.dart';
import '../../data/registry_repository.dart';
import '../../data/ticket_repository.dart';
import '../ceo/ceo_view.dart';
import '../ceo/usage_panel.dart';
import '../registry/registry_integrations_view.dart';

/// Home: Open / Working / Waiting for you / Review / Live / Hold counts of Dev tickets. A tap opens the Dev list filtered to that status.
class StatusCards extends StatelessWidget {
  const StatusCards({super.key, required this.tickets});

  /// null = still loading.
  final List<Ticket>? tickets;

  /// DEV-000222: the same buttons and the same rule as the Tickets list (`TicketPick`: t.tab in pick.tabs), so a Home
  /// number always equals the Tickets number for the same button (Dev tickets, all projects).
  static const _shown = [TicketPick.open, TicketPick.working, TicketPick.waiting, TicketPick.pending, TicketPick.live, TicketPick.hold];

  /// DEV-000252: two even rows of three.
  @override
  Widget build(BuildContext context) => Padding(
    padding: Sp.pageH,
    child: Column(children: [_line(context, 0), const SizedBox(height: Sp.sm), _line(context, 3)]),
  );

  Widget _line(BuildContext context, int from) => IntrinsicHeight(
    child: Row(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        for (var i = from; i < from + 3; i++) ...[
          if (i > from) const SizedBox(width: Sp.sm),
          Expanded(
            child: Rise(
              index: i,
              child: Pressable(
                onTap: () {
                  devStatusRequest.value = _shown[i].tabs.first.name;
                  homeTab.value = tabTickets;
                },
                child: Container(
                  padding: const EdgeInsets.symmetric(horizontal: Sp.sm, vertical: Sp.md),
                  decoration: BoxDecoration(color: Wa.surface2(context), borderRadius: BorderRadius.circular(Rad.md)),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      FittedBox(
                        fit: BoxFit.scaleDown,
                        alignment: Alignment.centerLeft,
                        child: Text(
                          tickets == null ? '—' : '${tickets!.where((t) => _shown[i].tabs.contains(t.tab)).length}',
                          style: Ty.hero.copyWith(fontSize: 26, color: _shown[i].color),
                        ),
                      ),
                      const SizedBox(height: 2),
                      FittedBox(
                        fit: BoxFit.scaleDown,
                        alignment: Alignment.centerLeft,
                        child: Text(_shown[i].label, maxLines: 1, style: Ty.small.copyWith(color: Wa.muted(context))),
                      ),
                    ],
                  ),
                ),
              ),
            ),
          ),
        ],
      ],
    ),
  );
}

/// Ticket number + a short title from a Sarvi command ("Dev ticket DEV-000168: Safe deploy…"). Never the whole description.
({String? number, String title}) taskLabel(CeoTask t) {
  final first = t.command.split('\n').first.trim();
  final m = RegExp(r'^Dev ticket\s+(DEV-\d+):\s*(.*)$', caseSensitive: false).firstMatch(first);
  final title = (m?.group(2) ?? first).trim();
  return (number: t.ticketId ?? m?.group(1), title: title.length > 60 ? '${title.substring(0, 57)}…' : (title.isEmpty ? 'Untitled task' : title));
}

/// Super admin only: is Sarvi running or idle, the task in hand, Claude usage (5-hour / weekly), and failed tasks with the real error.
class SarviHomeCard extends StatefulWidget {
  const SarviHomeCard({super.key});

  @override
  State<SarviHomeCard> createState() => _SarviHomeCardState();
}

class _SarviHomeCardState extends State<SarviHomeCard> {
  final _repo = CeoRepository();
  late final _tasks = _repo.tasks(master: true);
  late final _usage = _repo.usage();

  static const _busy = ['routing', 'working', 'deploying', 'releasing'];

  /// The failed-task list is folded to one line until tapped.
  bool _showErrors = false;

  void _open() => Navigator.of(context).push(MaterialPageRoute(builder: (_) => const CeoView()));

  @override
  Widget build(BuildContext context) {
    final muted = Ty.caption.copyWith(color: Wa.muted(context));
    return StreamBuilder<List<CeoTask>>(
      stream: _tasks,
      builder: (context, snap) {
        final tasks = snap.data;
        final busy = (tasks ?? const <CeoTask>[]).where((t) => _busy.contains(t.status)).toList();
        final waiting = (tasks ?? const <CeoTask>[]).where((t) => t.status == 'waitingLimit').toList();
        final errors = (tasks ?? const <CeoTask>[]).where((t) => t.status == 'failed' || t.status == 'needsProject').toList();
        final current = busy.isNotEmpty ? busy.first : (waiting.isNotEmpty ? waiting.first : null);
        final state = busy.isNotEmpty ? 'Running' : (waiting.isNotEmpty ? 'Waiting for limit reset' : 'Idle');
        final more = busy.length + waiting.length - 1;
        return Container(
          margin: const EdgeInsets.fromLTRB(Sp.side, Sp.lg, Sp.side, 0),
          decoration: BoxDecoration(color: Wa.surface2(context), borderRadius: BorderRadius.circular(Rad.md)),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              InkWell(
                onTap: _open,
                borderRadius: BorderRadius.circular(Rad.md),
                child: Padding(
                  padding: const EdgeInsets.all(Sp.md),
                  child: Row(
                    children: [
                      const SarviLogo(size: 28),
                      const SizedBox(width: Sp.sm),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(tasks == null ? 'Sarvi' : 'Sarvi · $state', style: Ty.title.copyWith(color: Wa.text(context))),
                            Text(
                              tasks == null
                                  ? '…'
                                  : current == null
                                  ? 'No task running'
                                  : 'Now: ${taskLabel(current).number == null ? '' : '${taskLabel(current).number} · '}${taskLabel(current).title}${more > 0 ? ' (+$more more)' : ''}',
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: muted,
                            ),
                          ],
                        ),
                      ),
                      Icon(Icons.chevron_right_rounded, color: Wa.muted(context)),
                    ],
                  ),
                ),
              ),
              StreamBuilder<CeoUsage>(
                stream: _usage,
                builder: (context, u) => UsagePanel(usage: u.data),
              ),
              // DEV-000222: one compact line (collapsed by default); tap to see the failed tasks.
              if (errors.isNotEmpty) ...[
                InkWell(
                  onTap: () => setState(() => _showErrors = !_showErrors),
                  child: Padding(
                    padding: const EdgeInsets.symmetric(horizontal: Sp.md, vertical: Sp.sm),
                    child: Row(
                      children: [
                        Icon(Icons.error_outline_rounded, size: 16, color: Theme.of(context).colorScheme.error),
                        const SizedBox(width: Sp.sm),
                        Expanded(child: Text('Sarvi errors · ${errors.length}', style: Ty.label.copyWith(color: Theme.of(context).colorScheme.error))),
                        Icon(_showErrors ? Icons.expand_less_rounded : Icons.expand_more_rounded, size: 20, color: Wa.muted(context)),
                      ],
                    ),
                  ),
                ),
                if (_showErrors) ...[
                  for (final t in errors.take(3)) _ErrorLine(task: t, repo: _repo, onTap: _open),
                  if (errors.length > 3) Padding(padding: const EdgeInsets.fromLTRB(Sp.md, 0, Sp.md, Sp.sm), child: Text('+${errors.length - 3} more', style: muted)),
                ],
              ],
            ],
          ),
        );
      },
    );
  }
}

/// One failed task: ticket number, short title and the real error line from its thread.
class _ErrorLine extends StatelessWidget {
  const _ErrorLine({required this.task, required this.repo, required this.onTap});
  final CeoTask task;
  final CeoRepository repo;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final l = taskLabel(task);
    // A Master-only Sarvi chat: its error line is not read by anyone else (firestore.rules).
    final hidden = task.masterChat && !locator<SessionService>().me.master;
    return InkWell(
      onTap: onTap,
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: Sp.md, vertical: Sp.xs),
        child: FutureBuilder<List<CeoEvent>>(
          future: hidden || task.status == 'needsProject' ? null : repo.events(task.id).first,
          builder: (context, snap) {
            final raw = snap.data?.where((e) => e.error && (e.text ?? '').isNotEmpty).lastOrNull?.text;
            final why = task.status == 'needsProject'
                ? 'Needs a project — pick one in Sarvi'
                : hidden
                ? errorText('core.err.sarviChatMaster')
                : snap.connectionState != ConnectionState.done
                ? '…'
                : (raw == null ? 'Failed — no reason recorded' : raw.split('\n').first.replaceFirst(RegExp(r'^[✘✗]\s*'), '').trim());
            return Text.rich(
              TextSpan(
                style: Ty.caption.copyWith(color: Wa.muted(context)),
                children: [
                  TextSpan(text: l.number ?? 'Task', style: const TextStyle(fontWeight: FontWeight.w600)),
                  TextSpan(text: ' · ${l.title} — '),
                  TextSpan(text: why.length > 110 ? '${why.substring(0, 110)}…' : why, style: TextStyle(color: Theme.of(context).colorScheme.error)),
                ],
              ),
              maxLines: 3,
              overflow: TextOverflow.ellipsis,
            );
          },
        ),
      ),
    );
  }
}

const _providerLabel = {'gcp': 'Google Cloud & Firebase', 'github': 'GitHub', 'play': 'Google Play Console', 'asc': 'App Store Connect', 'rdap': 'RDAP (domains)'};

/// Registry integrations that failed: names the integration and its error, opens Integrations to fix it.
/// Shows nothing when everything syncs or the overview cannot be read.
class SyncErrorsCard extends StatefulWidget {
  const SyncErrorsCard({super.key});

  @override
  State<SyncErrorsCard> createState() => _SyncErrorsCardState();
}

class _SyncErrorsCardState extends State<SyncErrorsCard> {
  late final Future<Map<String, dynamic>> _overview = RegistryRepository().overview();
  bool _open = false;

  @override
  Widget build(BuildContext context) => FutureBuilder<Map<String, dynamic>>(
    future: _overview,
    builder: (context, snap) {
      final data = snap.data;
      if (data == null) return const SizedBox.shrink();
      final broken = [
        for (final i in asList(data['integrations']).map(asMap))
          if (i['status'] == 'error' || i['status'] == 'permissionDenied' || str(i['lastError']) != null) i,
      ];
      if (broken.isEmpty) return const SizedBox.shrink();
      final err = Theme.of(context).colorScheme.error;
      return Container(
        margin: const EdgeInsets.fromLTRB(Sp.side, Sp.md, Sp.side, 0),
        decoration: BoxDecoration(color: err.withValues(alpha: .08), borderRadius: BorderRadius.circular(Rad.md)),
        // DEV-000222: one compact line (collapsed by default); tap to see which integration and why.
        child: InkWell(
          onTap: () => setState(() => _open = !_open),
          borderRadius: BorderRadius.circular(Rad.md),
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: Sp.md, vertical: Sp.sm),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    Icon(Icons.sync_problem_rounded, size: 16, color: err),
                    const SizedBox(width: Sp.sm),
                    Expanded(child: Text('Sync errors · ${broken.length}', style: Ty.label.copyWith(color: err))),
                    Icon(_open ? Icons.expand_less_rounded : Icons.expand_more_rounded, size: 20, color: Wa.muted(context)),
                  ],
                ),
                if (_open) const SizedBox(height: Sp.xs),
                if (_open)
                for (final i in broken.take(3))
                  Text.rich(
                    TextSpan(
                      style: Ty.caption.copyWith(color: Wa.muted(context)),
                      children: [
                        TextSpan(text: _providerLabel['${i['provider']}'] ?? '${i['provider']}', style: const TextStyle(fontWeight: FontWeight.w600)),
                        TextSpan(text: ': ${(str(i['lastError']) ?? (i['status'] == 'permissionDenied' ? 'Permission denied' : 'Sync failed')).split('\n').first}'),
                      ],
                    ),
                    maxLines: 2,
                    overflow: TextOverflow.ellipsis,
                  ),
                if (_open) ...[
                  const SizedBox(height: Sp.xs),
                  TextButton(
                    style: TextButton.styleFrom(padding: EdgeInsets.zero, minimumSize: const Size(0, Sp.touch), alignment: Alignment.centerLeft),
                    onPressed: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => const RegistryIntegrationsView())),
                    child: const Text('Fix in Integrations'),
                  ),
                ],
              ],
            ),
          ),
        ),
      );
    },
  );
}
