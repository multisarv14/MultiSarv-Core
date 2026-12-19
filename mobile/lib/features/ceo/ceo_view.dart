import 'dart:async';
import 'dart:io';
import 'dart:math';

import 'package:file_picker/file_picker.dart';
import 'package:mime/mime.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../app/locator.dart';
import '../../app/theme.dart';
import '../../app/ui.dart';
import '../../core/backend.dart';
import '../../core/ist.dart';
import '../../data/ceo_repository.dart';
import '../../data/ticket_repository.dart';
import '../projects/projects_view.dart' show ProjectLogo;
import '../tickets/pick_bar.dart';
import '../../services/session_service.dart';
import 'changes_card.dart';
import 'mic_button.dart';
import 'pick_chips.dart';
import 'usage_panel.dart';

/// CEO agent — ChatGPT sarkha: davikade drawer madhe chats, madhe chat, khali message box.
/// Web `src/pages/master/Ceo.tsx` sarkhech. Claude key ani navin project web Settings madhun.
class CeoView extends StatefulWidget {
  const CeoView({super.key});

  @override
  State<CeoView> createState() => _CeoViewState();
}

class _CeoViewState extends State<CeoView> {
  final _repo = CeoRepository();
  final _subs = <StreamSubscription<Object?>>[];
  List<CeoTask>? _tasks;
  List<CeoProject> _projects = const [];

  /// Dev tickets by id — the ONE status source (DEV-000192): every row shows its ticket's status and tab.
  Map<String, Ticket> _tickets = const {};
  bool _hasKey = true;
  CeoUsage? _usage;
  String? _selected;

  @override
  void initState() {
    super.initState();
    // Project Access: only Master reads the Sarvi collections directly; everyone else gets their projects only.
    final master = locator<SessionService>().me.master;
    _subs
      ..add(_repo.tasks(master: master).listen((v) => setState(() => _tasks = v), onError: (_) => setState(() => _tasks = const [])))
      ..add(_repo.projects(master: master).listen((v) => setState(() => _projects = v), onError: (_) {}))
      ..add(
        locator<TicketRepository>()
            .tickets(TicketKind.dev, master: master)
            .listen((v) => setState(() => _tickets = {for (final t in v) t.id: t}), onError: (_) {}),
      )
      ..add(_repo.hasKey().listen((v) => setState(() => _hasKey = v), onError: (_) {}))
      ..add(_repo.usage().listen((v) => setState(() => _usage = v), onError: (_) {}));
  }

  @override
  void dispose() {
    for (final s in _subs) {
      s.cancel();
    }
    super.dispose();
  }

  CeoTask? get _task => _tasks?.where((x) => x.id == _selected).firstOrNull;

  void _open(String? id) => setState(() => _selected = id);

  @override
  Widget build(BuildContext context) {
    final task = _task;
    return Scaffold(
      backgroundColor: Wa.bg(context),
      appBar: AppBar(
        titleSpacing: 0,
        // Back arrow first (returns to the previous screen / tab), then New chat; the chats menu is on the right (end drawer). System back closes the drawer
        // first (Scaffold does that itself), otherwise it leaves this screen.
        automaticallyImplyLeading: false,
        leadingWidth: Sp.touch * 2 + Sp.sm,
        leading: Row(
          children: [
            const SizedBox(width: Sp.xs),
            IconButton(tooltip: 'Back', icon: const Icon(Icons.arrow_back_rounded), onPressed: () => Navigator.of(context).maybePop()),
            IconButton(tooltip: 'New chat', icon: const Icon(Icons.edit_square), onPressed: () => _open(null)),
          ],
        ),
        title: Text(
          task == null ? 'Sarvi' : _clean(task.command),
          maxLines: 1,
          overflow: TextOverflow.ellipsis,
          style: Ty.screenTitle.copyWith(color: Wa.text(context)),
        ),
        actions: [Builder(builder: (c) => IconButton(tooltip: 'Chats', icon: const Icon(Icons.menu_rounded), onPressed: () => Scaffold.of(c).openEndDrawer()))],
      ),
      endDrawer: Drawer(
        backgroundColor: Wa.bg(context),
        child: SafeArea(
          child: Builder(
            builder: (dc) => _ChatList(
              repo: _repo,
              tasks: _tasks,
              tickets: _tickets,
              projects: _projects,
              selected: _selected,
              usage: _usage,
              onSelect: (id) {
                Navigator.of(dc).pop();
                _open(id);
              },
            ),
          ),
        ),
      ),
      body: SafeArea(
        top: false,
        child: task == null
            ? _NewChat(repo: _repo, projects: _projects, hasKey: _hasKey, usage: _usage, onSent: _open)
            : _TaskChat(key: ValueKey(task.id), repo: _repo, task: task, ticket: task.ticketId == null ? null : _tickets[task.ticketId], projects: _projects, usage: _usage),
      ),
    );
  }
}

final _ansi = RegExp(r'(?:\x1B)?\[(?:\d{1,3}(?:;\d{1,3})*)?[mK]');
final _inlineMark = RegExp(r'\*\*(.+?)\*\*|`([^`\n]+)`');

/// Display only: drops terminal colour codes (ESC[1m, [1m, [0m ...) and stray ``` fences. Stored text is never changed.
String _clean(String s) => s.replaceAll(_ansi, '').replaceAll('```', '');

/// Display only: **bold** becomes bold text and `code` becomes monospace, so no raw ** or backticks show.
TextSpan _inline(String text, TextStyle base) {
  final s = _clean(text);
  final spans = <InlineSpan>[];
  var at = 0;
  for (final m in _inlineMark.allMatches(s)) {
    if (m.start > at) spans.add(TextSpan(text: s.substring(at, m.start)));
    if (m.group(1) != null) {
      spans.add(TextSpan(text: m.group(1), style: const TextStyle(fontWeight: FontWeight.w700)));
    } else {
      spans.add(TextSpan(text: m.group(2), style: Ty.body.copyWith(fontFamily: 'monospace')));
    }
    at = m.end;
  }
  if (at < s.length) spans.add(TextSpan(text: s.substring(at)));
  // Unpaired markers left over (for example a lone **) are removed too.
  return TextSpan(style: base, children: [for (final sp in spans) sp is TextSpan && sp.children == null && sp.text != null ? TextSpan(text: sp.text!.replaceAll('**', ''), style: sp.style) : sp]);
}

String _projectName(List<CeoProject> ps, String? id) => id == null ? '' : (ps.where((p) => p.id == id).firstOrNull?.name ?? id);

String _ago(DateTime? d) {
  if (d == null) return '';
  final m = DateTime.now().difference(d).inMinutes;
  if (m < 1) return 'now';
  if (m < 60) return '${m}m';
  if (m < 60 * 24) return '${m ~/ 60}h';
  // Older than a week: the same list date as everywhere else ('07 Dec' this year, '07 Dec 2025' older).
  if (m >= 60 * 24 * 7) return istListDate(d);
  return '${m ~/ (60 * 24)}d';
}

/// The Approved tab shows the deploy controls: READY TO DEPLOY (approved, waits for "Deploy approved") and PENDING DEPLOY
/// (merged, waits for Web live / APK) per project. Every other tab is a plain list (DEV-000192).
const _sections = [('ready', 'READY TO DEPLOY'), ('pending', 'PENDING DEPLOY')];
const _sectionsKey = 'sarvi.listSections';

/// Section of a task on the Approved tab (null = plain row) and the release buttons its project header needs.
({String? sec, bool web, bool apk}) _sectionOf(CeoTask t, List<CeoProject> ps) {
  if (t.kind != 'command') return (sec: null, web: false, apk: false);
  if (t.status == 'approved') return (sec: 'ready', web: false, apk: false);
  if (t.status == 'deployed') {
    final p = ps.where((p) => p.id == t.projectId).firstOrNull;
    final web = p?.web == true && t.webReleasePending;
    final apk = p?.mobile == true && t.apkReleasePending;
    if (web || apk) return (sec: 'pending', web: web, apk: apk);
  }
  return (sec: null, web: false, apk: false);
}

final _ticketPrefix = RegExp(r'^\s*(?:(?:dev|client)\s+ticket\s+)?[A-Z]{3}-\d+\s*[:\-–—]\s*', caseSensitive: false);

/// Short row title: the ticket title when known, else the first line of the prompt, cut short. A leading
/// "Dev ticket DEV-000183:" is dropped — the ticket number already shows beside the title.
String _shortTitle(CeoTask t, [Ticket? ticket]) {
  final raw = ticket?.title ?? _clean(t.command).split('\n').first;
  final s = raw.replaceAll('**', '').replaceAll('`', '').trim().replaceFirst(_ticketPrefix, '');
  return s.length > 70 ? '${s.substring(0, 67)}…' : s;
}

