import 'dart:async';

import 'package:flutter/material.dart';

import '../../core/backend.dart';
import '../../core/ist.dart';
import '../../app/locator.dart';
import '../../app/motion.dart';
import '../../app/theme.dart';
import '../../app/ui.dart';
import '../../data/chat_repository.dart';
import '../../data/models.dart';
import '../../data/project_repository.dart';
import '../../data/ticket_repository.dart';
import '../../services/session_service.dart';
import '../tickets/ticket_detail_view.dart';
import 'home_sections.dart';
import 'sarvi_asks.dart';
import '../tickets/tickets_view.dart';
import '../../core/env.dart';

/// Dashboard — swagat, majhe tickets / chats / projects chi sankhya, ani mala assign zalele khule tickets.
class DashboardView extends StatefulWidget {
  const DashboardView({super.key});

  @override
  State<DashboardView> createState() => _DashboardViewState();
}

class _DashboardViewState extends State<DashboardView> with AutomaticKeepAliveClientMixin {
  final Me _me = locator<SessionService>().me;
  final _subs = <StreamSubscription<Object?>>[];

  final Map<TicketKind, List<Ticket>> _tickets = {};

  /// Tickets load zale nahit — 0 dakhavnyaaivaji karan.
  String? _ticketError;
  List<ChatSummary>? _chats;
  int? _projects;

  /// Projects (logo + name) for the ticket rows.
  Map<String, Project> _projectRefs = const {};
  String _company = '';

  late final List<TicketKind> _kinds = TicketKind.values.where((k) => _me.can(k.module, 'view')).toList();

  @override
  bool get wantKeepAlive => true;

  @override
  void initState() {
    super.initState();
    final tickets = locator<TicketRepository>();
    for (final k in _kinds) {
      _subs.add(
        tickets.tickets(k, master: _me.master).listen(
          (t) => _set(() {
            _tickets[k] = t;
            _ticketError = null;
          }),
          onError: (Object e) => _set(() => _ticketError = errorText(e)),
        ),
      );
    }
    _subs.add(locator<ChatRepository>().myChats(_me.uid).listen((c) => _set(() => _chats = c), onError: (Object _) {}));
    _subs.add(
      locator<ProjectRepository>().all().listen(
        (p) => _set(() {
          _projects = p.where((x) => _me.canProject(x.id)).length;
          _projectRefs = {for (final x in p) x.id: x};
        }),
        onError: (Object _) {},
      ),
    );
    AppEnv.db.collection('settings').doc('company').get().then((d) {
      _set(() => _company = '${d.data()?['name'] ?? ''}');
    }, onError: (Object _) {});
  }

  void _set(VoidCallback f) {
    if (mounted) setState(f);
  }

  @override
  void dispose() {
    for (final s in _subs) {
      s.cancel();
    }
    super.dispose();
  }

  bool get _ticketsLoaded => _kinds.every(_tickets.containsKey);
  Iterable<Ticket> get _all => _tickets.values.expand((t) => t);
  Iterable<Ticket> get _active => _all.where((t) => t.status != TicketStatus.closed);

  /// Tickets waiting for the owner: UAT - Testing and Ready for Approval.
  static bool _waitsForYou(Ticket t) => t.status == TicketStatus.uat || t.status == TicketStatus.readyForApproval;

  List<Ticket> get _mine {
    final list = _active.where((t) => t.assignedTo?.uid == _me.uid).toList();
    // Gambhir pahile, mag navin.
    list.sort((a, b) {
      final p = b.priority.rank.compareTo(a.priority.rank);
      return p != 0 ? p : (b.updatedAt ?? DateTime(0)).compareTo(a.updatedAt ?? DateTime(0));
    });
    return list;
  }

