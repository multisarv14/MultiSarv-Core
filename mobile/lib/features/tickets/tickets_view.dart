import 'dart:async';

import 'package:flutter/material.dart';

import '../../app/locator.dart';
import '../../app/motion.dart';
import '../../app/theme.dart';
import '../../app/ui.dart';
import '../../core/backend.dart';
import '../../core/ist.dart';
import '../../data/project_repository.dart';
import '../../data/ticket_repository.dart';
import '../../services/session_service.dart';
import '../projects/projects_view.dart' show ProjectMark;
import 'raise_ticket_view.dart';
import 'ticket_detail_view.dart';

/// Tickets tab — var Dev Tickets / Client Tickets don sections (web `/dev-tickets`, `/client-tickets`).
/// Module cha "view" asel tarach to section disto.
class TicketsView extends StatefulWidget {
  const TicketsView({super.key});

  @override
  State<TicketsView> createState() => _TicketsViewState();
}

class _TicketsViewState extends State<TicketsView> {
  /// One search box at the top; both tab lists read it.
  final _query = ValueNotifier<String>('');

  @override
  void dispose() {
    _query.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final me = locator<SessionService>().me;
    final kinds = TicketKind.values.where((k) => me.can(k.module, 'view')).toList();
    final appBar = SearchTopBar(
      hint: 'Search ID or title',
      onChanged: (v) => _query.value = v,
      bottom: kinds.isEmpty
          ? null
          : TabBar(
              tabs: [
                for (final k in kinds)
                  Tab(
                    height: 48,
                    icon: Icon(k == TicketKind.dev ? Icons.build_circle_outlined : Icons.support_agent_rounded, size: 20),
                    iconMargin: const EdgeInsets.only(bottom: 2),
                    text: k.label,
                  ),
              ],
            ),
    );
    if (kinds.isEmpty) {
      return Scaffold(
        appBar: appBar,
        body: const EmptyState(
          icon: Icons.lock_outline_rounded,
          title: 'No ticket access',
          body: 'Ask the super admin to give you Dev or Client Tickets access (Settings → Module Access).',
        ),
      );
    }
    return DefaultTabController(
      length: kinds.length,
      child: Scaffold(
        appBar: appBar,
        body: TabBarView(children: [for (final k in kinds) TicketList(kind: k, query: _query)]),
      ),
    );
  }
}

/// Ekach prakarache tickets — "Assigned to me" (default), status, search.
class TicketList extends StatefulWidget {
  const TicketList({super.key, required this.kind, this.query});
  final TicketKind kind;

  /// Search text owned by the screen's top search bar (optional).
  final ValueNotifier<String>? query;

  @override
  State<TicketList> createState() => _TicketListState();
}

class _TicketListState extends State<TicketList> with AutomaticKeepAliveClientMixin {
  final _repo = locator<TicketRepository>();
  final Me _me = locator<SessionService>().me;

  TicketKind get _kind => widget.kind;

  @override
  bool get wantKeepAlive => true;
  StreamSubscription<List<Ticket>>? _sub;
  List<Ticket>? _tickets;
  String? _error;
  Map<String, String> _projects = const {};

  /// Full project objects (logo + colour) for the row logo — same source as the Projects tab.
  Map<String, Project> _projectRefs = const {};
  StreamSubscription<List<Project>>? _projSub;

  /// Web sarkha — adhi sagle (access asnare) tickets; "Assigned to me" chip ne fakt majhe.
  bool _mine = false;
  TicketStatus? _status;
  String _query = '';

  void _onQuery() {
    if (mounted) setState(() => _query = widget.query?.value ?? '');
  }

  @override
  void initState() {
    super.initState();
    widget.query?.addListener(_onQuery);
    _query = widget.query?.value ?? '';
    if (_kind == TicketKind.dev) devStatusRequest.addListener(_onStatusRequest);
    _listen();
    _repo.projects().then((p) {
      if (mounted) setState(() => _projects = {for (final x in p) x.id: x.name});
    });
    _projSub = locator<ProjectRepository>().all().listen(
      (p) {
        if (mounted) setState(() => _projectRefs = {for (final x in p) x.id: x});
      },
      onError: (Object _) {},
    );
  }

  @override
  void didUpdateWidget(TicketList old) {
    super.didUpdateWidget(old);
    if (old.query != widget.query) {
      old.query?.removeListener(_onQuery);
      widget.query?.addListener(_onQuery);
    }
  }