const _noProject = '__none';

class _ChatList extends StatefulWidget {
  const _ChatList({required this.repo, required this.tasks, required this.tickets, required this.projects, required this.selected, required this.usage, required this.onSelect});
  final CeoUsage? usage;
  final CeoRepository repo;
  final List<CeoTask>? tasks;

  /// Dev tickets by id — the status source of every row.
  final Map<String, Ticket> tickets;
  final List<CeoProject> projects;
  final String? selected;
  final void Function(String? id) onSelect;

  @override
  State<_ChatList> createState() => _ChatListState();
}

class _ChatListState extends State<_ChatList> {
  String _project = '';
  /// The owner's button; null = not chosen yet (the first button that has chats is shown).
  TicketPick? _chosen;
  String _q = '';
  // The deploy-control sections of the Approved tab; what the CEO collapses is remembered.
  final Map<String, bool> _open = {'ready': true, 'pending': true};

  @override
  void initState() {
    super.initState();
    SharedPreferences.getInstance().then((p) {
      final saved = p.getStringList(_sectionsKey);
      if (saved == null || !mounted) return;
      setState(() {
        for (final k in _open.keys) {
          _open[k] = saved.contains(k);
        }
      });
    });
  }

  void _toggle(String key) {
    setState(() => _open[key] = !(_open[key] ?? false));
    SharedPreferences.getInstance().then((p) => p.setStringList(_sectionsKey, [for (final e in _open.entries) if (e.value) e.key]));
  }

  List<CeoProject> get projects => widget.projects;
  String? get selected => widget.selected;
  void Function(String? id) get onSelect => widget.onSelect;

  bool _inProject(CeoTask t, String p) => p.isEmpty || (p == _noProject ? t.projectId == null : t.projectId == p);
  bool _inSearch(CeoTask t) {
    final q = _q.trim().toLowerCase();
    return q.isEmpty || t.command.toLowerCase().contains(q) || (t.ticketId ?? '').toLowerCase().contains(q) || (widget.tickets[t.ticketId]?.title ?? '').toLowerCase().contains(q) || _projectName(projects, t.projectId).toLowerCase().contains(q);
  }

  /// Searchable project list (bottom sheet). Names only — the counts live on the tabs.
  Future<void> _pickProject(List<(String, String)> options) async {
    final picked = await showModalBottomSheet<String>(
      context: context,
      isScrollControlled: true,
      showDragHandle: true,
      builder: (ctx) {
        var q = '';
        return StatefulBuilder(
          builder: (ctx, setS) {
            final list = [for (final o in options) if (q.isEmpty || o.$2.toLowerCase().contains(q)) o];
            return Padding(
              padding: EdgeInsets.only(bottom: MediaQuery.of(ctx).viewInsets.bottom),
              child: SizedBox(
                height: MediaQuery.of(ctx).size.height * 0.6,
                child: Column(
                  children: [
                    const SheetHeader('Project'),
                    Padding(
                      padding: const EdgeInsets.fromLTRB(Sp.side, 0, Sp.side, Sp.sm),
                      // The keyboard opens only when the field is tapped.
                      child: TextField(
                        onChanged: (v) => setS(() => q = v.trim().toLowerCase()),
                        decoration: const InputDecoration(hintText: 'Search projects', prefixIcon: Icon(Icons.search, size: 20)),
                      ),
                    ),
                    Expanded(
                      child: ListView(
                        children: [
                          for (final o in list)
                            SheetOption(
                              icon: o.$1.isEmpty || o.$1 == _noProject ? Icons.folder_copy_outlined : null,
                              leading: o.$1.isEmpty || o.$1 == _noProject ? null : ProjectLogo(projectId: o.$1, name: o.$2, size: 28),
                              label: o.$2,
                              selected: o.$1 == _project,
                              onTap: () => Navigator.pop(ctx, o.$1),
                            ),
                        ],
                      ),
                    ),
                  ],
                ),
              ),
            );
          },
        );
      },
    );
    if (picked != null) setState(() => _project = picked);
  }