  /// One group of "My open tickets" (nothing when empty): small heading with the count, then up to 5 rows.
  Widget _mineGroup(String title, List<Ticket> list) {
    if (list.isEmpty) return const SizedBox.shrink();
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(Sp.side, Sp.md, Sp.side, Sp.xs),
          child: Text('${title.toUpperCase()} · ${list.length}', style: Ty.label.copyWith(color: Wa.muted(context))),
        ),
        for (final t in list.take(5))
          TicketTile(
            ticket: t,
            project: _projectRefs[t.projectId]?.name,
            projectRef: _projectRefs[t.projectId],
            onTap: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => TicketDetailView(id: t.id))),
          ),
        if (list.length > 5)
          Padding(padding: const EdgeInsets.fromLTRB(Sp.side, 0, Sp.side, Sp.xs), child: Text('+${list.length - 5} more', style: Ty.caption.copyWith(color: Wa.muted(context)))),
      ],
    );
  }

  @override
  Widget build(BuildContext context) {
    super.build(context);
    final first = (_me.name.isNotEmpty ? _me.name : _me.email).split(RegExp(r'[\s@]')).first;
    final mine = _mine;
    final raised = _active.where((t) => t.raisedBy?.uid == _me.uid).length;
    final unread = _chats?.where((c) => c.unread).length;
    final hour = istHourNow();
    final hello = hour < 12 ? 'Good morning' : (hour < 17 ? 'Good afternoon' : 'Good evening');
    final countsUnknown = _kinds.isEmpty || (_ticketError != null && !_ticketsLoaded);

    return Scaffold(
      appBar: SearchTopBar(hint: 'Search tickets', onTap: () => homeTab.value = tabTickets),
      body: ListView(
        padding: const EdgeInsets.only(bottom: Sp.xl),
        children: [
          Rise(
            child: Padding(
              padding: const EdgeInsets.fromLTRB(Sp.side, Sp.sm, Sp.side, Sp.lg),
              child: Row(
                children: [
                  const Logo(size: 48, animated: true),
                  const SizedBox(width: Sp.md),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text('$hello, $first', maxLines: 1, overflow: TextOverflow.ellipsis, style: Ty.body.copyWith(color: Wa.muted(context))),
                        const SizedBox(height: 2),
                        Text(_company.isNotEmpty ? _company : 'MultiSarv Core', maxLines: 2, overflow: TextOverflow.ellipsis, style: Ty.hero.copyWith(color: Wa.text(context))),
                      ],
                    ),
                  ),
                ],
              ),
            ),
          ),
          if (_me.can(TicketKind.dev.module, 'view')) ...[
            StatusCards(tickets: _tickets[TicketKind.dev]),
            const SizedBox(height: Sp.md),
          ],
          Padding(
            padding: Sp.pageH,
            child: IntrinsicHeight(
              child: Row(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                _Stat(
                  index: 1,
                  icon: Icons.assignment_ind_rounded,
                  color: Wa.accent,
                  label: 'Assigned',
                  value: countsUnknown ? '—' : (_ticketsLoaded ? '${mine.length}' : null),
                  onTap: () => homeTab.value = tabTickets,
                ),
                const SizedBox(width: Sp.sm),
                _Stat(
                  index: 2,
                  icon: Icons.outbox_rounded,
                  color: const Color(0xFFF59E0B),
                  label: 'Raised',
                  value: countsUnknown ? '—' : (_ticketsLoaded ? '$raised' : null),
                  onTap: () => homeTab.value = tabTickets,
                ),
                const SizedBox(width: Sp.sm),
                _Stat(
                  index: 3,
                  icon: Icons.mark_chat_unread_rounded,
                  color: const Color(0xFF10B981),
                  label: 'Unread',
                  value: unread?.toString(),
                  onTap: () => homeTab.value = tabChats,
                ),
                const SizedBox(width: Sp.sm),
                _Stat(
                  index: 4,
                  icon: Icons.folder_copy_rounded,
                  color: const Color(0xFF0EA5E9),
                  label: 'Projects',
                  value: _projects?.toString(),
                  onTap: () => homeTab.value = tabProjects,
                ),
              ],
            ),
            ),
          ),
          if (_me.master) SarviAsks(tickets: _all),
          if (_me.sarvi) const SarviHomeCard(),
          if (_me.can('projectRegistry', 'view')) const SyncErrorsCard(),
          if (_ticketError != null)
            ErrorCard(title: "Couldn't load tickets", message: _ticketError, onRetry: null)
          else if (_kinds.isNotEmpty && !_ticketsLoaded)
            const Padding(padding: EdgeInsets.only(top: Sp.xl), child: LoadingState()),
          if (_kinds.isNotEmpty && _ticketsLoaded) ...[
            const SizedBox(height: Sp.lg),
            _StatusLine(tickets: _all.where((t) => t.assignedTo?.uid == _me.uid).toList()),
            Padding(
              padding: const EdgeInsets.fromLTRB(Sp.side, Sp.lg, Sp.sm, 0),
              child: Row(
                children: [
                  Expanded(child: Text('My open tickets', style: Ty.title.copyWith(color: Wa.text(context)))),
                  TextButton(onPressed: () => homeTab.value = tabTickets, child: const Text('View all')),
                ],
              ),
            ),
            if (mine.isEmpty)
              const EmptyState(icon: Icons.celebration_rounded, title: 'Nothing assigned to you right now.')
            else ...[
              _mineGroup('Waiting for your testing', mine.where(_waitsForYou).toList()),
              _mineGroup('Other open tickets', mine.where((t) => !_waitsForYou(t)).toList()),
            ],
          ],
        ],
      ),
    );
  }
}