  void _listen() {
    _sub?.cancel();
    setState(() {
      _tickets = null;
      _error = null;
    });
    _sub = _repo
        .tickets(_kind, master: _me.master)
        .listen(
          (t) {
            if (!mounted) return;
            setState(() {
              _tickets = t;
              _error = null;
            });
          },
          onError: (Object e) {
            if (mounted) setState(() => _error = errorText(e));
          },
        );
  }

  /// Home summary card: show only that status, for everyone's tickets, on the Dev tab (always the first tab).
  void _onStatusRequest() {
    final want = devStatusRequest.value;
    if (want == null || !mounted) return;
    devStatusRequest.value = null;
    setState(() {
      _mine = false;
      _status = TicketStatus.values.where((s) => s.name == want).firstOrNull;
    });
    DefaultTabController.maybeOf(context)?.animateTo(0);
  }

  @override
  void dispose() {
    if (_kind == TicketKind.dev) devStatusRequest.removeListener(_onStatusRequest);
    widget.query?.removeListener(_onQuery);
    _projSub?.cancel();
    _sub?.cancel();
    super.dispose();
  }

  List<Ticket> get _visible {
    final q = _query.trim().toLowerCase();
    return (_tickets ?? const <Ticket>[])
        .where((t) => !_mine || t.assignedTo?.uid == _me.uid)
        .where((t) => _status == null ? t.status != TicketStatus.closed : t.status == _status)
        .where((t) => q.isEmpty || t.id.toLowerCase().contains(q) || t.title.toLowerCase().contains(q))
        .toList();
  }

  int _count(TicketStatus? s) => (_tickets ?? const <Ticket>[])
      .where((t) => !_mine || t.assignedTo?.uid == _me.uid)
      .where((t) => s == null ? t.status != TicketStatus.closed : t.status == s)
      .length;

  void _open(String id) => Navigator.of(context).push(MaterialPageRoute(builder: (_) => TicketDetailView(id: id)));

  Future<void> _raise() async {
    final id = await Navigator.of(context).push<String>(MaterialPageRoute(builder: (_) => RaiseTicketView(kind: _kind)));
    if (id != null && mounted) _open(id);
  }

  @override
  Widget build(BuildContext context) {
    super.build(context);
    final list = _visible;
    final canRaise = _me.can(_kind.module, 'raise');
    return Scaffold(
      floatingActionButton: canRaise ? AppFab(heroTag: 'raise-${_kind.name}', onPressed: _raise, icon: Icons.add_rounded, label: 'Raise ticket') : null,
      body: RefreshIndicator(
        onRefresh: () async => !_me.master ? _repo.refresh() : _listen(),
        child: CustomScrollView(
          physics: const AlwaysScrollableScrollPhysics(parent: BouncingScrollPhysics()),
          slivers: [
            SliverToBoxAdapter(
              child: SingleChildScrollView(
                scrollDirection: Axis.horizontal,
                padding: const EdgeInsets.symmetric(horizontal: Sp.side, vertical: 4),
                child: Row(
                  children: [
                    FilterPill(label: 'Assigned to me', selected: _mine, onTap: () => setState(() => _mine = !_mine), icon: Icons.person_rounded),
                    const SizedBox(width: Sp.md),
                    FilterPill(label: 'Active  ${_count(null)}', selected: _status == null, onTap: () => setState(() => _status = null)),
                    for (final s in TicketStatus.values) ...[
                      const SizedBox(width: Sp.sm),
                      FilterPill(label: '${s.label}  ${_count(s)}', selected: _status == s, onTap: () => setState(() => _status = s), color: s.color),
                    ],
                  ],
                ),
              ),
            ),
            if (_error != null && _tickets == null)
              SliverFillRemaining(hasScrollBody: false, child: EmptyState(icon: Icons.error_outline_rounded, title: "Couldn't load tickets", body: _error))
            else if (_tickets == null)
              const SliverFillRemaining(hasScrollBody: false, child: LoadingState())
            else if (list.isEmpty)
              SliverFillRemaining(
                hasScrollBody: false,
                child: EmptyState(
                  icon: Icons.confirmation_number_outlined,
                  title: 'No tickets',
                  body: _mine ? 'Nothing assigned to you here. Turn off "Assigned to me" to see all.' : 'No tickets match these filters.',
                ),
              )
            else
              SliverList.builder(
                itemCount: list.length,
                itemBuilder: (context, i) => Rise(
                  key: ValueKey(list[i].id),
                  index: i,
                  child: TicketTile(ticket: list[i], project: _projects[list[i].projectId], projectRef: _projectRefs[list[i].projectId], onTap: () => _open(list[i].id)),
                ),
              ),
            // Room under the last row so the floating button never covers it.
            const SliverToBoxAdapter(child: SizedBox(height: fabClearance)),
          ],
        ),
      ),
    );
  }
}