  Widget _groupHeader(String key, String label, int n, bool open) => InkWell(
    onTap: () => _toggle(key),
    child: ConstrainedBox(
      constraints: const BoxConstraints(minHeight: Sp.touch),
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: Sp.side),
        child: Row(
          children: [
            Icon(open ? Icons.expand_more : Icons.chevron_right, size: 18, color: Wa.muted(context)),
            const SizedBox(width: Sp.xs),
            Text(label, style: Ty.label.copyWith(color: Wa.muted(context))),
            const SizedBox(width: 6),
            Text('$n', style: Ty.small.copyWith(fontWeight: FontWeight.w600, color: Wa.muted(context))),
          ],
        ),
      ),
    ),
  );

  /// Deploy queue numbers (1..N per project), rebuilt on every build from the task list.
  Map<String, ({int pos, int total})> _queue = const {};

  Widget _row(CeoTask x) {
    final on = x.id == selected;
    final q = _queue[x.id];
    // No buttons on rows (Web live / APK sit on the project header). The status is the ticket's own, "Hold - Fix Error"
    // included; only the two Sarvi-only waiting states keep their own wording.
    final ticket = x.ticketId == null ? null : widget.tickets[x.ticketId];
    final tab = ceoTaskTab(x, ticket);
    final own = x.status == 'waitingLimit' || x.status == 'deploying';
    var label = own ? ceoStatusText(x.status, x.limitResetAt, x.deployCurrent) : (tab == TicketTab.hold ? ticketStatusText('hold', ticket?.holdReason) : tab.label);
    // Merged but not released yet: the ticket stays Approved and says what is pending (never "Live" early).
    if (!own && tab == TicketTab.approved && ticket != null) {
      if (ticket.releaseWeb == 'pending') label += ' · Web live pending';
      if (ticket.releaseApk == 'pending') label += ' · APK pending';
    }
    final color = own ? Colors.amber : tab.color;
    final muted = Wa.muted(context);
    final age = _ago(x.createdAt);
    // Plain text row (no icon / avatar): line 1 = ticket number + title, line 2 = status [- action] · project · age.
    // No buttons on rows. The ticket number shows once.
    return Material(
      color: on ? Wa.accent.withValues(alpha: .08) : Colors.transparent,
      child: InkWell(
        onTap: () => onSelect(x.id),
        child: ConstrainedBox(
          constraints: const BoxConstraints(minHeight: Sp.touch),
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: Sp.side, vertical: Sp.sm),
            child: Row(
              children: [
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text.rich(
                        TextSpan(
                          children: [
                            if (q != null) TextSpan(text: '#${q.pos}  ', style: const TextStyle(color: Wa.accent, fontWeight: FontWeight.w700)),
                            if (x.ticketId != null) TextSpan(text: '${x.ticketId}  ', style: TextStyle(color: muted, fontWeight: FontWeight.w600)),
                            TextSpan(text: _shortTitle(x, ticket)),
                          ],
                        ),
                        maxLines: 2,
                        overflow: TextOverflow.ellipsis,
                        style: Ty.title.copyWith(color: Wa.text(context)),
                      ),
                      if (q != null)
                        Text(
                          '${x.status == 'deploying' ? (x.deployCurrent ? 'Deploying now' : 'Waiting in the deploy queue') : 'Deploy #${q.pos} of ${q.total}'}${(x.queueReason ?? '').isEmpty ? '' : ' · ${x.queueReason}'}',
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: Ty.caption.copyWith(color: muted),
                        ),
                      const SizedBox(height: 2),
                      Text.rich(
                        TextSpan(
                          children: [
                            TextSpan(text: label, style: TextStyle(color: color.withValues(alpha: 1), fontWeight: FontWeight.w600)),
                            const TextSpan(text: ' · '),
                            if (x.projectId != null) ...[
                              WidgetSpan(alignment: PlaceholderAlignment.middle, child: ProjectLogo(projectId: x.projectId!, name: _projectName(projects, x.projectId), size: 14)),
                              const TextSpan(text: ' '),
                            ],
                            TextSpan(text: '${x.projectId != null ? _projectName(projects, x.projectId) : 'No project'}${age.isEmpty ? '' : ' · $age'}'),
                          ],
                        ),
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: Ty.caption.copyWith(color: muted),
                      ),
                    ],
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  String? _releasing;

  /// One release ships every merged task of the project, so there is one Web live / APK button per project.
  Future<void> _release(CeoTask task, String action) async {
    final live = action == 'live';
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(live ? 'Make web live' : 'Production APK'),
        content: Text(
          live
              ? 'Deploys the current production branch of ${_projectName(projects, task.projectId)} to the website. All merged tasks of this project go live together.'
              : 'Builds one production APK of ${_projectName(projects, task.projectId)} with all merged tasks.',
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Cancel')),
          FilledButton(onPressed: () => Navigator.pop(ctx, true), child: Text(live ? 'Make web live' : 'Build APK')),
        ],
      ),
    );
    if (ok != true) return;
    setState(() => _releasing = '${task.projectId}:$action');
    try {
      await widget.repo.action(task.id, action);
    } catch (e) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(errorText(e))));
    } finally {
      if (mounted) setState(() => _releasing = null);
    }
  }

  /// "Deploy approved (N)": one batch for the whole project. N counts every approved task of it (search does not change it).
  Future<void> _deployApproved(String projectId) async {
    final approved = [for (final t in widget.tasks ?? const <CeoTask>[]) if (t.kind == 'command' && t.status == 'approved' && t.projectId == projectId) t];
    final n = approved.length;
    // DEV-000168: manual steps of the batch; confirming sends them (the server refuses the batch without it).
    final steps = [for (final t in approved) ...t.manualSteps];
    final name = _projectName(projects, projectId);
    final branch = projects.where((p) => p.id == projectId).firstOrNull?.branch ?? 'main';
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text('Deploy approved ($n)'),
        content: SingleChildScrollView(
          child: Text(
            '$name: Sarvi deploys the approved tickets one at a time, in queue order (#1 first). For each one it fetches the latest $branch, rebases the ticket on it, runs the checks, pushes and deploys the backend if needed. '
            'A ticket with a conflict (file names shown) or a failing check goes to Hold and the queue moves on to the next number. Deployed tickets close by themselves. Web live and APK stay separate buttons.'
            '${steps.isEmpty ? '' : '\n\nManual steps for this deploy — do the "Before deploy" ones first:\n${steps.map((s) => '• $s').join('\n')}'}',
          ),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Cancel')),
          FilledButton(onPressed: () => Navigator.pop(ctx, true), child: Text(steps.isEmpty ? 'Deploy approved ($n)' : 'Steps checked — deploy')),
        ],
      ),
    );
    if (ok != true) return;
    setState(() => _releasing = '$projectId:deploy');
    try {
      await widget.repo.deployApproved(projectId, confirmSteps: steps.isNotEmpty);
    } catch (e) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(errorText(e))));
    } finally {
      if (mounted) setState(() => _releasing = null);
    }
  }

  /// [onTap] null = disabled (e.g. a deploy is already running for the project).
  Widget _projectBtn(String label, String key, VoidCallback? onTap) => TextButton(
    style: TextButton.styleFrom(padding: const EdgeInsets.symmetric(horizontal: 10), minimumSize: const Size(0, Sp.touch)),
    onPressed: _releasing != null ? null : onTap,
    child: Text(_releasing == key ? '…' : label, style: Ty.small.copyWith(fontWeight: FontWeight.w700)),
  );

  /// One section's body: "Nothing here" when empty; PENDING DEPLOY rows are grouped by project.
  List<Widget> _sectionBody(String key, List<({CeoTask task, ({String? sec, bool web, bool apk}) info})> items) {
    if (items.isEmpty) {
      return [Padding(padding: const EdgeInsets.fromLTRB(Sp.side, 4, Sp.side, Sp.sm), child: Text('Nothing here', style: Ty.small.copyWith(color: Wa.muted(context))))];
    }
    if (key != 'pending' && key != 'ready') return [for (final r in items) _row(r.task)];
    // READY TO DEPLOY and PENDING DEPLOY: grouped by project, with the project's own buttons on the header.
    final ids = {for (final r in items) r.task.projectId ?? _noProject}.toList()..sort((a, b) => _projectName(projects, a == _noProject ? null : a).toLowerCase().compareTo(_projectName(projects, b == _noProject ? null : b).toLowerCase()));
    return [
      for (final id in ids) ...() {
        final mine = items.where((r) => (r.task.projectId ?? _noProject) == id).toList();
        if (key == 'ready') mine.sort((a, b) => (_queue[a.task.id]?.pos ?? 1 << 30).compareTo(_queue[b.task.id]?.pos ?? 1 << 30));
        final deploying = [for (final t in widget.tasks ?? const <CeoTask>[]) if (t.kind == 'command' && t.status == 'deploying' && t.projectId == id) t].isNotEmpty;
        final name = _projectName(projects, id == _noProject ? null : id);
        final webTask = mine.where((r) => r.info.web).map((r) => r.task).firstOrNull;
        final apkTask = mine.where((r) => r.info.apk).map((r) => r.task).firstOrNull;
        // A ticket on Hold is never deployed (the server skips it too), so it is not counted.
        final approved = [
          for (final t in widget.tasks ?? const <CeoTask>[])
            if (t.kind == 'command' && t.status == 'approved' && t.projectId == id && widget.tickets[t.ticketId]?.status != TicketStatus.hold) t,
        ].length;
        return <Widget>[
          Padding(
            padding: const EdgeInsets.fromLTRB(Sp.side, 2, Sp.sm, 2),
            child: Row(
              children: [
                Expanded(
                  child: Text(
                    key == 'pending' ? '${name.isEmpty ? 'No project' : name} (${mine.length})' : (name.isEmpty ? 'No project' : name),
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: Ty.caption.copyWith(fontWeight: FontWeight.w700, color: Wa.text(context)),
                  ),
                ),
                if (key == 'ready' && id != _noProject) _projectBtn('Deploy approved ($approved)', '$id:deploy', deploying ? null : () => _deployApproved(id)),
                if (webTask != null) _projectBtn('Web live', '$id:live', () => _release(webTask, 'live')),
                if (apkTask != null) _projectBtn('APK', '$id:apk', () => _release(apkTask, 'apk')),
              ],
            ),
          ),
          for (final r in mine) _row(r.task),
        ];
      }(),
    ];
  }

  @override
  Widget build(BuildContext context) {
    final all = widget.tasks;
    _queue = CeoTask.queuePositions(all ?? const <CeoTask>[]);
    // One row per ticket (its newest Sarvi task, as the ticket follows that one); chats without a ticket each have a row.
    final newest = <String, CeoTask>{};
    for (final t in all ?? const <CeoTask>[]) {
      final id = t.ticketId;
      if (id == null) continue;
      final o = newest[id];
      if (o == null || (t.updatedAt ?? t.createdAt ?? DateTime(0)).isAfter(o.updatedAt ?? o.createdAt ?? DateTime(0))) newest[id] = t;
    }
    // ONE function decides what each tab lists for a project; tab counts and the list both use it (and the search), so a
    // number always equals the rows shown. The tab of a row is its ticket's tab — the same as on the Tickets screen.
    List<({CeoTask task, ({String? sec, bool web, bool apk}) info})> rowsFor(TicketPick pick, String project) {
      final mine = [
        for (final t in all ?? const <CeoTask>[])
          if ((t.ticketId == null || newest[t.ticketId] == t) && _inSearch(t) && _inProject(t, project))
            if (ceoTaskTab(t, t.ticketId == null ? null : widget.tickets[t.ticketId]) case final tab when pick.tabs.contains(tab))
              // Deploy sections (Pending deploy / Ready to deploy) exist for Approved rows only; every other row is plain.
              (task: t, info: tab == TicketTab.approved ? _sectionOf(t, projects) : (sec: null, web: false, apk: false)),
      ]..sort((a, b) => (b.task.updatedAt ?? b.task.createdAt ?? DateTime(0)).compareTo(a.task.updatedAt ?? a.task.createdAt ?? DateTime(0)));
      return mine;
    }
    final tabCount = {for (final p in TicketPick.values) p: rowsFor(p, _project).length};
    // Not chosen yet = the first button that has chats (never an empty one); the owner's own choice stays.
    final tab = _chosen ?? TicketPick.first((p) => tabCount[p] ?? 0);
    final tabRows = rowsFor(tab, _project);
    final ids = {for (final t in all ?? const <CeoTask>[]) if (t.projectId != null) t.projectId!};
    final projectChips = [
      ('', 'All projects'),
      for (final id in ids.toList()..sort((a, b) => _projectName(projects, a).toLowerCase().compareTo(_projectName(projects, b).toLowerCase()))) (id, _projectName(projects, id)),
      if (all?.any((t) => t.projectId == null) ?? false) (_noProject, 'No project'),
    ];
    final currentName = projectChips.firstWhere((c) => c.$1 == _project, orElse: () => projectChips.first).$2;
    final searching = _q.trim().isNotEmpty;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        // Rounded search bar (always visible) with the account avatar on the right.
        Padding(
          padding: const EdgeInsets.fromLTRB(Sp.side, Sp.sm, Sp.sm, 0),
          child: Container(
            height: 48,
            decoration: BoxDecoration(color: Wa.surface2(context), borderRadius: BorderRadius.circular(Rad.pill)),
            padding: const EdgeInsets.only(left: Sp.lg, right: 2),
            child: Row(
              children: [
                Icon(Icons.search_rounded, size: 22, color: Wa.muted(context)),
                const SizedBox(width: Sp.md),
                Expanded(
                  child: TextField(
                    onChanged: (v) => setState(() => _q = v),
                    textInputAction: TextInputAction.search,
                    decoration: const InputDecoration(
                      hintText: 'Search chats',
                      filled: false,
                      isDense: true,
                      border: InputBorder.none,
                      enabledBorder: InputBorder.none,
                      focusedBorder: InputBorder.none,
                      contentPadding: EdgeInsets.symmetric(vertical: 14),
                    ),
                  ),
                ),
                const AccountAvatar(),
              ],
            ),
          ),
        ),
        // Project filter: one 44px pill, the chosen project stays across Active / Done / Discarded.
        Padding(
          padding: const EdgeInsets.fromLTRB(Sp.side, Sp.sm, Sp.side, Sp.xs),
          child: SizedBox(
            height: Sp.touch,
            child: OutlinedButton(
              style: OutlinedButton.styleFrom(
                padding: const EdgeInsets.symmetric(horizontal: Sp.md),
                minimumSize: const Size(0, Sp.touch),
                backgroundColor: _project.isEmpty ? Colors.transparent : Wa.accent.withValues(alpha: .1),
              ),
              onPressed: () => _pickProject(projectChips),
              child: Row(
                children: [
                  if (_project.isEmpty || _project == _noProject) const Icon(Icons.folder_copy_outlined, size: 18) else ProjectLogo(projectId: _project, name: currentName, size: 22),
                  const SizedBox(width: Sp.sm),
                  Expanded(child: Text(currentName, maxLines: 1, overflow: TextOverflow.ellipsis, style: Ty.caption.copyWith(fontWeight: FontWeight.w600))),
                  const Icon(Icons.expand_more, size: 20),
                ],
              ),
            ),
          ),
        ),
        // Same tabs, names, order and counts as the Tickets screen and web; small pills, the chosen project stays when switching tabs.
        TicketPickBar(selected: tab, counts: tabCount, onChanged: (p) => setState(() => _chosen = p)),
        Divider(height: 1, color: Wa.border(context)),
        Expanded(
          child: Stack(
            children: [
              Positioned.fill(
                child: all == null
              ? const LoadingState()
              : all.isEmpty
              ? const EmptyState(icon: Icons.smart_toy_outlined, title: 'No commands yet')
              : tabRows.isEmpty
              // One empty message only (never empty sections), with a button to each other tab that has chats.
              ? EmptyState(
                  icon: Icons.inbox_outlined,
                  title: _project.isEmpty ? 'Nothing here' : 'Nothing here for $currentName',
                  action: Wrap(
                    alignment: WrapAlignment.center,
                    spacing: Sp.sm,
                    children: [
                      for (final tb in TicketPick.values)
                        if (tb != tab && (tabCount[tb] ?? 0) > 0)
                          OutlinedButton(
                            onPressed: () => setState(() => _chosen = tb),
                            child: Text('${tabCount[tb]} in ${tb.label}'),
                          ),
                    ],
                  ),
                )
              : ListView(
                  padding: const EdgeInsets.only(bottom: fabClearance),
                  children: [
                    // Deploy controls (Approved tab only), then every other row of the tab.
                    for (final g in _sections)
                      ...() {
                        final items = tabRows.where((r) => r.info.sec == g.$1).toList();
                        if (items.isEmpty) return <Widget>[];
                        // A search opens every section, so a match is never hidden in a collapsed one.
                        final open = (_open[g.$1] ?? false) || searching;
                        return <Widget>[_groupHeader(g.$1, g.$2, items.length, open), if (open) ..._sectionBody(g.$1, items)];
                      }(),
                    for (final r in tabRows)
                      if (r.info.sec == null) _row(r.task),
                  ],
                ),
              ),
            ],
          ),
        ),
        Divider(height: 1, color: Wa.border(context)),
        UsagePanel(usage: widget.usage),
      ],
    );
  }
}

