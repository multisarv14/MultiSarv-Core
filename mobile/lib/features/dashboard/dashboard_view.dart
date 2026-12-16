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
        tickets.tickets(k, superAdmin: _me.superAdmin).listen(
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
        (p) => _set(() => _projects = p.where((x) => _me.superAdmin || _me.projects.contains(x.id)).length),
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

  List<Ticket> get _mine {
    final list = _active.where((t) => t.assignedTo?.uid == _me.uid).toList();
    // Gambhir pahile, mag navin.
    list.sort((a, b) {
      final p = b.priority.rank.compareTo(a.priority.rank);
      return p != 0 ? p : (b.updatedAt ?? DateTime(0)).compareTo(a.updatedAt ?? DateTime(0));
    });
    return list;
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
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text('$hello, $first', style: Ty.body.copyWith(color: Wa.muted(context))),
                  const SizedBox(height: 2),
                  Text(_company.isNotEmpty ? _company : 'MultiSarv Core', style: Ty.screenTitle.copyWith(fontSize: 24, color: Wa.text(context))),
                ],
              ),
            ),
          ),
          Padding(
            padding: Sp.pageH,
            child: Row(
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
            else
              for (final t in mine.take(5))
                TicketTile(
                  ticket: t,
                  onTap: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => TicketDetailView(id: t.id))),
                ),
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
          height: 84,
          padding: const EdgeInsets.symmetric(horizontal: Sp.sm, vertical: 10),
          decoration: BoxDecoration(
            color: Wa.surface2(context),
            borderRadius: BorderRadius.circular(Rad.md),
          ),
          child: Column(
            mainAxisAlignment: MainAxisAlignment.center,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                children: [
                  Icon(icon, size: 16, color: color),
                  const SizedBox(width: 6),
                  value == null
                      ? const Shimmer(child: Bone(width: 24, height: 20))
                      : Text(value!, style: TextStyle(fontSize: 20, height: 1.1, fontWeight: FontWeight.w700, color: Wa.text(context))),
                ],
              ),
              const SizedBox(height: 6),
              Text(label, maxLines: 1, overflow: TextOverflow.ellipsis, style: Ty.small.copyWith(color: Wa.muted(context))),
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
    return SingleChildScrollView(
      scrollDirection: Axis.horizontal,
      padding: Sp.pageH,
      child: Row(
        children: [
          for (final s in TicketStatus.values) ...[
            Icon(Icons.circle, size: 9, color: s.color),
            const SizedBox(width: 5),
            Text('${s.label} ${counts[s]}', style: Ty.small.copyWith(color: Wa.muted(context))),
            const SizedBox(width: Sp.md),
          ],
        ],
      ),
    );
  }
}
