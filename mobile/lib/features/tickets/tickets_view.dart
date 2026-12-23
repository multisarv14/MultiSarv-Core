import 'dart:async';

import 'package:flutter/material.dart';

import '../../app/filter_button.dart';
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
import '../../data/ceo_repository.dart';
import '../ceo/usage_panel.dart';
import 'make_live_bar.dart';
import 'pick_bar.dart';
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
  CeoUsage? _usage;
  StreamSubscription<CeoUsage>? _usageSub;

  /// Full project objects (logo + colour) for the row logo — same source as the Projects tab.
  Map<String, Project> _projectRefs = const {};
  StreamSubscription<List<Project>>? _projSub;

  /// Same buttons as web Dev / Client Tickets and the Sarvi screen. null = the owner has not chosen yet, so the first
  /// button that has tickets is shown (never an empty one); their own choice stays.
  TicketPick? _chosen;
  TicketPick get _tab => _chosen ?? TicketPick.first(_count);

  /// Chosen project ('' = all projects).
  String _project = '';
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
    _usageSub = CeoRepository().usage().listen(
      (u) {
        if (mounted) setState(() => _usage = u);
      },
      onError: (Object _) {},
    );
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
      _project = '';
      final tab = TicketTab.values.where((s) => s.name == want).firstOrNull;
      _chosen = tab == null ? null : TicketPick.ofTab(tab);
    });
    DefaultTabController.maybeOf(context)?.animateTo(0);
  }

  @override
  void dispose() {
    if (_kind == TicketKind.dev) devStatusRequest.removeListener(_onStatusRequest);
    widget.query?.removeListener(_onQuery);
    _projSub?.cancel();
    _usageSub?.cancel();
    _sub?.cancel();
    super.dispose();
  }

  List<Ticket> get _visible {
    final q = _query.trim().toLowerCase();
    final pick = _tab;
    final list = (_tickets ?? const <Ticket>[])
        .where((t) => _project.isEmpty || t.projectId == _project)
        .where((t) => pick.tabs.contains(t.tab))
        .where((t) => q.isEmpty || t.id.toLowerCase().contains(q) || t.title.toLowerCase().contains(q))
        .toList();
    if (pick != TicketPick.pending) return list;
    // DEV-000227: Review follows the Make Live sequence (deploy number). The rest keep their order (List.sort is not stable).
    return [
      ...list.where((t) => t.queuePos != null).toList()..sort(TicketRepository.byDeployNumber),
      ...list.where((t) => t.queuePos == null),
    ];
  }

  /// Tab count: the same rule as the list (chosen project), so a number always equals the rows shown.
  int _count(TicketPick s) => (_tickets ?? const <Ticket>[]).where((t) => (_project.isEmpty || t.projectId == _project) && s.tabs.contains(t.tab)).length;

  /// Searchable project list (bottom sheet). Names only — the counts live on the tabs.
  Future<void> _pickProject() async {
    // Same project list as the Sarvi screen (shared directory), not only the projects that have tickets.
    final options = projectFilterOptions(locator<ProjectRepository>().directory.value, [for (final t in _tickets ?? const <Ticket>[]) t.projectId], names: _projects);
    final picked = await showModalBottomSheet<String>(
      context: context,
      isScrollControlled: true,
      showDragHandle: true,
      // Solid panel above the list: opaque background, shadow, dimmed barrier (tap outside closes it).
      backgroundColor: Wa.surface(context),
      elevation: 16,
      barrierColor: Colors.black54,
      builder: (ctx) => SizedBox(
        height: MediaQuery.of(ctx).size.height * 0.6,
        child: Column(
          children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(Sp.xl, 0, Sp.md, Sp.sm),
              child: Row(
                children: [
                  Expanded(child: Text(_project.isEmpty ? 'Filter' : 'Filter · 1', style: Ty.screenTitle.copyWith(color: Wa.text(ctx)))),
                  TextButton(onPressed: _project.isEmpty ? null : () => Navigator.pop(ctx, ''), child: const Text('Clear')),
                ],
              ),
            ),
            Expanded(
              child: ListView(
                children: [
                  SheetOption(icon: Icons.folder_copy_outlined, label: 'All projects', selected: _project.isEmpty, onTap: () => Navigator.pop(ctx, '')),
                  for (final o in options) SheetOption(icon: Icons.folder_copy_outlined, label: o.$2, selected: o.$1 == _project, onTap: () => Navigator.pop(ctx, o.$1)),
                ],
              ),
            ),
          ],
        ),
      ),
    );
    if (picked != null) setState(() => _project = picked);
  }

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
              // Project filter first, then the same buttons as web (Working, Pending, Live, More).
              child: TicketPickBar(
                selected: _tab,
                counts: {for (final p in TicketPick.values) p: _count(p)},
                onChanged: (p) => setState(() => _chosen = p),
                // ONE Filter button at the far right (opens the panel with the project list, count and Clear).
                leading: [FilterButton(count: _project.isEmpty ? 0 : 1, onTap: _pickProject)],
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
                  title: _query.trim().isEmpty && TicketPick.values.any((p) => p != _tab && _count(p) > 0) ? 'Nothing here' : 'No tickets',
                  body: 'No ${_tab.label} tickets match these filters.',
                  action: Wrap(
                    alignment: WrapAlignment.center,
                    spacing: Sp.sm,
                    children: [
                      if (_query.trim().isEmpty)
                        for (final p in TicketPick.values)
                          if (p != _tab && _count(p) > 0)
                            OutlinedButton(onPressed: () => setState(() => _chosen = p), child: Text('${_count(p)} in ${p.label}')),
                    ],
                  ),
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
            // One small usage line at the very bottom.
            if (_me.sarvi) SliverToBoxAdapter(child: UsageLine(usage: _usage)),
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
    // DEV-000222: MultiSarv Core is always the Core ring, even before the project list has loaded (no grey "M").
    if (ticket.projectId == 'multisarv') return const Logo(size: 40);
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
      footer: MakeLiveBar(ticket: t),
      trailingBottom: ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: 150),
        child: StatusPill(t.status, cancelled: t.cancelled, releaseWeb: t.releaseWeb, releaseApk: t.releaseApk, apkBuildState: t.apkBuildState, apkBuildAt: t.apkBuildAt, apkBuildReason: t.apkBuildReason, limitWait: t.limitWait, holdReason: t.holdReason, queuePos: t.queuePos, queueRunning: t.queueRunning, hasTask: t.ceoTaskId != null, apkChoice: t.apkChoice, apkLater: t.apkLater),
      ),
      onTap: onTap,
    );
  }
}