/// DEV-000172: Sarvi's Claude time of a job — `45s`, `3m 20s`, `1h 05m` (same text as the web panel).
String _jobTime(int ms) {
  final s = (ms / 1000).round().clamp(0, 1 << 31);
  if (s < 60) return '${s}s';
  final m = s ~/ 60;
  if (m < 60) return '${m}m ${(s % 60).toString().padLeft(2, '0')}s';
  return '${m ~/ 60}h ${(m % 60).toString().padLeft(2, '0')}m';
}

/// Khalcha message box — focus var accent border + glow, 📎 ne files, gol send button.
class _Composer extends StatefulWidget {
  const _Composer({
    required this.controller,
    required this.onSend,
    required this.sending,
    required this.hint,
    required this.drafts,
    required this.onDrafts,
    this.enabled = true,
    this.blocked = false,
    this.leading,
    this.tools,
    this.onStop,
    this.stopping = false,
    this.queueMode = false,
  });

  /// Model + effort chips, shown on their own row under the text so a phone never overlaps.
  final Widget? tools;

  /// Set while Sarvi works: shows a real Stop button.
  final VoidCallback? onStop;
  final bool stopping;

  /// Sarvi is busy: the send arrow queues the message and it goes out when the run ends.
  final bool queueMode;

  /// Cannot send yet (e.g. no project chosen).
  final bool blocked;
  final TextEditingController controller;
  final VoidCallback onSend;
  final bool sending;
  final bool enabled;
  final String hint;
  final Widget? leading;
  final List<CeoDraft> drafts;
  final ValueChanged<List<CeoDraft>> onDrafts;

  @override
  State<_Composer> createState() => _ComposerState();
}

class _ComposerState extends State<_Composer> {
  final _focus = FocusNode();

  @override
  void initState() {
    super.initState();
    _focus.addListener(() => setState(() {}));
  }

  @override
  void dispose() {
    _focus.dispose();
    super.dispose();
  }

  Future<void> _pick() async {
    final picked = await FilePicker.pickFiles();
    final next = [...widget.drafts];
    var skipped = false;
    for (final f in picked) {
      if (f.path == null) continue;
      final size = f.lengthSync() ?? File(f.path!).lengthSync();
      if (size > ceoMaxFile || size == 0) {
        skipped = true;
        continue;
      }
      if (next.length < ceoMaxFiles) next.add(CeoDraft(File(f.path!), f.name, size));
    }
    if (skipped && mounted) ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Attach up to 10 files of 25 MB each.')));
    widget.onDrafts(next);
  }