/// List row: project logo (first letter if none), ticket id + title (2 lines), project / assignee text, status and date on the right.
class TicketTile extends StatelessWidget {
  const TicketTile({super.key, required this.ticket, required this.onTap, this.project, this.projectRef});
  final Ticket ticket;
  final String? project;

  /// Full project (logo, colour). Without it the row shows a neutral letter tile.
  final Project? projectRef;
  final VoidCallback onTap;

  Widget _logo(BuildContext context) {
    final p = projectRef;
    if (p != null) return ProjectMark(project: p);
    final name = project ?? '';
    return Container(
      width: 40,
      height: 40,
      alignment: Alignment.center,
      decoration: BoxDecoration(color: Wa.surface2(context), shape: BoxShape.circle),
      child: Text(name.isEmpty ? '#' : name[0].toUpperCase(), style: Ty.title.copyWith(color: Wa.muted(context), fontWeight: FontWeight.w600)),
    );
  }

  @override
  Widget build(BuildContext context) {
    final t = ticket;
    final a = t.assignedTo;
    return AppRow(
      leading: _logo(context),
      title: Text(t.title),
      titleLines: 2,
      lines: [
        Text([t.id, if (project != null) project!].join(' · '), style: const TextStyle(fontFeatures: [FontFeature.tabularFigures()])),
        Row(
          children: [
            PriorityTag(t.priority),
            Flexible(child: Text('  ·  ${a?.label ?? 'Unassigned'}', maxLines: 1, overflow: TextOverflow.ellipsis)),
          ],
        ),
      ],
      trailing: switch (t.createdAt) {
        final d? => Text(istListDate(d)),
        null => null,
      },
      trailingBottom: ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: 150),
        child: StatusPill(t.status, releaseWeb: t.releaseWeb, releaseApk: t.releaseApk, limitWait: t.limitWait, holdReason: t.holdReason, queuePos: t.queuePos, queueRunning: t.queueRunning),
      ),
      onTap: onTap,
    );
  }
}

class StatusPill extends StatelessWidget {
  const StatusPill(this.status, {this.releaseWeb, this.releaseApk, this.limitWait, this.holdReason, this.queuePos, this.queueRunning = false, super.key});
  final TicketStatus status;

  /// Deploy queue number (Approved tickets waiting to deploy) and whether this one is deploying now.
  final int? queuePos;
  final bool queueRunning;

  /// Shown as "Hold - Fix Error" while on Hold.
  final HoldReason? holdReason;

  /// Sarvi waits for the Claude limit reset until this time (the ticket is In Process, never Hold).
  final DateTime? limitWait;

  /// Release stage (`pending` / `live`) shown as extra chips once the ticket is Closed.
  final String? releaseWeb;
  final String? releaseApk;

  @override
  Widget build(BuildContext context) {
    // Release chips (Web live / APK) show from Approved on.
    final closed = status == TicketStatus.approved || status == TicketStatus.live || status == TicketStatus.closed;
    return Wrap(
      spacing: 4,
      runSpacing: 4,
      alignment: WrapAlignment.end,
      crossAxisAlignment: WrapCrossAlignment.center,
      children: [
        // DEV-000193: the ticket being deployed right now reads "Deploying" instead of Approved.
        if (status == TicketStatus.approved && queueRunning)
          Tag('Deploying', Colors.amber.shade800)
        else
          Tag(status == TicketStatus.inProcess && limitWait != null ? 'Waiting for limit reset · ${limitTime(limitWait)}' : ticketStatusText(status.name, holdReason), status.color),
        if (status == TicketStatus.approved && !queueRunning && queuePos != null) Tag('Deploy #$queuePos', Colors.blue),
        if (closed && releaseWeb != null) Tag(releaseWeb == 'live' ? 'Web live ✓' : 'Web live pending', releaseWeb == 'live' ? Colors.green : Colors.amber.shade800),
        if (closed && releaseApk != null) Tag(releaseApk == 'live' ? 'APK ready ✓' : 'APK pending', releaseApk == 'live' ? Colors.green : Colors.amber.shade800),
      ],
    );
  }
}

class PriorityTag extends StatelessWidget {
  const PriorityTag(this.priority, {super.key});
  final TicketPriority priority;

  @override
  Widget build(BuildContext context) => Row(
    mainAxisSize: MainAxisSize.min,
    children: [
      Icon(Icons.flag_rounded, size: 14, color: priority.color),
      const SizedBox(width: 4),
      Text(priority.label, style: Ty.caption.copyWith(fontWeight: FontWeight.w600, color: priority.color)),
    ],
  );
}