/// Small count tile — four sit in one row, equal width and height.
class _Stat extends StatelessWidget {
  const _Stat({required this.index, required this.icon, required this.color, required this.label, required this.value, required this.onTap});
  final int index;
  final IconData icon;
  final Color color;
  final String label;

  /// null = load hotay.
  final String? value;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) => Expanded(
    child: Rise(
      index: index,
      child: Pressable(
        onTap: onTap,
        child: Container(
          constraints: const BoxConstraints(minHeight: 56),
          padding: const EdgeInsets.symmetric(horizontal: Sp.sm, vertical: 8),
          decoration: BoxDecoration(
            color: Wa.surface2(context),
            borderRadius: BorderRadius.circular(Rad.md),
          ),
          child: Column(
            mainAxisAlignment: MainAxisAlignment.center,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              FittedBox(
                fit: BoxFit.scaleDown,
                alignment: Alignment.centerLeft,
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Icon(icon, size: 14, color: color),
                    const SizedBox(width: 6),
                    value == null
                        ? const Shimmer(child: Bone(width: 24, height: 18))
                        : Text(value!, style: Ty.hero.copyWith(fontSize: 18, fontWeight: FontWeight.w600, height: 1.1, color: Wa.text(context))),
                  ],
                ),
              ),
              const SizedBox(height: 2),
              FittedBox(
                fit: BoxFit.scaleDown,
                alignment: Alignment.centerLeft,
                child: Text(label, maxLines: 1, style: Ty.small.copyWith(color: Wa.muted(context))),
              ),
            ],
          ),
        ),
      ),
    ),
  );
}

/// My tickets by status — one compact line of coloured dots and counts.
class _StatusLine extends StatelessWidget {
  const _StatusLine({required this.tickets});
  final List<Ticket> tickets;

  @override
  Widget build(BuildContext context) {
    final counts = {for (final s in TicketStatus.values) s: tickets.where((t) => t.status == s).length};
    // One line, never clipped: the row shrinks (FittedBox) when the screen is narrow or the font is large.
    return Padding(
      padding: Sp.pageH,
      child: FittedBox(
        fit: BoxFit.scaleDown,
        alignment: Alignment.centerLeft,
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            for (var i = 0; i < TicketStatus.values.length; i++) ...[
              if (i > 0) const SizedBox(width: Sp.md),
              Icon(Icons.circle, size: 8, color: TicketStatus.values[i].color),
              const SizedBox(width: 4),
              Text('${TicketStatus.values[i].label} ${counts[TicketStatus.values[i]]}', maxLines: 1, style: Ty.small.copyWith(color: Wa.muted(context))),
            ],
          ],
        ),
      ),
    );
  }
}