  @override
  Widget build(BuildContext context) {
    final focused = _focus.hasFocus;
    return Padding(
      padding: const EdgeInsets.fromLTRB(Sp.side, 4, Sp.side, Sp.md),
      child: AnimatedContainer(
        duration: const Duration(milliseconds: 200),
        curve: Curves.easeOut,
        decoration: BoxDecoration(
          color: Wa.surface2(context),
          borderRadius: BorderRadius.circular(Rad.sheet),
          border: Border.all(color: focused ? Wa.accent : Colors.transparent, width: focused ? 1.5 : 1),
        ),
        padding: const EdgeInsets.fromLTRB(6, 4, 8, 4),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            AnimatedSize(
              duration: const Duration(milliseconds: 200),
              child: widget.drafts.isEmpty
                  ? const SizedBox(width: double.infinity)
                  : Padding(
                      padding: const EdgeInsets.fromLTRB(6, 4, 0, 4),
                      child: _FileChips(
                        files: [
                          for (final d in widget.drafts)
                            (name: d.name, size: d.size, image: lookupMimeType(d.name)?.startsWith('image/') == true, file: d.file),
                        ],
                        onRemove: widget.sending ? null : (i) => widget.onDrafts([...widget.drafts]..removeAt(i)),
                      ),
                    ),
            ),
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 10),
              child: TextField(
                controller: widget.controller,
                focusNode: _focus,
                enabled: widget.enabled,
                minLines: 1,
                maxLines: 6,
                maxLength: 4000,
                textCapitalization: TextCapitalization.sentences,
                decoration: InputDecoration(
                  hintText: widget.hint,
                  border: InputBorder.none,
                  enabledBorder: InputBorder.none,
                  focusedBorder: InputBorder.none,
                  disabledBorder: InputBorder.none,
                  isDense: true,
                  counterText: '',
                  filled: false,
                ),
              ),
            ),
            Row(
              children: [
                IconButton(
                  tooltip: 'Attach files',
                  onPressed: widget.enabled && !widget.sending && widget.drafts.length < ceoMaxFiles ? _pick : null,
                  icon: const Icon(Icons.attach_file_rounded, size: 20),
                ),
                MicButton(controller: widget.controller, enabled: widget.enabled && !widget.sending),
                const Spacer(),
                if (widget.onStop != null)
                  Padding(
                    padding: const EdgeInsets.only(right: 6),
                    child: SizedBox(
                      width: Sp.touch,
                      height: Sp.touch,
                      child: IconButton.filled(
                        tooltip: 'Stop',
                        padding: EdgeInsets.zero,
                        style: IconButton.styleFrom(backgroundColor: Colors.red, disabledBackgroundColor: Colors.red.withValues(alpha: .4)),
                        onPressed: widget.stopping ? null : widget.onStop,
                        icon: widget.stopping
                            ? const SizedBox(width: 16, height: 16, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white))
                            : const Icon(Icons.stop_rounded, size: 20, color: Colors.white),
                      ),
                    ),
                  ),
                ValueListenableBuilder(
                  valueListenable: widget.controller,
                  builder: (_, v, _) {
                    final ok = widget.enabled && !widget.blocked && !widget.sending && v.text.trim().length >= 3;
                    return AnimatedScale(
                      scale: ok || widget.sending ? 1 : .92,
                      duration: const Duration(milliseconds: 180),
                      child: SizedBox(
                        width: Sp.touch,
                        height: Sp.touch,
                        child: IconButton.filled(
                          padding: EdgeInsets.zero,
                          style: IconButton.styleFrom(backgroundColor: Wa.accent, disabledBackgroundColor: widget.sending ? Wa.accent : Wa.border(context)),
                          onPressed: ok ? widget.onSend : null,
                          icon: widget.sending
                              ? const SizedBox(width: 16, height: 16, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white))
                              : Icon(widget.queueMode ? Icons.schedule_send_rounded : Icons.arrow_upward_rounded, size: 20, color: ok ? Colors.white : Wa.muted(context)),
                        ),
                      ),
                    );
                  },
                ),
              ],
            ),
            // Project chip and model / effort chips share one wrapping line, so no label is ever cut off.
            if (widget.tools != null || widget.leading != null)
              Padding(
                padding: const EdgeInsets.fromLTRB(6, 2, 6, 0),
                // One compact line that scrolls sideways instead of stacking into a tall block.
                child: SingleChildScrollView(
                  scrollDirection: Axis.horizontal,
                  child: Row(
                    children: [
                      ?widget.leading,
                      if (widget.leading != null && widget.tools != null) const SizedBox(width: Sp.sm),
                      ?widget.tools,
                    ],
                  ),
                ),
              ),
          ],
        ),
      ),
    );
  }
}

String _kb(int n) => n >= 1024 * 1024 ? '${(n / 1024 / 1024).toStringAsFixed(1)} MB' : '${(n / 1024).ceil()} KB';

typedef _Chip = ({String name, int size, bool image, File? file});

/// Files che chips — box madhe kadhta yeta, message madhe tap ne ughadta yeta.
class _FileChips extends StatelessWidget {
  const _FileChips({required this.files, this.onRemove, this.onOpen});
  final List<_Chip> files;
  final void Function(int i)? onRemove;
  final void Function(int i)? onOpen;

  @override
  Widget build(BuildContext context) => Wrap(
    spacing: 8,
    runSpacing: 8,
    children: [
      for (final (i, f) in files.indexed)
        Stack(
          clipBehavior: Clip.none,
          children: [
            Material(
              color: Wa.surface(context),
              shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(14),
                side: BorderSide(color: Wa.border(context)),
              ),
              child: InkWell(
                borderRadius: BorderRadius.circular(14),
                onTap: onOpen == null ? null : () => onOpen!(i),
                child: Padding(
                  padding: const EdgeInsets.fromLTRB(6, 6, 12, 6),
                  child: Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      ClipRRect(
                        borderRadius: BorderRadius.circular(9),
                        child: f.image && f.file != null
                            ? Image.file(f.file!, width: 36, height: 36, fit: BoxFit.cover)
                            : Container(
                                width: 36,
                                height: 36,
                                color: Wa.accent.withValues(alpha: .1),
                                child: Icon(f.image ? Icons.image_outlined : Icons.description_outlined, size: 18, color: Wa.accent),
                              ),
                      ),
                      const SizedBox(width: 8),
                      ConstrainedBox(
                        constraints: const BoxConstraints(maxWidth: 150),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            Text(
                              f.name,
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: Ty.caption.copyWith(fontWeight: FontWeight.w600),
                            ),
                            Text(_kb(f.size), style: Ty.small.copyWith(color: Wa.muted(context))),
                          ],
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            ),
            if (onRemove != null)
              Positioned(
                top: -6,
                right: -6,
                child: GestureDetector(
                  onTap: () => onRemove!(i),
                  child: Container(
                    width: 20,
                    height: 20,
                    decoration: BoxDecoration(color: Wa.text(context), shape: BoxShape.circle),
                    child: Icon(Icons.close, size: 12, color: Wa.surface(context)),
                  ),
                ),
              ),
          ],
        ),
    ],
  );
}

/// "CEO lihitoy…" — teen udya marnare thipke.
class _Dots extends StatefulWidget {
  const _Dots();
  @override
  State<_Dots> createState() => _DotsState();
}

class _DotsState extends State<_Dots> with SingleTickerProviderStateMixin {
  late final _c = AnimationController(vsync: this, duration: const Duration(milliseconds: 900))..repeat();

  @override
  void dispose() {
    _c.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => AnimatedBuilder(
    animation: _c,
    builder: (_, _) => Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        for (var i = 0; i < 3; i++)
          Transform.translate(
            offset: Offset(0, -3 * sin(((_c.value - i * .15) % 1) * pi).clamp(0, 1)),
            child: Container(
              width: 6,
              height: 6,
              margin: const EdgeInsets.symmetric(horizontal: 2),
              decoration: BoxDecoration(color: Wa.muted(context), shape: BoxShape.circle),
            ),
          ),
      ],
    ),
  );
}

class _NewChat extends StatefulWidget {
  const _NewChat({required this.repo, required this.projects, required this.hasKey, required this.usage, required this.onSent});
  final CeoUsage? usage;
  final CeoRepository repo;
  final List<CeoProject> projects;
  final bool hasKey;
  final void Function(String id) onSent;

  @override
  State<_NewChat> createState() => _NewChatState();
}

class _NewChatState extends State<_NewChat> {
  final _text = TextEditingController();
  final _pick = CeoPick();
  String? _project;
  String? _sending;
  List<CeoDraft> _drafts = const [];

  @override
  void dispose() {
    _text.dispose();
    _pick.dispose();
    super.dispose();
  }