class StatusPill extends StatelessWidget {
  const StatusPill(this.status, {this.cancelled = false, this.releaseWeb, this.releaseApk, this.apkBuildState, this.apkBuildAt, this.apkBuildReason, this.limitWait, this.holdReason, this.queuePos, this.queueRunning = false, this.hasTask = false, this.apkChoice, this.apkLater = false, super.key});
  final TicketStatus status;

  /// DEV-000221: the ticket has a Sarvi task — a missing release record then reads "not recorded", never "not needed".
  final bool hasTask;
  final String? apkChoice;
  final bool apkLater;

  /// A Closed ticket the owner cancelled reads "Discarded" (same as web).
  final bool cancelled;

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

  /// DEV-000225: APK build state (queued / building / failed) replaces the pending chip.
  final String? apkBuildState;
  final DateTime? apkBuildAt;
  final String? apkBuildReason;

  @override
  Widget build(BuildContext context) {
    // Release chips (Web live / APK) show from Approved on.
    final closed = status == TicketStatus.approved || status == TicketStatus.live || status == TicketStatus.closed;
    final settled = !(status == TicketStatus.closed && cancelled) && (status == TicketStatus.live || status == TicketStatus.closed);
    Widget releaseChip(String s, {required bool web}) {
      final label = web
          ? switch (s) { 'live' => 'Web live ✓', 'pending' => 'Web live pending', 'unknown' => 'Web: not recorded', _ => 'Web: not needed' }
          : switch (s) { 'live' => 'APK ready ✓', 'pending' => 'APK pending', 'later' => 'APK: later', 'unknown' => 'APK: not recorded', _ => 'APK: not needed' };
      return Tag(label, s == 'live' ? Colors.green : (s == 'pending' ? Colors.amber.shade800 : Colors.grey));
    }

    final building = releaseApk == 'pending' && apkBuildState != null && apkBuildState != 'ready';
    final buildChip = Tag(
      switch (apkBuildState) {
        'queued' => 'APK queued',
        'building' => 'APK building${apkBuildAt != null ? ' · ${limitTime(apkBuildAt)}' : ''}',
        _ => 'APK failed${apkBuildReason != null ? ': ${apkBuildReason!.length > 60 ? apkBuildReason!.substring(0, 60) : apkBuildReason}' : ''}',
      },
      apkBuildState == 'failed' ? Colors.red : Colors.amber.shade800,
    );

    return Wrap(
      spacing: 4,
      runSpacing: 4,
      alignment: WrapAlignment.end,
      crossAxisAlignment: WrapCrossAlignment.center,
      children: [
        // DEV-000193: the ticket being deployed right now reads "Deploying" instead of Approved.
        if (status == TicketStatus.approved && queueRunning)
          Tag('Deploying', Colors.amber.shade800)
        else if (status == TicketStatus.closed && cancelled)
          Tag(TicketTab.discarded.label, TicketTab.discarded.color)
        else
          Tag(status == TicketStatus.inProcess && limitWait != null ? 'Waiting for limit reset · ${limitTime(limitWait)}' : ticketStatusText(status.name, holdReason), status.color),
        if (status == TicketStatus.approved && !queueRunning && queuePos != null) Tag('Deploy #$queuePos', Colors.blue),
        // Live / Closed always show BOTH chips (same words as web); Approved shows only what is recorded.
        // DEV-000225: a queued / building / failed APK build replaces the APK chip.
        if (closed && settled) ...[
          releaseChip(releaseWeb ?? (hasTask ? 'unknown' : 'none'), web: true),
          if (building) buildChip else releaseChip(releaseApk == 'pending' || releaseApk == 'live' ? releaseApk! : (apkLater ? 'later' : (releaseApk ?? (apkChoice == 'none' || !hasTask ? 'none' : 'unknown'))), web: false),
        ] else ...[
          if (closed && releaseWeb != null) releaseChip(releaseWeb!, web: true),
          if (closed && releaseApk != null) building ? buildChip : releaseChip(releaseApk!, web: false),
        ],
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