  Future<void> _send() async {
    // 5-hour limit nearly full → ask first (Start after reset / Start anyway), never start silently.
    final after = await askLimit(context, widget.usage);
    if (after == null || !mounted) return;
    setState(() => _sending = _text.text.trim());
    try {
      final files = await widget.repo.upload(_drafts);
      final id = await widget.repo.send(_text.text.trim(), _project, files: files, model: _pick.model, effort: _pick.effort, startAfterReset: after);
      _text.clear();
      _drafts = const [];
      widget.onSent(id);
    } catch (e) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(errorText(e))));
    } finally {
      if (mounted) setState(() => _sending = null);
    }
  }

  @override
  Widget build(BuildContext context) {
    final sending = _sending;
    return Column(
      children: [
        if (sending != null)
          Expanded(
            child: ListView(
              padding: const EdgeInsets.fromLTRB(16, 16, 16, 8),
              children: [
                if (_drafts.isNotEmpty)
                  Align(
                    alignment: Alignment.centerRight,
                    child: Padding(
                      padding: const EdgeInsets.only(bottom: 8),
                      child: _FileChips(
                        files: [
                          for (final d in _drafts) (name: d.name, size: d.size, image: lookupMimeType(d.name)?.startsWith('image/') == true, file: d.file),
                        ],
                      ),
                    ),
                  ),
                _Bubble(text: sending),
                const Row(children: [_Avatar(), SizedBox(width: 12), _Dots()]),
              ],
            ),
          )
        else
          Expanded(
            child: Center(
              child: SingleChildScrollView(
                padding: const EdgeInsets.all(28),
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Container(
                      width: 52,
                      height: 52,
                      decoration: BoxDecoration(color: Wa.accent.withValues(alpha: .1), borderRadius: BorderRadius.circular(16)),
                      child: const Icon(Icons.smart_toy_outlined, color: Wa.accent, size: 28),
                    ),
                    const SizedBox(height: 16),
                    const Text(
                      'What should we build today?',
                      textAlign: TextAlign.center,
                      style: Ty.hero,
                    ),
                    const SizedBox(height: 8),
                    Text(
                      'Describe the change. Sarvi works on a separate branch, shows a preview and deploys only after you approve.',
                      textAlign: TextAlign.center,
                      style: Ty.body.copyWith(color: Wa.muted(context)),
                    ),
                    if (!widget.hasKey) ...[
                      const SizedBox(height: 14),
                      Container(
                        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
                        decoration: BoxDecoration(color: Colors.amber.withValues(alpha: .12), borderRadius: BorderRadius.circular(20)),
                        child: Text('Add a Claude key in the web panel Settings to start.', style: Ty.caption.copyWith(color: const Color(0xFFB45309))),
                      ),
                    ],
                  ],
                ),
              ),
            ),
          ),
        _Composer(
          controller: _text,
          onSend: _send,
          blocked: _project == null,
          sending: sending != null,
          drafts: _drafts,
          onDrafts: (v) => setState(() => _drafts = v),
          hint: 'Message Sarvi…',
          tools: PickChips(pick: _pick, enabled: sending == null),
          leading: Container(
              constraints: const BoxConstraints(minHeight: 36),
              padding: const EdgeInsets.symmetric(horizontal: Sp.md),
              decoration: BoxDecoration(color: Wa.bg(context), borderRadius: BorderRadius.circular(Rad.pill), border: Border.all(color: Wa.border(context))),
              child: DropdownButtonHideUnderline(
                child: DropdownButton<String?>(
                  value: _project,
                  isDense: true,
                  // The chip takes the width its label needs: 'Project (required)' is always shown in full.
                  hint: Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Icon(Icons.folder_copy_outlined, size: 16, color: Wa.muted(context)),
                      const SizedBox(width: 6),
                      Text('Project (required)', maxLines: 1, style: Ty.caption.copyWith(color: Wa.muted(context), fontWeight: FontWeight.w600)),
                    ],
                  ),
                  style: Ty.caption.copyWith(color: Wa.text(context), fontWeight: FontWeight.w600),
                  items: [
                    const DropdownMenuItem(value: null, enabled: false, child: Text('Select project (required)')),
                    for (final p in widget.projects)
                      DropdownMenuItem(
                        value: p.id,
                        child: Row(mainAxisSize: MainAxisSize.min, children: [ProjectLogo(projectId: p.id, name: p.name, size: 20), const SizedBox(width: 8), Text(p.name)]),
                      ),
                  ],
                  selectedItemBuilder: (ctx) => [
                    const SizedBox.shrink(),
                    for (final p in widget.projects)
                      Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          ProjectLogo(projectId: p.id, name: p.name, size: 18),
                          const SizedBox(width: 6),
                          Text(p.name, maxLines: 1),
                        ],
                      ),
                  ],
                  onChanged: (v) => setState(() => _project = v),
                ),
              ),
            ),
        ),
      ],
    );
  }
}

class _TaskChat extends StatefulWidget {
  const _TaskChat({super.key, required this.repo, required this.task, required this.ticket, required this.projects, required this.usage});
  final CeoUsage? usage;
  final CeoRepository repo;
  final CeoTask task;

  /// The ticket this chat belongs to (null = none or not loaded yet).
  final Ticket? ticket;
  final List<CeoProject> projects;

  @override
  State<_TaskChat> createState() => _TaskChatState();
}

class _TaskChatState extends State<_TaskChat> {
  final _text = TextEditingController();
  final _scroll = ScrollController();
  StreamSubscription<List<CeoEvent>>? _sub;
  StreamSubscription<List<CeoChange>>? _changesSub;
  List<CeoEvent>? _events;
  List<CeoChange> _changes = const [];
  String? _acting;
  List<CeoDraft> _drafts = const [];
  final _pick = CeoPick();

  /// Message typed while Sarvi works. Held on this screen only; it goes out when the run ends.
  String? _queued;
  bool _queuedAfter = false;
  List<CeoDraft> _queuedDrafts = const [];

  @override
  void initState() {
    super.initState();
    _sub = widget.repo.events(widget.task.id).listen((v) {
      setState(() => _events = v);
      _toEnd();
    });
    _changesSub = widget.repo.changes(widget.task.id).listen((v) {
      if (mounted) setState(() => _changes = v);
    }, onError: (_) {});
  }

  @override
  void didUpdateWidget(_TaskChat old) {
    super.didUpdateWidget(old);
    if (old.task.progress != widget.task.progress) _toEnd();
    _flushQueue();
  }

  /// A finished / discarded chat whose ticket is still open (not Closed, Live or Discarded) can be answered: the reply
  /// starts new work on the ticket (same as the web).
  bool get _reopenable {
    final tk = widget.ticket;
    return !widget.task.busy && tk != null && tk.status != TicketStatus.closed && tk.status != TicketStatus.live && const {'rejected', 'done'}.contains(widget.task.status);
  }

  bool get _canChange => widget.task.canChange || _reopenable;

  /// Run finished and changes are allowed again: send the queued message now.
  void _flushQueue() {
    final q = _queued;
    if (q == null || _acting != null || !_canChange) return;
    _queued = null;
    _drafts = _queuedDrafts;
    _queuedDrafts = const [];
    _act('changes', text: q, afterReset: _queuedAfter);
  }

  Future<void> _queueMessage() async {
    // Queueing also counts as starting work later, so the 5-hour warning is shown here once and remembered.
    final after = await askLimit(context, widget.usage);
    if (after == null || !mounted) return;
    setState(() {
      _queuedAfter = after;
      _queued = _text.text.trim();
      _queuedDrafts = _drafts;
      _text.clear();
      _drafts = const [];
    });
  }

  void _toEnd() => WidgetsBinding.instance.addPostFrameCallback((_) {
    if (_scroll.hasClients) _scroll.animateTo(_scroll.position.maxScrollExtent, duration: const Duration(milliseconds: 250), curve: Curves.easeOut);
  });

  @override
  void dispose() {
    _sub?.cancel();
    _changesSub?.cancel();
    _text.dispose();
    _scroll.dispose();
    _pick.dispose();
    super.dispose();
  }

  CeoProject? get _project => widget.projects.where((p) => p.id == widget.task.projectId).firstOrNull;

  Future<void> _act(String action, {String? text, String? projectId, bool? afterReset}) async {
    // A change message starts work: with the 5-hour limit nearly full, ask first (unless already decided when it was queued).
    if (action == 'changes' && afterReset == null) {
      afterReset = await askLimit(context, widget.usage);
      if (afterReset == null || !mounted) return;
    }
    setState(() => _acting = action);
    try {
      final files = action == 'changes' ? await widget.repo.upload(_drafts) : const <CeoFile>[];
      await widget.repo.action(
        widget.task.id,
        action,
        text: text,
        projectId: projectId,
        files: files,
        model: action == 'changes' ? _pick.model : null,
        effort: action == 'changes' ? _pick.effort : null,
        startAfterReset: afterReset ?? false,
      );
      if (action == 'changes') {
        _text.clear();
        _drafts = const [];
      }
    } catch (e) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(errorText(e))));
    } finally {
      if (mounted) setState(() => _acting = null);
    }
  }

  /// Deploy queue: move this approved ticket to position [to] (the server keeps it inside 1..N and after a running deploy).
  Future<void> _moveInQueue(int to) async {
    setState(() => _acting = 'queueMove');
    try {
      await widget.repo.queueMove(widget.task.id, to);
    } catch (e) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(errorText(e))));
    } finally {
      if (mounted) setState(() => _acting = null);
    }
  }

  /// Review: put one file back to the live version (the runner only acts on files the task really changed).
  Future<void> _discardFile(String path) async {
    final ok = await showDialog<bool>(
      context: context,
      builder: (c) => AlertDialog(
        title: const Text('Discard file'),
        content: Text('$path goes back to the live version. The other changes stay. The preview link keeps showing the earlier build until you ask for a change.'),
        actions: [
          TextButton(onPressed: () => Navigator.pop(c, false), child: const Text('Cancel')),
          FilledButton(style: FilledButton.styleFrom(backgroundColor: Colors.red), onPressed: () => Navigator.pop(c, true), child: const Text('Discard file')),
        ],
      ),
    );
    if (ok == true) await _act('discardFile', text: path);
  }

  Future<void> _confirm(String action, String title, String body, {bool danger = false}) async {
    final ok = await showDialog<bool>(
      context: context,
      builder: (c) => AlertDialog(
        title: Text(title),
        content: Text(body),
        actions: [
          TextButton(onPressed: () => Navigator.pop(c, false), child: const Text('Cancel')),
          FilledButton(
            style: danger ? FilledButton.styleFrom(backgroundColor: Colors.red) : null,
            onPressed: () => Navigator.pop(c, true),
            child: Text(title),
          ),
        ],
      ),
    );
    if (ok == true) await _act(action);
  }

  Future<void> _openFile(CeoFile f) async {
    try {
      await launchUrl(Uri.parse(await widget.repo.fileUrl(f.path)), mode: LaunchMode.externalApplication);
    } catch (e) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(errorText(e))));
    }
  }

  /// Hold that came from "Deploy approved" (same test as the server): the latest error line is the batch's Hold line.
  bool get _deployHold {
    final err = (_events ?? const <CeoEvent>[]).where((e) => e.error).lastOrNull;
    return err?.text?.contains('Not deployed — Hold') ?? false;
  }

  String _youText(CeoEvent e) => switch (e.action) {
    'retryDeploy' => 'Retry deploy',
    null || 'changes' => e.text ?? '',
    'pick' => 'Project: ${_projectName(widget.projects, e.projectId)}',
    'approve' => 'Approved',
    'deployApproved' => 'Deploy approved',
    'reject' => 'Discarded',
    'apk' => 'Asked for production APK',
    'live' => 'Asked to make web live',
    _ => e.text ?? '',
  };

  @override
  Widget build(BuildContext context) {
    final task = widget.task;
    final project = _project;
    final events = _events;
    final actions = <Widget>[
      if (!task.busy && task.previewUrl != null && task.status == 'preview')
        OutlinedButton.icon(
          onPressed: () => launchUrl(Uri.parse(task.previewUrl!), mode: LaunchMode.externalApplication),
          icon: const Icon(Icons.open_in_new, size: 16),
          label: const Text('Open preview'),
        ),
      if (!task.busy && task.apkUrl != null && const {'preview', 'deployed'}.contains(task.status))
        OutlinedButton.icon(
          onPressed: () => launchUrl(Uri.parse(task.apkUrl!), mode: LaunchMode.externalApplication),
          icon: const Icon(Icons.download, size: 16),
          label: const Text('Download APK'),
        ),
      if (!task.busy && task.status == 'preview') ...[
        FilledButton.icon(
          style: FilledButton.styleFrom(backgroundColor: Colors.green),
          onPressed: _acting != null
              ? null
              : () => _confirm(
                  'approve',
                  'Approve',
                  'This marks the change Approved. Nothing is merged or deployed yet — it joins "Ready to deploy", and the project\'s "Deploy approved" button ships all approved tickets together.',
                ),
          icon: const Icon(Icons.rocket_launch_outlined, size: 16),
          label: const Text('Approve'),
        ),
      ],
      if (!task.busy && task.status == 'approved')
        Chip(
          avatar: const Icon(Icons.check_circle_outline, size: 16, color: Colors.green),
          label: Text(task.queuePos == null ? 'Approved — waiting for Deploy approved' : 'Approved — Deploy #${task.queuePos}${(task.queueReason ?? '').isEmpty ? '' : ' · ${task.queueReason}'}'),
        ),
      // The owner can change the order: one step earlier / later in the project's deploy queue.
      if (!task.busy && task.status == 'approved' && task.queuePos != null) ...[
        OutlinedButton.icon(
          onPressed: _acting != null || task.queuePos! <= 1 ? null : () => _moveInQueue(task.queuePos! - 1),
          icon: const Icon(Icons.arrow_upward, size: 16),
          label: const Text('Deploy earlier'),
        ),
        OutlinedButton.icon(
          onPressed: _acting != null ? null : () => _moveInQueue(task.queuePos! + 1),
          icon: const Icon(Icons.arrow_downward, size: 16),
          label: const Text('Deploy later'),
        ),
      ],
      if (!task.busy && task.status == 'deployed' && ((task.webReleasePending && project?.web == true) || (task.apkReleasePending && project?.mobile == true)))
        const Chip(label: Text('Web live / APK: use the project\'s button under Pending deploy')),
      if (!task.busy && task.status == 'failed' && _deployHold)
        FilledButton.icon(
          style: FilledButton.styleFrom(backgroundColor: Colors.green),
          onPressed: _acting != null ? null : () => _act('retryDeploy'),
          icon: const Icon(Icons.rocket_launch_outlined, size: 16),
          label: const Text('Retry deploy'),
        ),
      if (!task.busy && const {'preview', 'approved', 'failed'}.contains(task.status))
        TextButton.icon(
          onPressed: _acting != null
              ? null
              : () => _confirm('reject', 'Discard', "This deletes Sarvi's branch and all its changes. It cannot be undone. Nothing is deployed.", danger: true),
          icon: const Icon(Icons.delete_outline, size: 16),
          label: const Text('Discard'),
        ),
    ];

    return Column(
      children: [
        Expanded(
          child: events == null
              ? const LoadingState()
              : ListView(
                  controller: _scroll,
                  padding: const EdgeInsets.fromLTRB(16, 16, 16, 8),
                  children: [
                    for (final e in events) _Message(e: e, owner: task.byName, youText: _youText(e), onOpen: (f) => _openFile(f)),
                    if (task.busy || _acting == 'changes')
                      _Thinking(
                        label: ceoStatusText(task.busy ? task.status : 'working', null, task.deployCurrent),
                        text: task.busy ? (task.progress ?? (task.waiting ? 'Starting the cloud job (about a minute)…' : null)) : null,
                      ),
                    if (task.busy && task.status == 'working') ChangesCard(changes: _changes, live: true),
                    if (!task.busy && const {'preview', 'failed', 'deployed'}.contains(task.status))
                      ChangesCard(changes: _changes, live: false, onDiscard: task.status == 'preview' && _acting == null ? _discardFile : null),
                  ],
                ),
        ),
        if (!task.busy && task.status == 'needsProject')
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 0, 16, 8),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text('Which project is this for?', style: Ty.title.copyWith(color: Wa.text(context))),
                const SizedBox(height: 6),
                Wrap(
                  spacing: 8,
                  runSpacing: 8,
                  children: [
                    for (final id in {...task.candidates, ...widget.projects.map((p) => p.id)})
                      ActionChip(
                        avatar: ProjectLogo(projectId: id, name: _projectName(widget.projects, id), size: 20),
                        label: Text(_projectName(widget.projects, id)),
                        onPressed: _acting != null ? null : () => _act('pick', projectId: id),
                      ),
                  ],
                ),
              ],
            ),
          ),
        if (task.status == 'waitingLimit')
          Container(
            margin: const EdgeInsets.fromLTRB(16, 0, 16, 8),
            padding: const EdgeInsets.all(Sp.md),
            decoration: BoxDecoration(
              color: Colors.orange.withValues(alpha: .08),
              borderRadius: BorderRadius.circular(Rad.lg),
              border: Border.all(color: Colors.orange.withValues(alpha: .4)),
            ),
            child: Row(
              children: [
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text('Waiting for limit reset', style: Ty.title.copyWith(color: Wa.text(context))),
                      const SizedBox(height: 2),
                      Text(
                        task.limitResetAt != null
                            ? 'The Claude limit resets at ${istDateTime(task.limitResetAt)}. Sarvi then continues from where it stopped. Nothing is deployed automatically.'
                            : 'Claude did not report the reset time.',
                        style: Ty.caption.copyWith(color: Wa.muted(context)),
                      ),
                    ],
                  ),
                ),
                TextButton.icon(
                  onPressed: _acting != null ? null : () => _act('cancel'),
                  icon: const Icon(Icons.close, size: 16),
                  label: const Text('Cancel wait'),
                ),
              ],
            ),
          ),
        if (actions.isNotEmpty)
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 0, 16, 4),
            child: Align(
              alignment: Alignment.centerLeft,
              child: Wrap(spacing: 8, runSpacing: 8, children: actions),
            ),
          ),
        if (task.kind == 'command' && task.agentMs != null)
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 0, 16, 4),
            child: Text(
              'Sarvi time ${_jobTime(task.agentMs!)} · Claude cost ${task.costUsd != null ? '\$${task.costUsd!.toStringAsFixed(2)}' : 'not reported'} · ${task.agentRuns ?? 1} run(s)',
              style: Ty.caption,
            ),
          ),
        if (_queued != null)
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 0, 16, 4),
            child: Row(
              children: [
                const Icon(Icons.schedule_send_rounded, size: 16),
                const SizedBox(width: 6),
                Expanded(child: Text('Queued: $_queued', maxLines: 1, overflow: TextOverflow.ellipsis, style: Ty.caption)),
                IconButton(
                  tooltip: 'Remove queued message',
                  onPressed: () => setState(() {
                    _text.text = _queued ?? '';
                    _drafts = _queuedDrafts;
                    _queued = null;
                    _queuedDrafts = const [];
                  }),
                  icon: const Icon(Icons.close, size: 16),
                ),
              ],
            ),
          ),
        _Composer(
          controller: _text,
          drafts: _drafts,
          onDrafts: (v) => setState(() => _drafts = v),
          enabled: (_canChange || task.busy) && _queued == null,
          queueMode: !_canChange,
          sending: _acting == 'changes',
          tools: PickChips(pick: _pick, usedModel: task.modelUsed),
          onStop: task.stoppable ? () => _act('stop') : null,
          stopping: _acting == 'stop' || task.stopRequested,
          onSend: _canChange ? () => _act('changes', text: _text.text.trim()) : _queueMessage,
          hint: _canChange
              ? 'What else should change?'
              : task.busy
              ? 'Sarvi is working… type your next message'
              : task.status == 'needsProject'
              ? 'Choose a project above'
              : task.status == 'waitingLimit'
              ? 'Waiting for the Claude limit to reset — cancel the wait to send a change'
              : 'This chat is finished — start a new chat',
        ),
      ],
    );
  }
}

class _Bubble extends StatelessWidget {
  const _Bubble({required this.text, this.by});
  final String text;

  /// "Ramshree · 18 Dec, 10:06 AM" under the bubble.
  final String? by;

  @override
  Widget build(BuildContext context) => Align(
    alignment: Alignment.centerRight,
    child: Container(
      margin: const EdgeInsets.only(bottom: 14, left: 48),
      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
      decoration: BoxDecoration(color: Wa.surface2(context), borderRadius: BorderRadius.circular(Rad.sheet)),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.end,
        children: [
          SelectableText.rich(_inline(text, Ty.body.copyWith(color: Wa.text(context)))),
          if (by != null) Padding(padding: const EdgeInsets.only(top: 4), child: Text(by!, style: Ty.small.copyWith(color: Wa.muted(context)))),
        ],
      ),
    ),
  );
}

class _Message extends StatelessWidget {
  const _Message({required this.e, required this.youText, required this.onOpen, this.owner});
  final String? owner;
  final CeoEvent e;
  final String youText;
  final void Function(CeoFile f) onOpen;

  @override
  Widget build(BuildContext context) {
    if (e.role == 'you') {
      return Column(
        crossAxisAlignment: CrossAxisAlignment.end,
        children: [
          if (e.files.isNotEmpty)
            Padding(
              padding: const EdgeInsets.only(bottom: 8, left: 48),
              child: _FileChips(
                files: [for (final f in e.files) (name: f.name, size: f.size, image: f.isImage, file: null)],
                onOpen: (i) => onOpen(e.files[i]),
              ),
            ),
          if (youText.isNotEmpty) _Bubble(text: youText, by: '${e.byName ?? owner ?? '—'} · ${istStamp(e.at)}'),
        ],
      );
    }
    if (e.role == 'system') {
      if (e.error) return _ErrorEvent(text: e.text ?? '');
      return Container(
        margin: const EdgeInsets.only(bottom: 14),
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
        child: SelectableText.rich(_inline(e.text ?? '', Ty.small.copyWith(color: Wa.muted(context))), textAlign: TextAlign.center),
      );
    }
    return Padding(
      padding: const EdgeInsets.only(bottom: 16),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const _Avatar(),
          const SizedBox(width: 10),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const SizedBox(height: 4),
                Text('Sarvi · ${istStamp(e.at)}', style: Ty.small.copyWith(color: Wa.muted(context))),
                const SizedBox(height: 2),
                _Rich(text: e.text ?? ''),
                if (e.link != null)
                  TextButton.icon(
                    style: TextButton.styleFrom(padding: EdgeInsets.zero),
                    onPressed: () => launchUrl(Uri.parse(e.link!), mode: LaunchMode.externalApplication),
                    icon: const Icon(Icons.download, size: 16),
                    label: const Text('Download APK'),
                  ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

/// An error message from Sarvi as a short readable card. The full text (often a long log) is behind "Show log".
class _ErrorEvent extends StatefulWidget {
  const _ErrorEvent({required this.text});
  final String text;

  @override
  State<_ErrorEvent> createState() => _ErrorEventState();
}

class _ErrorEventState extends State<_ErrorEvent> {
  bool _log = false;

  @override
  Widget build(BuildContext context) {
    final full = _clean(widget.text).replaceAll('**', '').replaceAll('`', '').trim();
    final lines = [for (final l in full.split('\n')) if (l.trim().isNotEmpty) l.trim()];
    var title = lines.isEmpty ? 'Something went wrong' : lines.first;
    if (title.length > 120) title = '${title.substring(0, 117)}…';
    final more = lines.length > 1 || full.length > title.length;
    return Padding(
      padding: const EdgeInsets.only(bottom: 14),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 0),
            child: ErrorCard(
              title: title,
              action: more ? TextButton(onPressed: () => setState(() => _log = !_log), child: Text(_log ? 'Hide log' : 'Show log')) : null,
            ),
          ),
          if (_log)
            Container(
              margin: const EdgeInsets.symmetric(horizontal: Sp.side),
              padding: const EdgeInsets.all(Sp.md),
              constraints: const BoxConstraints(maxHeight: 240),
              decoration: BoxDecoration(color: Wa.surface2(context), borderRadius: BorderRadius.circular(Rad.md)),
              child: SingleChildScrollView(
                child: SelectableText(full, style: Ty.small.copyWith(fontFamily: 'monospace', height: 1.5, color: Wa.muted(context))),
              ),
            ),
        ],
      ),
    );
  }
}

class _Avatar extends StatelessWidget {
  const _Avatar({this.child});
  final Widget? child;

  @override
  Widget build(BuildContext context) => Container(
    width: 30,
    height: 30,
    decoration: BoxDecoration(
      shape: BoxShape.circle,
      border: Border.all(color: Wa.border(context)),
      color: Wa.surface(context),
    ),
    child: Center(child: child ?? const Icon(Icons.smart_toy_outlined, size: 17, color: Wa.accent)),
  );
}

/// ``` blocks monospace madhe (web `Rich` sarkha).
class _Rich extends StatelessWidget {
  const _Rich({required this.text});
  final String text;

  @override
  Widget build(BuildContext context) {
    final parts = text.split('```');
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        for (var i = 0; i < parts.length; i++)
          if (i.isOdd)
            Container(
              width: double.infinity,
              margin: const EdgeInsets.symmetric(vertical: 6),
              padding: const EdgeInsets.all(10),
              decoration: BoxDecoration(color: Wa.surface2(context), borderRadius: BorderRadius.circular(10)),
              child: SingleChildScrollView(
                scrollDirection: Axis.horizontal,
                child: SelectableText(
                  _clean(parts[i]).replaceFirst(RegExp(r'^\w*\n'), '').trim(),
                  style: Ty.small.copyWith(fontFamily: 'monospace', height: 1.5),
                ),
              ),
            )
          else if (parts[i].trim().isNotEmpty)
            SelectableText.rich(_inline(parts[i].trim(), Ty.body.copyWith(height: 1.5, color: Wa.text(context)))),
      ],
    );
  }
}

class _Thinking extends StatelessWidget {
  const _Thinking({required this.label, this.text});
  final String label;
  final String? text;

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.only(bottom: 16),
    child: Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const _Avatar(child: SizedBox(width: 14, height: 14, child: CircularProgressIndicator(strokeWidth: 2))),
        const SizedBox(width: 10),
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const SizedBox(height: 6),
              Row(
                children: [
                  Text(label, style: Ty.title),
                  const SizedBox(width: 8),
                  const _Dots(),
                ],
              ),
              if (text != null)
                Container(
                  width: double.infinity,
                  margin: const EdgeInsets.only(top: 8),
                  padding: const EdgeInsets.all(10),
                  constraints: const BoxConstraints(maxHeight: 160),
                  decoration: BoxDecoration(color: Wa.surface2(context), borderRadius: BorderRadius.circular(12)),
                  child: SingleChildScrollView(
                    reverse: true,
                    child: Text(
                      _clean(text!),
                      style: Ty.small.copyWith(fontFamily: 'monospace', height: 1.5, color: Wa.muted(context)),
                    ),
                  ),
                ),
            ],
          ),
        ),
      ],
    ),
  );
}
