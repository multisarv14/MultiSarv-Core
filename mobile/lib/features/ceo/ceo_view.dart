import 'dart:async';
import 'dart:io';
import 'dart:math';

import 'package:file_picker/file_picker.dart';
import 'package:mime/mime.dart';

import 'package:flutter/foundation.dart' show ValueListenable;
import 'package:flutter/material.dart';
import 'package:flutter/services.dart' show Clipboard, ClipboardData;
import 'package:url_launcher/url_launcher.dart';

import '../../app/locator.dart';
import '../../app/theme.dart';
import '../../app/ui.dart';
import '../../core/backend.dart';
import '../../core/ist.dart';
import '../../data/ceo_repository.dart';
import '../../data/project_repository.dart';
import '../../data/ticket_repository.dart';
import '../projects/projects_view.dart' show ProjectLogo;
import '../tickets/pick_bar.dart';
import '../../services/session_service.dart';
import 'changes_card.dart';
import 'chat_bits.dart';
import 'mic_button.dart';
import 'pick_chips.dart';
import 'sarvi_call.dart';
import 'sarvi_doc_view.dart';
import 'sarvi_markdown.dart';
import '../tickets/make_live_bar.dart';
import '../tickets/ticket_detail_view.dart' show CommentTile, TicketDetailView;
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

  /// "New chat" starts a fresh conversation.
  int _round = 0;

  /// DEV-000265: the saved talk shown on the New chat screen (null = a fresh chat) and its first line (the title).
  String? _talk;
  String? _talkTitle;

  /// DEV-000265: the owner's saved talks — "Earlier talks" and the drawer's "Chats" share them.
  List<CeoSavedChat>? _talks;

  /// DEV-000265: Sarvi opens on the chat the owner was in last; until that is known a spinner shows.
  bool _resuming = true;

  /// The owner chose something themselves: a late "open the last chat" must not override it.
  bool _acted = false;

  /// A selected task older than the newest 100 (the last chat, a link in a message), read by id.
  CeoTask? _direct;
  StreamSubscription<CeoTask?>? _directSub;

  /// The selected task could not be read (gone, or no access): the New chat screen shows instead of a spinner.
  bool _directGone = false;

  @override
  void initState() {
    super.initState();
    // Project Access: only Master reads the Sarvi collections directly; everyone else gets their projects only.
    final master = locator<SessionService>().me.master;
    _subs
      ..add(
        _repo.tasks(master: master).listen((v) {
          // Model picker versions come from what Sarvi really ran (newest task per alias).
          updateCeoModelVersions([for (final t in v) (alias: t.model, used: t.modelUsed)]);
          setState(() => _tasks = v);
        }, onError: (_) => setState(() => _tasks = const [])),
      )
      ..add(_repo.projects(master: master).listen((v) => setState(() => _projects = v), onError: (_) {}))
      ..add(
        locator<TicketRepository>()
            .tickets(TicketKind.dev, master: master)
            .listen((v) => setState(() => _tickets = {for (final t in v) t.id: t}), onError: (_) {}),
      )
      ..add(_repo.hasKey().listen((v) => setState(() => _hasKey = v), onError: (_) {}))
      ..add(_repo.usage().listen((v) => setState(() => _usage = v), onError: (_) {}));
    _refreshTalks();
    _resume();
  }

  @override
  void dispose() {
    for (final s in _subs) {
      s.cancel();
    }
    _directSub?.cancel();
    super.dispose();
  }

  /// A fresh New chat screen (the pen in the header, and after the open talk is deleted).
  void _newChat() {
    _acted = true;
    _show(null);
    setState(() {
      _talk = null;
      _talkTitle = null;
      _round++;
    });
    _refreshTalks();
  }

  /// DEV-000265: pin a talk as a topic (top of the list, its own notes) or unpin it.
  Future<void> _topicTalk(CeoSavedChat c) async {
    try {
      await _repo.setTopic(c.chatId, !c.topic);
    } catch (_) {
      if (mounted) ScaffoldMessenger.maybeOf(context)?.showSnackBar(const SnackBar(content: Text('Could not change this chat. Try again.')));
    }
    if (mounted) _refreshTalks();
  }

  /// DEV-000265: "Delete chat", as in Claude (asked once in the list); the open talk gives way to a new chat.
  Future<void> _deleteTalk(CeoSavedChat c) async {
    setState(() => _talks = _talks?.where((x) => x.chatId != c.chatId).toList());
    try {
      await _repo.deleteChat(c.chatId);
    } catch (_) {
      if (mounted) ScaffoldMessenger.maybeOf(context)?.showSnackBar(const SnackBar(content: Text('Could not delete this chat. Try again.')));
    }
    if (!mounted) return;
    if (_talk == c.chatId) {
      _newChat();
    } else {
      _refreshTalks();
    }
  }

  void _refreshTalks() {
    _repo.chats().then((v) {
      if (mounted) setState(() => _talks = v);
    }, onError: (_) {
      if (mounted) setState(() => _talks ??= const []);
    });
  }

  /// DEV-000265: the chat the owner was in last (saved per user on the server, same as the web), else their newest
  /// talk or task chat.
  Future<void> _resume() async {
    SarviLast? target;
    try {
      target = await _repo.readLast().timeout(const Duration(seconds: 6));
      if (target == null) {
        final talks = await _repo.chats().timeout(const Duration(seconds: 8));
        final tasks = [for (final t in _tasks ?? const <CeoTask>[]) (id: t.id, createdBy: t.createdBy, at: t.updatedAt ?? t.createdAt)];
        target = pickSarviResume(null, talks, tasks, locator<SessionService>().me.uid);
      }
    } catch (_) {
      // Offline or slow: a fresh chat, as before.
    }
    if (!mounted) return;
    final to = _acted ? null : target;
    setState(() => _resuming = false);
    if (to?.kind == 'task') {
      _show(to!.id);
    } else if (to != null) {
      setState(() {
        _talk = to.id;
        _talkTitle = _talks?.where((c) => c.chatId == to.id).firstOrNull?.title;
        _round++;
      });
    }
  }

  CeoTask? get _task => _tasks?.where((x) => x.id == _selected).firstOrNull ?? (_direct?.id == _selected ? _direct : null);

  /// Shows a task chat and remembers it (the next open, on the phone or the web, starts here).
  void _show(String? id) {
    setState(() {
      _selected = id;
      if (id != null) {
        _talk = null;
        _talkTitle = null;
      }
    });
    _directSub?.cancel();
    _directSub = null;
    _directGone = false;
    if (id == null) return;
    _repo.saveLast('task', id);
    if (_tasks?.any((x) => x.id == id) ?? false) return;
    _directSub = _repo.task(id).listen((v) {
      if (mounted) {
        setState(() {
          _direct = v;
          _directGone = v == null;
        });
      }
    }, onError: (_) {
      if (mounted) setState(() => _directGone = true);
    });
  }

  void _open(String? id) {
    _acted = true;
    _show(id);
  }

  /// DEV-000265: a saved talk; one that raised a ticket opens that ticket's task chat.
  void _openTalk(CeoSavedChat c) {
    if (c.startedTaskId != null) return _open(c.startedTaskId);
    _acted = true;
    setState(() {
      _selected = null;
      _talk = c.chatId;
      _talkTitle = c.title;
      _round++;
    });
    _repo.saveLast('talk', c.chatId);
  }

  /// The New chat screen's own talk got its id on the server (its first message) or was opened again.
  void _onTalk(String? id, String? title) {
    if (!mounted) return;
    setState(() {
      _talk = id;
      _talkTitle = id == null ? null : (title ?? _talkTitle);
    });
    if (id != null) _repo.saveLast('talk', id);
  }

  /// DEV-000265: a same-app link in a Sarvi message: a task opens its chat here, a Dev ticket its page.
  void _openApp(String path) {
    final doc = docTarget(path);
    if (doc != null) {
      Navigator.of(context).push(MaterialPageRoute(builder: (_) => SarviDocView(repo: _repo, id: doc)));
      return;
    }
    final to = appTarget(path);
    if (to?.task != null) {
      _open(to!.task);
    } else if (to?.ticket != null) {
      Navigator.of(context).push(MaterialPageRoute(builder: (_) => TicketDetailView(id: to!.ticket!)));
    }
  }

  @override
  Widget build(BuildContext context) {
    final task = _task;
    return Scaffold(
      backgroundColor: Wa.bg(context),
      appBar: AppBar(
        titleSpacing: 0,
        // DEV-000265: like the Claude app: the chats menu on the left (drawer), the title, New chat on the right.
        // System back still closes the drawer first (Scaffold does that itself), otherwise it leaves this screen.
        automaticallyImplyLeading: false,
        leading: Builder(builder: (c) => IconButton(tooltip: 'Chats', icon: const Icon(Icons.menu_rounded), onPressed: () => Scaffold.of(c).openDrawer())),
        title: Text(
          // DEV-000265: a reopened talk shows its first line, not "Sarvi".
          task != null ? _clean(task.command) : ((_talkTitle ?? '').trim().isEmpty ? 'Sarvi' : _talkTitle!.trim().split('\n').first),
          maxLines: 1,
          overflow: TextOverflow.ellipsis,
          style: Ty.screenTitle.copyWith(color: Wa.text(context)),
        ),
        actions: [
          IconButton(
            tooltip: 'New chat',
            // DEV-000265: a thin outline pen like the Claude app (Icons.edit_square is a heavy filled box).
            icon: _NewChatIcon(color: Wa.text(context)),
            onPressed: _newChat,
          ),
          const SizedBox(width: Sp.xs),
        ],
      ),
      drawer: Drawer(
        backgroundColor: Wa.bg(context),
        child: SafeArea(
          child: Builder(
            builder: (dc) => _ChatList(
              repo: _repo,
              tasks: _tasks,
              talks: _talks ?? const [],
              tickets: _tickets,
              projects: _projects,
              selected: _selected,
              selectedTalk: task == null ? _talk : null,
              usage: _usage,
              onSelect: (id) {
                Navigator.of(dc).pop();
                _open(id);
              },
              onTalk: (c) {
                Navigator.of(dc).pop();
                _openTalk(c);
              },
              onDeleteTalk: _deleteTalk,
              onTopicTalk: _topicTalk,
            ),
          ),
        ),
      ),
      body: SafeArea(
        top: false,
        child: SarviAppLinks(
          onOpen: _openApp,
          child: _resuming || (_selected != null && task == null && !_directGone)
              ? const LoadingState()
              : task == null
              ? _NewChat(
                  key: ValueKey(_round),
                  repo: _repo,
                  projects: _projects,
                  hasKey: _hasKey,
                  usage: _usage,
                  initialTalk: _talk,
                  talks: _talks,
                  onTalk: _onTalk,
                  onTalksChanged: _refreshTalks,
                  onSent: _open,
                )
              : _TaskChat(key: ValueKey(task.id), repo: _repo, task: task, ticket: task.ticketId == null ? null : _tickets[task.ticketId], projects: _projects, usage: _usage, queueTotal: CeoTask.queuePositions(_tasks ?? const <CeoTask>[])[task.id]?.total),
        ),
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

// Every tab is a plain list (no Ready to deploy / Pending deploy sections): Pending rows carry Make Live / Send back.

final _ticketPrefix = RegExp(r'^\s*(?:(?:dev|client)\s+ticket\s+)?[A-Z]{3}-\d+\s*[:\-–—]\s*', caseSensitive: false);

/// Short row title: the ticket title when known, else the first line of the prompt, cut short. A leading
/// "Dev ticket DEV-000183:" is dropped — the ticket number already shows beside the title.
String _shortTitle(CeoTask t, [Ticket? ticket]) {
  final raw = ticket?.title ?? _clean(t.command).split('\n').first;
  final s = raw.replaceAll('**', '').replaceAll('`', '').trim().replaceFirst(_ticketPrefix, '');
  return s.length > 70 ? '${s.substring(0, 67)}…' : s;
}

const _noProject = '__none';

/// DEV-000252: rows whose status has a button (web `BAR_TABS`); Live keeps Build APK in ⋮.
const _barTabs = {TicketTab.readyForApproval, TicketTab.approved, TicketTab.live, TicketTab.hold, TicketTab.waitingYou};

class _ChatList extends StatefulWidget {
  const _ChatList({
    required this.repo,
    required this.tasks,
    required this.talks,
    required this.tickets,
    required this.projects,
    required this.selected,
    required this.selectedTalk,
    required this.usage,
    required this.onSelect,
    required this.onTalk,
    required this.onDeleteTalk,
    required this.onTopicTalk,
  });
  final CeoUsage? usage;
  final CeoRepository repo;
  final List<CeoTask>? tasks;

  /// DEV-000265: the owner's saved talks, listed under "Chats" with the chat-only tasks, newest activity first.
  final List<CeoSavedChat> talks;
  final String? selectedTalk;
  final void Function(CeoSavedChat c) onTalk;

  /// DEV-000265: "Delete chat" on a long press of a saved talk.
  final void Function(CeoSavedChat c) onDeleteTalk;

  /// DEV-000265: pin / unpin a saved talk as a topic.
  final void Function(CeoSavedChat c) onTopicTalk;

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

  /// Showing "Chats" (Sarvi tasks with no ticket) instead of a ticket button.
  bool _chats = false;

  bool _ticketInProject(Ticket k, String p) => p.isEmpty || (p == _noProject ? k.projectId.isEmpty : k.projectId == p);
  bool _ticketInSearch(Ticket k) {
    final q = _q.trim().toLowerCase();
    return q.isEmpty || k.id.toLowerCase().contains(q) || k.title.toLowerCase().contains(q) || _projectName(projects, k.projectId).toLowerCase().contains(q);
  }

  /// A ticket with no Sarvi task: same look as a task row, no queue; a tap opens its Sarvi chat if it has one, else the ticket.
  Widget _ticketRow(Ticket k) {
    final muted = Wa.muted(context);
    final label = k.tab == TicketTab.hold ? ticketStatusText('hold', k.holdReason) : k.tab.label;
    final title = k.title.length > 70 ? '${k.title.substring(0, 67)}…' : k.title;
    return Material(
      color: Colors.transparent,
      child: InkWell(
        onTap: () => k.ceoTaskId != null ? onSelect(k.ceoTaskId) : Navigator.of(context).push(MaterialPageRoute(builder: (_) => TicketDetailView(id: k.id))),
        child: ConstrainedBox(
          constraints: const BoxConstraints(minHeight: Sp.touch),
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: Sp.side, vertical: Sp.sm),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text.rich(
                  TextSpan(children: [TextSpan(text: '${k.id}  ', style: TextStyle(color: muted, fontWeight: FontWeight.w600)), TextSpan(text: title)]),
                  maxLines: 2,
                  overflow: TextOverflow.ellipsis,
                  style: Ty.title.copyWith(color: Wa.text(context)),
                ),
                const SizedBox(height: 2),
                Text.rich(
                  TextSpan(
                    children: [
                      TextSpan(text: label, style: TextStyle(color: k.tab.color, fontWeight: FontWeight.w600)),
                      const TextSpan(text: ' · '),
                      TextSpan(text: '${_projectName(projects, k.projectId)} · ${k.assignedTo?.label ?? 'Unassigned'}'),
                    ],
                  ),
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: Ty.caption.copyWith(color: muted),
                ),
                if (_barTabs.contains(k.tab)) MakeLiveBar(ticket: k),
              ],
            ),
          ),
        ),
      ),
    );
  }

  /// Shared project directory — the same list the Tickets screen filters by.
  late final ValueListenable<Map<String, Project>> _dir = locator<ProjectRepository>().directory;
  void _dirChanged() {
    if (mounted) setState(() {});
  }

  @override
  void initState() {
    super.initState();
    _dir.addListener(_dirChanged);
  }

  @override
  void dispose() {
    _dir.removeListener(_dirChanged);
    super.dispose();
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
      // Solid panel above the list: opaque background, shadow, dimmed barrier (tap outside closes it).
      backgroundColor: Wa.surface(context),
      elevation: 16,
      barrierColor: Colors.black54,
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
                      if (ticket != null && _barTabs.contains(ticket.tab)) MakeLiveBar(ticket: ticket),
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

  /// DEV-000265: a long press on a saved talk: pin or unpin it as a topic, or delete it (asked once before it goes).
  Future<void> _askDelete(CeoSavedChat c) async {
    final pick = await showModalBottomSheet<String>(
      context: context,
      showDragHandle: true,
      builder: (d) => SafeArea(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            ListTile(leading: Icon(c.topic ? Icons.push_pin_outlined : Icons.push_pin), title: Text(c.topic ? 'Unpin topic' : 'Pin as topic'), onTap: () => Navigator.pop(d, 'topic')),
            ListTile(leading: const Icon(Icons.delete_outline, color: Colors.red), title: const Text('Delete chat', style: TextStyle(color: Colors.red)), onTap: () => Navigator.pop(d, 'delete')),
          ],
        ),
      ),
    );
    if (!mounted || pick == null) return;
    if (pick == 'topic') return widget.onTopicTalk(c);
    final ok = await showDialog<bool>(
      context: context,
      builder: (d) => AlertDialog(
        title: const Text('Delete chat?'),
        content: Text(c.title.isEmpty ? 'This chat leaves your list.' : '"${c.title}" leaves your list.'),
        actions: [
          TextButton(onPressed: () => Navigator.pop(d, false), child: const Text('Cancel')),
          FilledButton(style: FilledButton.styleFrom(backgroundColor: Colors.red), onPressed: () => Navigator.pop(d, true), child: const Text('Delete')),
        ],
      ),
    );
    if (ok == true) widget.onDeleteTalk(c);
  }

  /// DEV-000265: one saved talk under "Chats": its first line, then a "Ticket DEV-…" chip when it raised one, project, age.
  Widget _talkRow(CeoSavedChat c) {
    final muted = Wa.muted(context);
    final on = c.chatId == widget.selectedTalk || (c.startedTaskId != null && c.startedTaskId == selected);
    final age = _ago(c.updatedAt);
    return Material(
      color: on ? Wa.accent.withValues(alpha: .08) : Colors.transparent,
      child: InkWell(
        onTap: () => widget.onTalk(c),
        onLongPress: () => _askDelete(c),
        child: ConstrainedBox(
          constraints: const BoxConstraints(minHeight: Sp.touch),
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: Sp.side, vertical: Sp.sm),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(c.title.isEmpty ? 'Untitled talk' : c.title, maxLines: 2, overflow: TextOverflow.ellipsis, style: Ty.title.copyWith(color: Wa.text(context))),
                const SizedBox(height: 2),
                Row(
                  children: [
                    Icon(c.topic ? Icons.push_pin : Icons.chat_bubble_outline, size: 13, color: c.topic ? Wa.accent : muted),
                    const SizedBox(width: 4),
                    if (c.startedTaskId != null) ...[TalkTicketChip(ticketId: c.ticketId), const SizedBox(width: 6)],
                    Expanded(
                      child: Text(
                        [if (c.startedTaskId == null) 'Talk', if (c.waiting > 0) '${c.waiting} waiting', c.projectId == null ? 'No project' : _projectName(projects, c.projectId), if (age.isNotEmpty) age].join(' · '),
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: Ty.caption.copyWith(color: muted),
                      ),
                    ),
                  ],
                ),
              ],
            ),
          ),
        ),
      ),
    );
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
    // DEV-000221: EVERY Dev ticket is a row, exactly like the Tickets screen. A ticket with no Sarvi task (a developer's, an
    // Open one, one Sarvi has not started) is a ticket-only row; chat-only and Learn tasks (no ticket) live under "Chats"
    // and are never counted as tickets. While the tickets load, every linked task counts.
    final haveTickets = widget.tickets.isNotEmpty;
    bool isTicketRow(CeoTask t) => t.ticketId != null && (!haveTickets || widget.tickets.containsKey(t.ticketId));
    DateTime timeOf(CeoTask? t, Ticket? k) => (t != null ? (t.updatedAt ?? t.createdAt) : (k?.updatedAt ?? k?.createdAt)) ?? DateTime(0);
    List<({CeoTask? task, Ticket? ticket})> rowsFor(TicketPick pick, String project) {
      final mine = <({CeoTask? task, Ticket? ticket})>[
        for (final t in all ?? const <CeoTask>[])
          if (isTicketRow(t) && newest[t.ticketId] == t && _inSearch(t) && _inProject(t, project))
            if (ceoTaskTab(t, widget.tickets[t.ticketId]) case final tab when pick.tabs.contains(tab)) (task: t, ticket: widget.tickets[t.ticketId]),
        for (final k in widget.tickets.values)
          if (!newest.containsKey(k.id) && _ticketInSearch(k) && _ticketInProject(k, project) && pick.tabs.contains(k.tab)) (task: null, ticket: k),
      ]..sort((a, b) {
          // DEV-000227: Review follows the Make Live sequence (deploy number); everything else is newest first.
          final seq = pick == TicketPick.pending ? TicketRepository.byDeployNumber(a.ticket, b.ticket) : 0;
          return seq != 0 ? seq : timeOf(b.task, b.ticket).compareTo(timeOf(a.task, a.ticket));
        });
      return mine;
    }
    final chatRows = [
      for (final t in all ?? const <CeoTask>[])
        if (!isTicketRow(t) && _inSearch(t) && _inProject(t, _project)) t,
    ]..sort((a, b) => (b.updatedAt ?? b.createdAt ?? DateTime(0)).compareTo(a.updatedAt ?? a.createdAt ?? DateTime(0)));
    // DEV-000265: "Chats" = the saved talks (today's included) and the Sarvi tasks with no ticket, in ONE list sorted by
    // last activity. A talk that raised a ticket stays here with its ticket chip and opens that ticket's chat.
    final q = _q.trim().toLowerCase();
    final talkRows = [
      for (final c in widget.talks)
        if ((_project.isEmpty || (_project == _noProject ? c.projectId == null : c.projectId == _project)) &&
            (q.isEmpty || c.title.toLowerCase().contains(q) || (c.ticketId ?? '').toLowerCase().contains(q)))
          c,
    ];
    // DEV-000265: pinned topics first.
    final chatItems = <({DateTime at, bool pin, Widget Function() build})>[
      for (final t in chatRows) (at: t.updatedAt ?? t.createdAt ?? DateTime(0), pin: false, build: () => _row(t)),
      for (final c in talkRows) (at: c.updatedAt, pin: c.topic, build: () => _talkRow(c)),
    ]..sort((a, b) => a.pin != b.pin ? (b.pin ? 1 : -1) : b.at.compareTo(a.at));
    final tabCount = {for (final p in TicketPick.values) p: rowsFor(p, _project).length};
    // Not chosen yet = the first button that has chats (never an empty one); the owner's own choice stays.
    final tab = _chosen ?? TicketPick.first((p) => tabCount[p] ?? 0);
    final tabRows = _chats ? const <({CeoTask? task, Ticket? ticket})>[] : rowsFor(tab, _project);
    final empty = _chats ? chatItems.isEmpty : tabRows.isEmpty;
    // Same project list as the Tickets screen (shared directory + any project a chat or ticket still uses).
    final projectChips = [
      ('', 'All projects'),
      for (final o in projectFilterOptions(_dir.value, [for (final t in all ?? const <CeoTask>[]) if (t.projectId != null) t.projectId!, for (final k in widget.tickets.values) if (k.projectId.isNotEmpty) k.projectId], names: {for (final p in projects) p.id: p.name})) o,
      if (all?.any((t) => t.projectId == null) ?? false) (_noProject, 'No project'),
    ];
    final currentName = projectChips.firstWhere((c) => c.$1 == _project, orElse: () => projectChips.first).$2;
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
        TicketPickBar(selected: tab, counts: tabCount, onChanged: (p) => setState(() {
          _chats = false;
          _chosen = p;
        })),
        // Chats = saved talks + Sarvi tasks with no ticket (chat-only, Learn, new project). Not tickets, so never in the counts above.
        Padding(
          padding: const EdgeInsets.fromLTRB(Sp.side, 0, Sp.side, Sp.xs),
          child: Align(
            alignment: Alignment.centerLeft,
            child: ChoiceChip(
              visualDensity: VisualDensity.compact,
              label: Text('Chats ${chatItems.length}'),
              selected: _chats,
              onSelected: (v) => setState(() => _chats = v),
            ),
          ),
        ),
        Divider(height: 1, color: Wa.border(context)),
        Expanded(
          child: Stack(
            children: [
              Positioned.fill(
                child: all == null
              ? const LoadingState()
              : all.isEmpty && widget.tickets.isEmpty && widget.talks.isEmpty
              ? const EmptyState(icon: Icons.smart_toy_outlined, title: 'No commands yet')
              : empty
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
                    if (_chats)
                      for (final x in chatItems) x.build()
                    else
                      for (final r in tabRows) r.task != null ? _row(r.task!) : _ticketRow(r.ticket!),
                  ],
                ),
              ),
            ],
          ),
        ),
        Divider(height: 1, color: Wa.border(context)),
        // ONE small usage line at the very bottom (account-wide; it does not change with the project filter).
        UsageLine(usage: widget.usage),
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
    this.leading,
    this.tools,
    this.onStop,
    this.stopping = false,
    this.queueMode = false,
    this.min = 3,
    this.onFocus,
    this.onCall,
  });

  /// DEV-000265 (gap 11): starts a voice call with Sarvi (null = no call button).
  final VoidCallback? onCall;

  /// The box got focus (the keyboard opens): the chat keeps its last message in view.
  final VoidCallback? onFocus;

  /// Shortest message that can be sent.
  final int min;

  /// The model / effort chip; with [leading] (the project chip) it sits in the one row of controls under the text.
  final Widget? tools;

  /// Set while Sarvi works: shows a real Stop button.
  final VoidCallback? onStop;
  final bool stopping;

  /// Sarvi is busy: the send arrow queues the message and it goes out when the run ends.
  final bool queueMode;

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
    _focus.addListener(() {
      setState(() {});
      if (_focus.hasFocus) widget.onFocus?.call();
    });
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
    const tight = BoxConstraints.tightFor(width: 40, height: 40);
    // DEV-000263: one compact box like Claude's — the text (1 line, grows to 6), then ONE row of small controls:
    // attach · mic · language · project · model/effort … stop · send. The middle chips scroll sideways on a narrow phone.
    return Padding(
      padding: const EdgeInsets.fromLTRB(10, 4, 10, 8),
      child: AnimatedContainer(
        duration: const Duration(milliseconds: 200),
        curve: Curves.easeOut,
        decoration: BoxDecoration(
          color: Wa.surface2(context),
          borderRadius: BorderRadius.circular(Rad.sheet),
          border: Border.all(color: focused ? Wa.accent : Colors.transparent, width: focused ? 1.5 : 1),
        ),
        padding: const EdgeInsets.fromLTRB(4, 2, 4, 2),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            AnimatedSize(
              duration: const Duration(milliseconds: 200),
              child: widget.drafts.isEmpty
                  ? const SizedBox(width: double.infinity)
                  : Padding(
                      padding: const EdgeInsets.fromLTRB(8, 8, 0, 2),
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
              padding: const EdgeInsets.fromLTRB(12, 8, 12, 0),
              child: TextField(
                controller: widget.controller,
                focusNode: _focus,
                enabled: widget.enabled,
                minLines: 1,
                maxLines: 6,
                maxLength: 4000,
                textCapitalization: TextCapitalization.sentences,
                keyboardType: TextInputType.multiline,
                style: Ty.body.copyWith(fontSize: 15, height: 1.4, color: Wa.text(context)),
                decoration: InputDecoration(
                  hintText: widget.hint,
                  hintMaxLines: 1,
                  border: InputBorder.none,
                  enabledBorder: InputBorder.none,
                  focusedBorder: InputBorder.none,
                  disabledBorder: InputBorder.none,
                  isDense: true,
                  contentPadding: const EdgeInsets.symmetric(vertical: 4),
                  counterText: '',
                  filled: false,
                ),
              ),
            ),
            Row(
              children: [
                IconButton(
                  tooltip: 'Attach files',
                  constraints: tight,
                  padding: EdgeInsets.zero,
                  onPressed: widget.enabled && !widget.sending && widget.drafts.length < ceoMaxFiles ? _pick : null,
                  icon: const Icon(Icons.add_rounded, size: 22),
                ),
                MicButton(controller: widget.controller, enabled: widget.enabled && !widget.sending),
                if (widget.onCall != null)
                  IconButton(
                    tooltip: 'Call Sarvi (voice)',
                    constraints: tight,
                    padding: EdgeInsets.zero,
                    onPressed: widget.enabled && !widget.sending ? widget.onCall : null,
                    icon: const Icon(Icons.graphic_eq_rounded, size: 21),
                  ),
                Expanded(
                  child: SingleChildScrollView(
                    scrollDirection: Axis.horizontal,
                    child: Row(
                      children: [
                        if (widget.leading != null) Padding(padding: const EdgeInsets.only(left: 2), child: widget.leading),
                        if (widget.tools != null) Padding(padding: const EdgeInsets.only(left: 6), child: widget.tools),
                      ],
                    ),
                  ),
                ),
                if (widget.onStop != null)
                  Padding(
                    padding: const EdgeInsets.only(left: 4),
                    child: IconButton.filled(
                      tooltip: 'Stop',
                      constraints: tight,
                      padding: EdgeInsets.zero,
                      style: IconButton.styleFrom(backgroundColor: Colors.red, disabledBackgroundColor: Colors.red.withValues(alpha: .4)),
                      onPressed: widget.stopping ? null : widget.onStop,
                      icon: widget.stopping
                          ? const SizedBox(width: 16, height: 16, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white))
                          : const Icon(Icons.stop_rounded, size: 20, color: Colors.white),
                    ),
                  ),
                const SizedBox(width: 4),
                ValueListenableBuilder(
                  valueListenable: widget.controller,
                  builder: (_, v, _) {
                    final ok = widget.enabled && !widget.sending && v.text.trim().length >= widget.min;
                    return AnimatedScale(
                      scale: ok || widget.sending ? 1 : .92,
                      duration: const Duration(milliseconds: 180),
                      child: IconButton.filled(
                        tooltip: widget.queueMode ? 'Send (Sarvi reads it when free)' : 'Send',
                        constraints: tight,
                        padding: EdgeInsets.zero,
                        style: IconButton.styleFrom(backgroundColor: Wa.accent, disabledBackgroundColor: widget.sending ? Wa.accent : Wa.border(context)),
                        onPressed: ok ? widget.onSend : null,
                        icon: widget.sending
                            ? const SizedBox(width: 16, height: 16, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white))
                            : Icon(widget.queueMode ? Icons.schedule_send_rounded : Icons.arrow_upward_rounded, size: 20, color: ok ? Colors.white : Wa.muted(context)),
                      ),
                    );
                  },
                ),
              ],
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

/// DEV-000246: Sarvi talks first, project optional. The server asks before it creates the ticket, and only a yes
/// starts the work (`ceoDiscuss`).
class _NewChat extends StatefulWidget {
  const _NewChat({
    super.key,
    required this.repo,
    required this.projects,
    required this.hasKey,
    required this.usage,
    required this.onSent,
    required this.initialTalk,
    required this.talks,
    required this.onTalk,
    required this.onTalksChanged,
  });
  final CeoUsage? usage;
  final CeoRepository repo;
  final List<CeoProject> projects;
  final bool hasKey;
  final void Function(String id) onSent;

  /// DEV-000265: the saved talk to show (the last one, or one picked in the list); null = a fresh chat.
  final String? initialTalk;

  /// DEV-000265: the owner's saved talks (shared with the drawer); null = still loading.
  final List<CeoSavedChat>? talks;

  /// DEV-000265: the talk on screen got its id on the server (its first message) or was opened again: remember it.
  /// `(null, null)` = the talk could not be opened (a fresh chat shows).
  final void Function(String? id, String? title) onTalk;
  final VoidCallback onTalksChanged;

  @override
  State<_NewChat> createState() => _NewChatState();
}

/// One message of the new chat. [at] = when it was sent here (null for a talk opened again); [saved] = the server has it.
class _Turn {
  const _Turn({required this.you, required this.text, this.waiting = false, this.files = const [], this.at, this.saved = false});
  final bool you;
  final String text;

  /// Saved on the server while Sarvi was still replying; it goes with the next turn (DEV-000258).
  final bool waiting;

  /// DEV-000264: sent with the message; an empty `path` = still uploading.
  final List<CeoFile> files;
  final DateTime? at;
  final bool saved;

  _Turn copy({bool? waiting, List<CeoFile>? files, bool? saved}) =>
      _Turn(you: you, text: text, waiting: waiting ?? this.waiting, files: files ?? this.files, at: at, saved: saved ?? this.saved);
}

class _NewChatState extends State<_NewChat> {
  final _text = TextEditingController();
  final _pick = CeoPick();
  final _scroll = ScrollController();
  String? _project;
  List<CeoDraft> _drafts = const [];
  String _chatId = '${DateTime.now().microsecondsSinceEpoch}-${Random.secure().nextInt(1 << 32)}';

  /// DEV-000265: opening a saved talk — a spinner, not the welcome screen, until its messages are here.
  bool _opening = false;

  final _turns = <_Turn>[];

  /// Calls in flight. The box never locks: a message sent meanwhile is saved and waits (DEV-000258).
  int _replying = 0;

  /// DEV-000263: since when Sarvi has been replying (for "Sarvi is replying · 8s").
  DateTime? _replyingSince;
  Stream<String>? _draft;

  /// The owner scrolled up: show "Jump to latest".
  bool _away = false;

  /// After an error nothing is flushed by itself until the next message.
  bool _paused = false;
  Timer? _flush;

  /// DEV-000258 / DEV-000265: earlier talks — every one, newest first; a talk that raised a ticket stays, with its ticket.
  List<CeoSavedChat>? get _saved => widget.talks?.take(6).toList();

  /// DEV-000265: Sarvi's open items from chat (shown on the empty New chat screen).
  List<SarviTodo> _todos = const [];

  int get _waiting => _turns.where((t) => t.waiting).length;

  @override
  void initState() {
    super.initState();
    widget.repo.todos().then((v) {
      if (mounted) setState(() => _todos = v);
    }, onError: (_) {});
    _scroll.addListener(() {
      // Reversed list: 0 = the newest message.
      final away = _scroll.hasClients && _scroll.offset > 240;
      if (away != _away) setState(() => _away = away);
    });
    final talk = widget.initialTalk;
    if (talk != null) {
      _chatId = talk;
      _opening = true;
      _reload(talk).then((ok) {
        if (!mounted) return;
        setState(() => _opening = false);
        // Gone or not this user's: a fresh chat instead (nothing is shown as an error on the first screen).
        if (!ok) widget.onTalk(null, null);
        _scheduleFlush();
      });
    }
  }

  @override
  void dispose() {
    _flush?.cancel();
    _text.dispose();
    _pick.dispose();
    _scroll.dispose();
    super.dispose();
  }

  void _toLatest() {
    if (_scroll.hasClients) _scroll.animateTo(0, duration: const Duration(milliseconds: 250), curve: Curves.easeOut);
  }

  /// Reads the talk back from the server — what was saved stays, even after an error.
  Future<bool> _reload(String id) async {
    try {
      final c = await widget.repo.loadChat(id);
      if (!mounted) return true;
      if (c.startedTaskId != null) {
        widget.onSent(c.startedTaskId!);
        return true;
      }
      setState(() {
        _chatId = id;
        _project = c.projectId ?? _project;
        // DEV-000265: each message keeps the time the server saved; a message sent on this screen keeps its own.
        final times = {for (final t in _turns) if (t.at != null) '${t.you}|${t.text}': t.at};
        _turns
          ..clear()
          ..addAll([for (final m in c.messages) _Turn(you: m.you, text: m.text, files: m.files, saved: true, at: times['${m.you}|${m.text}'] ?? m.at)]);
        // The last `waiting` messages the user sent after Sarvi's last reply still wait.
        var n = c.waiting;
        for (var i = _turns.length - 1; i >= 0 && n > 0; i--) {
          if (!_turns[i].you) break;
          _turns[i] = _turns[i].copy(waiting: true);
          n--;
        }
      });
      widget.onTalk(id, c.title.isNotEmpty ? c.title : c.messages.where((m) => m.you).firstOrNull?.text);
      return true;
    } catch (_) {
      return false;
    }
  }

  Future<void> _openFile(CeoFile f) async {
    try {
      await launchUrl(Uri.parse(await widget.repo.fileUrl(f.path)), mode: LaunchMode.externalApplication);
    } catch (e) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(errorText(e))));
    }
  }

  void _scheduleFlush() {
    _flush?.cancel();
    if (_replying > 0 || _waiting == 0 || _paused) return;
    _flush = Timer(const Duration(milliseconds: 1500), () {
      if (mounted && _replying == 0 && _waiting > 0 && !_paused) _call(null);
    });
  }

  /// DEV-000263: an error says what happened in plain words and offers Retry (the waiting messages, or the text that
  /// came back to the box).
  void _failed(Object e) {
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text(errorText(e)),
        duration: const Duration(seconds: 8),
        action: SnackBarAction(
          label: 'Retry',
          onPressed: () {
            if (!mounted) return;
            _paused = false;
            if (_waiting > 0 && _replying == 0) {
              _call(null);
            } else if (_text.text.trim().isNotEmpty) {
              _send();
            }
          },
        ),
      ),
    );
  }

  /// DEV-000265 (gap 11): the reply to the last message sent (or the "Raised DEV-…" line), for a voice call.
  String? _lastReply;

  /// DEV-000265 (gap 11): a voice call: each thing said is sent like a typed message, and its reply is read aloud.
  Future<void> _startCall() => SarviCallScreen.open(context, (said) async {
    _lastReply = null;
    await _call(said);
    return _lastReply;
  });

  Future<void> _send([String? tapped]) async {
    final text = (tapped ?? _text.text).trim();
    if (text.isEmpty) return;
    // DEV-000263: no "Shall I start?" any more. When the owner tells Sarvi to start, the server starts it at once (after
    // the reset when the 5-hour limit is nearly full) and answers in one line.
    if (tapped == null) _text.clear();
    _paused = false;
    // DEV-000264: what is in the box goes with this message, as with Claude.
    final sending = _drafts;
    if (sending.isNotEmpty) setState(() => _drafts = const []);
    await _call(text, sending: sending);
  }

  /// [text] null = send what waits. [sending] = files attached to this message.
  Future<void> _call(String? text, {bool after = false, List<CeoDraft> sending = const []}) async {
    // DEV-000263: the message shows at once as a bubble, and "Sarvi is replying" starts right away.
    var turn = text == null
        ? null
        : _Turn(you: true, text: text, waiting: _replying > 0, at: DateTime.now(), files: [for (final d in sending) CeoFile(path: '', name: d.name, type: lookupMimeType(d.name) ?? '', size: d.size)]);
    final first = turn != null && _turns.isEmpty;
    setState(() {
      if (turn != null) _turns.add(turn!);
      if (_replying == 0) {
        _replyingSince = DateTime.now();
        // DEV-000265: the reply as Sarvi writes it, word by word.
        _draft = CeoRepository().draft(_chatId);
      }
      _replying++;
    });
    if (turn != null) _toLatest();
    // DEV-000265: the talk is saved on the server with its first message: remember it; its first line is its title.
    if (first) widget.onTalk(_chatId, text);
    void replace(_Turn next) {
      final i = turn == null ? -1 : _turns.indexOf(turn!);
      turn = next;
      if (i >= 0) setState(() => _turns[i] = next);
    }

    try {
      // DEV-000264: the files go with their message, so Sarvi reads them now (and they go with the work later).
      final List<CeoFile> up;
      try {
        up = await widget.repo.upload(sending);
      } catch (e) {
        // Not sent: the message and its files go back to the box.
        if (!mounted) return;
        _failed(e);
        setState(() {
          _turns.remove(turn);
          _drafts = [...sending, ..._drafts].take(ceoMaxFiles).toList();
        });
        if (_text.text.isEmpty && text != null) _text.text = text;
        return;
      }
      if (up.isNotEmpty && turn != null) replace(turn!.copy(files: up));
      final r = await widget.repo.discuss(
        _chatId,
        text ?? '',
        _project,
        flush: text == null,
        files: up,
        model: _pick.model,
        effort: _pick.effort,
        startAfterReset: after,
      );
      if (!mounted) return;
      _lastReply = r.reply;
      if (r.taskId != null) {
        // DEV-000263: the one-line "Raised DEV-… and started: …" (it is also the last message of the task's chat).
        if (r.reply.isNotEmpty) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(r.reply)));
        widget.onTalksChanged();
        widget.onSent(r.taskId!);
        return;
      }
      // Sarvi is still replying: this message waits (saved) and is answered with the next reply.
      if (r.queued) {
        if (turn != null) replace(turn!.copy(waiting: true, saved: true));
        return;
      }
      setState(() {
        // Everything up to this message (or all, for a flush) is answered now; the reply goes right after it.
        final upTo = turn == null ? _turns.length - 1 : _turns.indexOf(turn!);
        for (var i = 0; i <= upTo; i++) {
          if (_turns[i].you && (_turns[i].waiting || !_turns[i].saved)) _turns[i] = _turns[i].copy(waiting: false, saved: true);
        }
        if (!r.empty && r.reply.isNotEmpty) _turns.insert(upTo + 1, _Turn(you: false, text: r.reply, at: DateTime.now(), saved: true));
      });
      widget.onTalksChanged();
    } catch (e) {
      if (!mounted) return;
      _paused = true;
      _failed(e);
      // The server keeps the message: show what it has. Only if that fails too, give the text back to the box.
      final ok = await _reload(_chatId);
      final lost = turn;
      if (!ok && mounted && lost != null) {
        setState(() {
          _turns.remove(lost);
          _drafts = [...sending, ..._drafts].take(ceoMaxFiles).toList();
        });
        if (_text.text.isEmpty) _text.text = lost.text;
      }
    } finally {
      if (mounted) {
        setState(() {
          _replying--;
          if (_replying == 0) {
            _replyingSince = null;
            _draft = null;
          }
        });
        _scheduleFlush();
      }
    }
  }

  Widget _you(_Turn x) {
    final muted = Wa.muted(context);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.end,
      children: [
        _SentFiles(files: x.files, onOpen: _openFile),
        // DEV-000265: like Claude, press and hold a sent message to copy it, or to change it and send it again.
        GestureDetector(
          onLongPress: x.saved ? () => _youActions(x) : null,
          child: _Bubble(
            text: x.text,
            by: x.at == null ? null : istClockOrDay(x.at),
            state: x.saved ? _Sent.saved : _Sent.sending,
            bottom: x.waiting ? 4 : 14,
          ),
        ),
        if (x.waiting)
          Padding(
            padding: const EdgeInsets.only(bottom: 10, right: 4),
            child: Text('Saved · goes to Sarvi with the next reply', style: Ty.caption.copyWith(color: muted)),
          ),
      ],
    );
  }

  Future<void> _youActions(_Turn x) async {
    final pick = await showModalBottomSheet<String>(
      context: context,
      showDragHandle: true,
      builder: (c) => SafeArea(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            ListTile(leading: const Icon(Icons.copy_rounded), title: const Text('Copy'), onTap: () => Navigator.pop(c, 'copy')),
            ListTile(leading: const Icon(Icons.edit_outlined), title: const Text('Edit and send again'), onTap: () => Navigator.pop(c, 'edit')),
          ],
        ),
      ),
    );
    if (!mounted || pick == null) return;
    if (pick == 'copy') {
      await Clipboard.setData(ClipboardData(text: x.text));
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Copied')));
    } else {
      _text
        ..text = x.text
        ..selection = TextSelection.collapsed(offset: x.text.length);
    }
  }

  Widget _sarvi(_Turn x) => Padding(
    padding: const EdgeInsets.only(bottom: 10),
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
              SarviMarkdown(text: x.text),
              ReplyFooter(time: x.at == null ? null : istClockOrDay(x.at), onCopy: () => copyText(context, markdownPlain(x.text)), speak: markdownPlain(x.text)),
            ],
          ),
        ),
      ],
    ),
  );

  @override
  Widget build(BuildContext context) {
    return Column(
      children: [
        if (_turns.isNotEmpty)
          Expanded(
            child: Stack(
              children: [
                // Reversed: the newest message stays in view.
                ListView(
                  controller: _scroll,
                  reverse: true,
                  keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
                  padding: const EdgeInsets.fromLTRB(16, 16, 16, 8),
                  children: [
                    if (_replying > 0)
                      StreamBuilder<String>(
                        stream: _draft,
                        builder: (context, snap) {
                          final draft = (snap.data ?? '').trim();
                          return Padding(
                            padding: const EdgeInsets.only(bottom: 8),
                            child: draft.isEmpty
                                ? Row(
                                    children: [
                                      const _Avatar(),
                                      const SizedBox(width: 12),
                                      const _Dots(),
                                      const SizedBox(width: 10),
                                      Expanded(child: TickingText(label: 'Sarvi is replying', since: _replyingSince)),
                                    ],
                                  )
                                // DEV-000265: the reply so far, as Sarvi writes it.
                                : Row(
                                    crossAxisAlignment: CrossAxisAlignment.start,
                                    children: [
                                      const _Avatar(),
                                      const SizedBox(width: 10),
                                      Expanded(
                                        child: Column(
                                          crossAxisAlignment: CrossAxisAlignment.start,
                                          children: [
                                            SarviMarkdown(text: draft),
                                            TickingText(label: 'Sarvi is replying', since: _replyingSince),
                                          ],
                                        ),
                                      ),
                                    ],
                                  ),
                          );
                        },
                      ),
                    for (final x in _turns.reversed)
                      if (x.you && x.waiting) Opacity(opacity: .6, child: _you(x)) else if (x.you) _you(x) else _sarvi(x),
                  ],
                ),
                Positioned(right: 12, bottom: 8, child: JumpToLatest(visible: _away, onTap: _toLatest)),
              ],
            ),
          )
        else if (_opening)
          const Expanded(child: LoadingState())
        else
          Expanded(
            child: Center(
              child: SingleChildScrollView(
                padding: const EdgeInsets.all(28),
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    const SarviLogo(size: 56),
                    const SizedBox(height: 16),
                    const Text(
                      'What should we build today?',
                      textAlign: TextAlign.center,
                      style: Ty.hero,
                    ),
                    const SizedBox(height: 8),
                    Text(
                      'Talk it over with Sarvi first. When you tell Sarvi to raise the ticket or start, it does, and nothing is deployed without your approval.',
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
                    // DEV-000265: Sarvi's open items from chat, like Claude's task list.
                    if (_todos.isNotEmpty) ...[
                      const SizedBox(height: 24),
                      Align(alignment: Alignment.centerLeft, child: Text('Open items', style: Ty.caption.copyWith(color: Wa.muted(context), fontWeight: FontWeight.w600))),
                      const SizedBox(height: 6),
                      for (final x in _todos.take(8))
                        ListTile(
                          dense: true,
                          contentPadding: EdgeInsets.zero,
                          leading: Icon(x.state == 'blocked' ? Icons.block : Icons.radio_button_unchecked, size: 18, color: x.state == 'waitingYou' ? Wa.accent : Wa.muted(context)),
                          title: Text(x.title, maxLines: 2, overflow: TextOverflow.ellipsis),
                          subtitle: Text([x.stateText, if (x.note.isNotEmpty) x.note].join(' · '), maxLines: 1, overflow: TextOverflow.ellipsis, style: Ty.caption.copyWith(color: Wa.muted(context))),
                          trailing: IconButton(
                            tooltip: 'Mark done',
                            icon: const Icon(Icons.check, size: 20),
                            onPressed: () async {
                              setState(() => _todos = _todos.where((y) => y.id != x.id).toList());
                              try {
                                await widget.repo.setTodo(x.id, 'done');
                              } catch (_) {
                                if (mounted) setState(() => _todos = [x, ..._todos]);
                              }
                            },
                          ),
                        ),
                    ],
                    if (_saved?.isNotEmpty ?? false) ...[
                      const SizedBox(height: 24),
                      Align(alignment: Alignment.centerLeft, child: Text('Earlier talks', style: Ty.caption.copyWith(color: Wa.muted(context), fontWeight: FontWeight.w600))),
                      const SizedBox(height: 6),
                      for (final c in _saved!)
                        ListTile(
                          dense: true,
                          contentPadding: EdgeInsets.zero,
                          leading: Icon(Icons.chat_bubble_outline, size: 18, color: Wa.muted(context)),
                          title: Text(c.title.isEmpty ? 'Untitled talk' : c.title, maxLines: 1, overflow: TextOverflow.ellipsis),
                          subtitle: Text(c.waiting > 0 ? '${_ago(c.updatedAt)} · ${c.waiting} waiting' : _ago(c.updatedAt), style: Ty.caption.copyWith(color: Wa.muted(context))),
                          // DEV-000265: a talk that raised a ticket stays listed with its ticket; a tap opens that ticket's chat.
                          trailing: c.startedTaskId == null ? null : TalkTicketChip(ticketId: c.ticketId),
                          onTap: () async {
                            if (c.startedTaskId != null) return widget.onSent(c.startedTaskId!);
                            final ok = await _reload(c.chatId);
                            if (!mounted) return;
                            if (ok) {
                              _scheduleFlush();
                            } else {
                              ScaffoldMessenger.of(this.context).showSnackBar(const SnackBar(content: Text('Could not open this talk. Check the connection and try again.')));
                            }
                          },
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
          min: 1,
          sending: false,
          drafts: _drafts,
          onDrafts: (v) => setState(() => _drafts = v),
          hint: 'Message Sarvi…',
          onFocus: _toLatest,
          onCall: _startCall,
          tools: PickChips(pick: _pick, enabled: _replying == 0),
          leading: _ProjectChip(projects: widget.projects, value: _project, onChanged: (v) => setState(() => _project = v)),
        ),
      ],
    );
  }
}

/// DEV-000263: the project as a small chip in the box's one row (short name or "No project"); a tap opens the list.
class _ProjectChip extends StatelessWidget {
  const _ProjectChip({required this.projects, required this.value, required this.onChanged});
  final List<CeoProject> projects;
  final String? value;
  final ValueChanged<String?> onChanged;

  @override
  Widget build(BuildContext context) {
    final name = value == null ? 'No project' : _projectName(projects, value);
    return PopupMenuButton<String>(
      tooltip: 'Project',
      onSelected: (v) => onChanged(v == _noProject ? null : v),
      itemBuilder: (_) => [
        CheckedPopupMenuItem(value: _noProject, checked: value == null, child: const Text('No project')),
        for (final p in projects)
          CheckedPopupMenuItem(
            value: p.id,
            checked: value == p.id,
            child: Row(mainAxisSize: MainAxisSize.min, children: [ProjectLogo(projectId: p.id, name: p.name, size: 20), const SizedBox(width: 8), Flexible(child: Text(p.name, overflow: TextOverflow.ellipsis))]),
          ),
      ],
      child: ComposerChip(
        label: name,
        icon: Icons.folder_outlined,
        maxWidth: 120,
        leading: value == null ? null : ProjectLogo(projectId: value!, name: name, size: 14),
      ),
    );
  }
}

class _TaskChat extends StatefulWidget {
  const _TaskChat({super.key, required this.repo, required this.task, required this.ticket, required this.projects, required this.usage, this.queueTotal});

  /// Number of tickets in this task's deploy queue (null = not queued).
  final int? queueTotal;
  final CeoUsage? usage;
  final CeoRepository repo;
  final CeoTask task;

  /// The ticket this chat belongs to (null = none or not loaded yet).
  final Ticket? ticket;
  final List<CeoProject> projects;

  @override
  State<_TaskChat> createState() => _TaskChatState();
}

class _TaskChatState extends State<_TaskChat> with WidgetsBindingObserver {
  final _text = TextEditingController();
  final _scroll = ScrollController();
  StreamSubscription<List<CeoEvent>>? _sub;
  StreamSubscription<List<CeoChange>>? _changesSub;
  List<CeoEvent>? _events;

  /// A ticket raised from a Sarvi chat: Master sees its thread here, drawn exactly as on the ticket screen.
  StreamSubscription<List<TicketComment>>? _threadSub;
  StreamSubscription<List<TicketComment>>? _chatSub;
  List<TicketComment> _thread = const [];
  List<TicketComment> _chat = const [];
  List<CeoChange> _changes = const [];
  String? _acting;

  /// DEV-000265: Sarvi's reply in this task's chat while it is being written.
  Stream<String>? _taskDraft;
  List<CeoDraft> _drafts = const [];
  final _pick = CeoPick();

  /// DEV-000258: messages sent while Sarvi works or replies — saved on the server, talked over together when free.
  StreamSubscription<List<CeoQueued>>? _pendingSub;
  List<CeoQueued> _pending = const [];

  /// After a failed reply the waiting messages go again with the next message, not in a loop.
  bool _paused = false;
  Timer? _flushTimer;

  /// DEV-000263: the owner's messages shown at once, before the server has saved them (they go when it has).
  final _outgoing = <({String text, DateTime at, List<CeoFile> files})>[];

  /// DEV-000263: since when Sarvi has been replying, and when this screen saw the current run start.
  DateTime? _replyingSince;
  DateTime? _seenBusy;

  /// The owner scrolled up: new messages do not pull the chat down, "Jump to latest" shows instead.
  bool _away = false;

  /// DEV-000260: Sarvi stopped mid-work with a question; the answer continues the same work (same branch and session).
  bool get _answering => widget.task.status == 'waitingYou' && widget.task.askCeo != null;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _scroll.addListener(_onScroll);
    if (_hidden) {
      _events = const [];
    } else {
      _sub = widget.repo.events(widget.task.id).listen((v) {
        final first = _events == null;
        setState(() {
          _events = v;
          // A message the server now has replaces its "sending" copy.
          _outgoing.removeWhere((o) => v.any((e) => e.role == 'you' && (e.text ?? '').trim() == o.text && (e.at == null || !e.at!.isBefore(o.at.subtract(const Duration(minutes: 2))))));
        });
        _toEnd(jump: first);
      });
    }
    _changesSub = widget.repo.changes(widget.task.id).listen((v) {
      if (mounted) setState(() => _changes = v);
    }, onError: (_) {});
    if (!_hidden) {
      _pendingSub = widget.repo.pending(widget.task.id).listen((v) {
        if (!mounted) return;
        setState(() => _pending = v);
        _flushQueue();
      }, onError: (_) {});
    }
    _watchThread();
  }

  /// The ticket list may arrive after the chat opens, so this is also tried on every update.
  void _watchThread() {
    final ticket = widget.ticket;
    if (_threadSub != null || ticket == null || !ticket.sarviChat || !_master) return;
    final repo = locator<TicketRepository>();
    _threadSub = repo.comments(ticket.id).listen((v) {
      if (mounted) setState(() => _thread = v);
    }, onError: (_) {});
    _chatSub = repo.chat(ticket.id).listen((v) {
      if (!mounted) return;
      setState(() => _chat = v);
      _toEnd();
    }, onError: (_) {});
  }

  void _onScroll() {
    if (!_scroll.hasClients) return;
    // DEV-000265: the list is reversed, so 0 is the newest message.
    final away = _scroll.position.pixels > 240;
    if (away != _away) setState(() => _away = away);
  }

  /// The keyboard opened or closed: keep the last message in view (unless the owner scrolled up to read).
  @override
  void didChangeMetrics() {
    if (!_away) _toEnd(jump: true);
  }

  @override
  void didUpdateWidget(_TaskChat old) {
    super.didUpdateWidget(old);
    if (!old.task.busy && widget.task.busy) _seenBusy = DateTime.now();
    _watchThread();
    if (old.task.progress != widget.task.progress) _toEnd();
    _flushQueue();
  }

  /// A finished / discarded chat whose ticket is still open (not Closed, Live or Discarded) can be answered: the reply
  /// starts new work on the ticket (same as the web).
  bool get _reopenable {
    final tk = widget.ticket;
    return !widget.task.busy && tk != null && tk.status != TicketStatus.closed && tk.status != TicketStatus.live && const {'rejected', 'done'}.contains(widget.task.status);
  }

  // DEV-000231: Approve / deploy, the queue order, and the answer to Sarvi's yes / no question are Master only.
  bool get _master => locator<SessionService>().me.master;
  bool get _masterOnlyAnswer => widget.task.asking && !_master;

  /// A Sarvi chat is Master's: others see the task's status here, not its thread or attachments.
  bool get _hidden => widget.task.masterChat && !_master;

  bool get _canChange => !_hidden && !_masterOnlyAnswer && (widget.task.canChange || _reopenable);

  /// Sarvi is free again: the messages that waited are talked over together (the server reads them itself).
  void _flushQueue() {
    _flushTimer?.cancel();
    if (_pending.isEmpty || _acting != null || !_canChange || _paused) return;
    _flushTimer = Timer(const Duration(milliseconds: 1500), () {
      if (mounted && _pending.isNotEmpty && _acting == null && _canChange && !_paused) _act('changes', flush: true);
    });
  }

  /// Waiting for the Claude limit: the server saves the message (or answers "Check limit"); the box is never locked.
  void _sendWhileWaiting() {
    if (_drafts.isNotEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Files can be added after Sarvi resumes. Send the text only, or press Try now first.')));
      return;
    }
    _act('changes', text: _text.text.trim(), afterReset: false);
  }

  // Saved on the server at once (never lost), and talked over when Sarvi is free. DEV-000264: the files in the box wait with it.
  Future<void> _queueMessage() async {
    final text = _text.text.trim();
    if (text.isEmpty) return;
    _text.clear();
    _paused = false;
    final sending = _drafts;
    if (sending.isNotEmpty) setState(() => _drafts = const []);
    try {
      final files = await widget.repo.upload(sending);
      await widget.repo.discussTask(widget.task.id, text, files: files, model: _pick.model, effort: _pick.effort);
    } catch (e) {
      if (!mounted) return;
      if (_text.text.isEmpty) _text.text = text;
      if (sending.isNotEmpty) setState(() => _drafts = [...sending, ..._drafts].take(ceoMaxFiles).toList());
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(errorText(e))));
    }
  }

  Future<void> _unqueue(CeoQueued q) async {
    try {
      await widget.repo.removePending(widget.task.id, q.id);
      if (mounted && _text.text.trim().isEmpty) _text.text = q.text;
    } catch (e) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(errorText(e))));
    }
  }

  /// To the newest message. Without [force] it stays put while the owner reads further up.
  /// DEV-000265: the list is reversed (offset 0 = the newest message at the bottom), so a chat opens at the bottom and
  /// stays there while replies, markdown and pictures lay out late — no jump to a `maxScrollExtent` measured too early.
  void _toEnd({bool force = false, bool jump = false}) {
    if (_away && !force) return;
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!_scroll.hasClients || _scroll.offset == 0) return;
      jump ? _scroll.jumpTo(0) : _scroll.animateTo(0, duration: const Duration(milliseconds: 250), curve: Curves.easeOut);
    });
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _flushTimer?.cancel();
    _pendingSub?.cancel();
    _sub?.cancel();
    _changesSub?.cancel();
    _threadSub?.cancel();
    _chatSub?.cancel();
    _text.dispose();
    _scroll.dispose();
    _pick.dispose();
    super.dispose();
  }

  CeoProject? get _project => widget.projects.where((p) => p.id == widget.task.projectId).firstOrNull;

  Future<void> _act(String action, {String? text, String? projectId, bool? afterReset, bool flush = false}) async {
    // A message is talked over first (`ceoDiscuss`). The answer to Sarvi's mid-work question starts work, so the 5-hour
    // limit warning is asked then. DEV-000263: work the owner tells Sarvi to do waits for the reset on the server.
    final asked = _answering && !flush;
    if (action == 'changes' && !flush) _paused = false;
    if (action == 'changes' && asked && text != 'no' && afterReset == null) {
      afterReset = await askLimit(context, widget.usage);
      if (afterReset == null || !mounted) return;
    }
    // DEV-000263: the message shows at once as a bubble ("sending"), and "Sarvi is replying" starts right away.
    final said = action == 'changes' && !flush && (text ?? '').trim().isNotEmpty
        ? (text: text!.trim(), at: DateTime.now(), files: [for (final d in _drafts) CeoFile(path: '', name: d.name, type: lookupMimeType(d.name) ?? '', size: d.size)])
        : null;
    setState(() {
      _acting = action;
      if (action == 'changes') {
        _replyingSince = DateTime.now();
        // DEV-000265: listen to the reply while Sarvi writes it.
        _taskDraft = widget.repo.draft('task-${widget.task.id}');
      }
      if (said != null) _outgoing.add(said);
    });
    if (said != null) _toEnd(force: true);
    try {
      if (action == 'changes') {
        // DEV-000264: the files go with their message, so Sarvi reads them now (and they go with the work its yes starts).
        final sending = flush ? const <CeoDraft>[] : _drafts;
        final files = await widget.repo.upload(sending);
        final started = await widget.repo.discussTask(
          widget.task.id,
          flush ? '' : text ?? '',
          flush: flush,
          files: files,
          model: _pick.model,
          effort: _pick.effort,
          startAfterReset: afterReset ?? false,
        );
        if (!flush && _text.text.trim() == text) _text.clear();
        // Sent: the task's chat shows them with the message now.
        _drafts = [for (final d in _drafts) if (!sending.contains(d)) d];
        if (started) _drafts = const [];
      } else {
        await widget.repo.action(widget.task.id, action, text: text, projectId: projectId);
      }
    } catch (e) {
      // DEV-000258: a failed reply leaves the messages waiting on the task; they go again with the next message.
      if (action == 'changes') _paused = true;
      if (mounted) {
        if (said != null) setState(() => _outgoing.remove(said));
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(errorText(e)),
            duration: Duration(seconds: action == 'changes' ? 8 : 4),
            // DEV-000263: Retry sends what waits on the task, or the text that stayed in the box.
            action: action != 'changes'
                ? null
                : SnackBarAction(
                    label: 'Retry',
                    onPressed: () {
                      if (!mounted || _acting != null) return;
                      _paused = false;
                      if (_pending.isNotEmpty) {
                        _act('changes', flush: true);
                      } else if (!flush && (text ?? '').trim().isNotEmpty) {
                        _act('changes', text: text, afterReset: afterReset);
                      }
                    },
                  ),
          ),
        );
      }
    } finally {
      if (mounted) {
        setState(() {
          _acting = null;
          _taskDraft = null;
          _replyingSince = null;
        });
        // The server has it by now; if the list has not shown it yet, the copy goes a little later.
        if (said != null) {
          Timer(const Duration(seconds: 6), () {
            if (mounted && _outgoing.remove(said)) setState(() {});
          });
        }
        _flushQueue();
      }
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
      if (mounted) {
        setState(() {
          _acting = null;
          _taskDraft = null;
        });
      }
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
    'deployApproved' => (e.text?.isNotEmpty ?? false) ? e.text! : 'Deploy approved',
    'reject' => 'Discarded',
    'apk' => 'Asked for production APK',
    'live' => 'Asked to make web live',
    _ => e.text ?? '',
  };

  @override
  Widget build(BuildContext context) {
    final task = widget.task;
    final waiting = task.status == 'waitingLimit';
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
      // DEV-000252: a task with a ticket has the ticket's own buttons (one main button + ⋮), same as the Tickets screens.
      if (!task.busy && widget.ticket != null)
        MakeLiveBar(
          ticket: widget.ticket!,
          extra: [
            if (_master && task.status == 'failed' && _deployHold) (label: 'Retry deploy', run: _acting != null ? null : () => _act('retryDeploy')),
            // The ticket's own Discard covers Testing / Review / Approved / Hold; a failed run elsewhere keeps this one.
            if (task.status == 'failed' && const {TicketStatus.open, TicketStatus.inProcess}.contains(widget.ticket!.status))
              (label: 'Discard', run: () => _confirm('reject', 'Discard', "This deletes Sarvi's branch and all its changes. It cannot be undone. Nothing is deployed.", danger: true)),
          ],
        ),
      if (widget.ticket == null && _master && !task.busy && task.status == 'preview') ...[
        FilledButton.icon(
          style: FilledButton.styleFrom(backgroundColor: TicketPick.live.color),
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
      // DEV-000206 (9): one position picker (the owner chooses the exact place) instead of two easy-to-mis-tap buttons.
      if (_master && !task.busy && task.status == 'approved' && task.queuePos != null && (widget.queueTotal ?? 0) > 1)
        DropdownButton<int>(
          value: task.queuePos,
          hint: const Text('Deploy position'),
          items: [for (var n = 1; n <= widget.queueTotal!; n++) DropdownMenuItem(value: n, child: Text('Deploy #$n'))],
          onChanged: _acting != null ? null : (n) => n == null || n == task.queuePos ? null : _moveInQueue(n),
        ),
      if (!task.busy && task.status == 'deployed' && ((task.webReleasePending && project?.web == true) || (task.apkReleasePending && project?.mobile == true)))
        const Chip(label: Text('Web live / APK: use the project\'s button under Pending deploy')),
      if (widget.ticket == null && _master && !task.busy && task.status == 'failed' && _deployHold)
        FilledButton.icon(
          style: FilledButton.styleFrom(backgroundColor: Colors.green),
          onPressed: _acting != null ? null : () => _act('retryDeploy'),
          icon: const Icon(Icons.rocket_launch_outlined, size: 16),
          label: const Text('Retry deploy'),
        ),
      if (widget.ticket == null && !task.busy && const {'preview', 'approved', 'failed', 'waitingYou'}.contains(task.status))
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
              : Stack(
                  children: [
                    // DEV-000265: reversed, so the newest message is at the bottom from the first frame.
                    ListView(
                  controller: _scroll,
                  reverse: true,
                  keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
                  padding: const EdgeInsets.fromLTRB(16, 16, 16, 8),
                  children: <Widget>[
                    if (_hidden) Center(child: Text(errorText('core.err.sarviChatMaster'),textAlign: TextAlign.center, style: Ty.small.copyWith(color: Wa.muted(context)))),
                    if (_chat.isNotEmpty)
                      for (final c in TicketRepository.merged(_thread, _chat)) CommentTile(c)
                    else if (events.isEmpty && !_hidden && !task.busy && _outgoing.isEmpty)
                      Padding(
                        padding: const EdgeInsets.symmetric(vertical: 32),
                        child: Text('No messages in this chat yet.', textAlign: TextAlign.center, style: Ty.caption.copyWith(color: Wa.muted(context))),
                      )
                    else
                      for (final e in events) _Message(e: e, owner: task.byName, youText: _youText(e), onOpen: (f) => _openFile(f)),
                    // DEV-000263: sent from this screen, not saved yet — shown at once with a clock.
                    for (final o in _outgoing) ...[
                      _SentFiles(files: o.files, onOpen: _openFile),
                      _Bubble(text: o.text, by: istClockOrDay(o.at), state: _Sent.sending),
                    ],
                    if (!task.busy && _acting == 'changes')
                      // DEV-000265: the reply so far, as Sarvi writes it (as in a new chat).
                      StreamBuilder<String>(
                        stream: _taskDraft,
                        builder: (context, snap) {
                          final draft = _hidden ? '' : (snap.data ?? '').trim();
                          return Padding(
                            padding: const EdgeInsets.only(bottom: 8),
                            child: draft.isEmpty
                                ? Row(
                                    children: [
                                      const _Avatar(),
                                      const SizedBox(width: 12),
                                      const _Dots(),
                                      const SizedBox(width: 10),
                                      Expanded(child: TickingText(label: 'Sarvi is replying', since: _replyingSince)),
                                    ],
                                  )
                                : Row(
                                    crossAxisAlignment: CrossAxisAlignment.start,
                                    children: [
                                      const _Avatar(),
                                      const SizedBox(width: 10),
                                      Expanded(
                                        child: Column(
                                          crossAxisAlignment: CrossAxisAlignment.start,
                                          children: [
                                            SarviMarkdown(text: draft),
                                            TickingText(label: 'Sarvi is replying', since: _replyingSince),
                                          ],
                                        ),
                                      ),
                                    ],
                                  ),
                          );
                        },
                      ),
                    if (task.busy)
                      _Thinking(
                        label: ceoStatusText(task.status, null, task.deployCurrent),
                        text: task.busy && !_hidden ? (task.progress ??(task.waiting ? 'Starting the cloud job (about a minute)…' : null)) : null,
                        steps: _hidden ? const [] : task.steps,
                      ),
                    // DEV-000259: what Sarvi did, kept after the run (collapsed under the result).
                    if (!task.busy && !_hidden && task.steps.isNotEmpty) _StepsCard(steps: task.steps),
                    if (task.busy && task.status == 'working') ChangesCard(changes: _changes, live: true),
                    if (!task.busy && const {'preview', 'failed', 'deployed', 'waitingYou'}.contains(task.status))
                      ChangesCard(changes: _changes, live: false, summary: _hidden ? null : task.changeSummary, onDiscard: task.status == 'preview' && _acting == null ? _discardFile : null),
                  ].reversed.toList(),
                    ),
                    Positioned(right: 12, bottom: 8, child: JumpToLatest(visible: _away, onTap: () => _toEnd(force: true))),
                  ],
                ),
        ),
        // DEV-000263: the live line at the bottom of the chat while Sarvi works ("Working · 2 min").
        if (task.busy && !_hidden) WorkingLine(label: ceoStatusText(task.status, null, task.deployCurrent), since: runStartedAt(task, events, seenBusy: _seenBusy)),
        if (_answering && !task.busy)
          Container(
            margin: const EdgeInsets.fromLTRB(16, 0, 16, 8),
            padding: const EdgeInsets.all(Sp.md),
            decoration: BoxDecoration(
              color: Colors.orange.withValues(alpha: .08),
              borderRadius: BorderRadius.circular(Rad.lg),
              border: Border.all(color: Colors.orange.withValues(alpha: .4)),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text('Waiting for your answer', style: Ty.title.copyWith(color: Wa.text(context))),
                const SizedBox(height: 4),
                Text(task.askCeo!, style: Ty.body.copyWith(color: Wa.text(context))),
                const SizedBox(height: 4),
                Text(
                  'Nothing risky was done. The work so far is kept, and Sarvi continues from here after your answer. To answer another way, type it below.',
                  style: Ty.caption.copyWith(color: Wa.muted(context)),
                ),
                const SizedBox(height: 8),
                if (_masterOnlyAnswer || _hidden)
                  Text(errorText('core.err.sarviMasterApproves'), style: Ty.caption.copyWith(color: Wa.muted(context)))
                else
                  Wrap(
                    spacing: Sp.sm,
                    children: [
                      FilledButton(onPressed: _acting != null ? null : () => _act('changes', text: 'yes'), child: const Text('Yes')),
                      OutlinedButton(onPressed: _acting != null ? null : () => _act('changes', text: 'no'), child: const Text('No')),
                    ],
                  ),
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
                const SizedBox(height: 8),
                Wrap(
                  spacing: 8,
                  runSpacing: 4,
                  children: [
                    FilledButton.icon(
                      onPressed: _acting != null ? null : () => _act('retryNow'),
                      icon: _acting == 'retryNow' ? const SizedBox(width: 14, height: 14, child: CircularProgressIndicator(strokeWidth: 2)) : const Icon(Icons.refresh, size: 16),
                      label: const Text('Try now'),
                    ),
                    TextButton.icon(
                      onPressed: _acting != null ? null : () => _act('cancel'),
                      icon: const Icon(Icons.close, size: 16),
                      label: const Text('Stop waiting'),
                    ),
                  ],
                ),
                const SizedBox(height: 4),
                Text(
                  'Try now: Sarvi checks the limit at once and continues if it is free. Stop waiting: Sarvi will not restart by itself; your work so far stays on the branch, send a message to continue.',
                  style: Ty.caption.copyWith(color: Wa.muted(context)),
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
              'Sarvi time ${_jobTime(task.agentMs!)} · ${task.agentRuns ?? 1} run(s)',
              style: Ty.caption,
            ),
          ),
        if (_pending.isNotEmpty)
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 0, 16, 4),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                for (final q in _pending)
                  Row(
                    children: [
                      const Icon(Icons.schedule_send_rounded, size: 16),
                      const SizedBox(width: 6),
                      Expanded(child: Text(q.byName == null ? q.text : '${q.byName}: ${q.text}', maxLines: 1, overflow: TextOverflow.ellipsis, style: Ty.caption)),
                      IconButton(tooltip: 'Remove waiting message', onPressed: () => _unqueue(q), icon: const Icon(Icons.close, size: 16)),
                    ],
                  ),
                Text(
                  task.busy ? 'Saved. Sarvi reads these when this step is done.' : 'Saved. Sarvi reads these with the next reply.',
                  style: Ty.caption.copyWith(color: Wa.muted(context)),
                ),
              ],
            ),
          ),
        _Composer(
          controller: _text,
          drafts: _drafts,
          onDrafts: (v) => setState(() => _drafts = v),
          enabled: !_hidden && !_masterOnlyAnswer && (_canChange || task.busy || waiting),
          queueMode: (!_canChange || _acting == 'changes') && !waiting,
          sending: false,
          min: _answering ? 1 : 3,
          tools: PickChips(pick: _pick, usedModel: task.modelUsed),
          onStop: task.stoppable ? () => _act('stop') : null,
          onFocus: () => _toEnd(force: true),
          stopping: _acting == 'stop' || task.stopRequested,
          onSend: waiting ? _sendWhileWaiting : (_canChange && _acting != 'changes' ? () => _act('changes', text: _text.text.trim()) : _queueMessage),
          hint: _hidden
              ? errorText('core.err.sarviChatMaster')
              : _masterOnlyAnswer
              ? "Only Master can answer Sarvi's question."
              : waiting
              ? 'Type a message — it is saved and handled when Sarvi resumes. Type "Check limit" for the status.'
              : _canChange
              ? 'What else should change?'
              : task.busy
              ? 'Sarvi is working… type your next message'
              : task.status == 'needsProject'
              ? 'Choose a project above'
              : 'This chat is finished — start a new chat',
        ),
      ],
    );
  }
}

/// DEV-000264: the files sent with a message of the new chat, above its bubble; a tap opens an uploaded one.
class _SentFiles extends StatelessWidget {
  const _SentFiles({required this.files, required this.onOpen});
  final List<CeoFile> files;
  final void Function(CeoFile f) onOpen;

  @override
  Widget build(BuildContext context) {
    if (files.isEmpty) return const SizedBox.shrink();
    return Align(
      alignment: Alignment.centerRight,
      child: Padding(
        padding: const EdgeInsets.only(bottom: 8, left: 48),
        child: _FileChips(
          files: [for (final f in files) (name: f.name, size: f.size, image: f.isImage, file: null)],
          onOpen: (i) => files[i].path.isEmpty ? null : onOpen(files[i]),
        ),
      ),
    );
  }
}

/// DEV-000263: the owner's message — sending (clock) until the server has it, then ✓.
enum _Sent { sending, saved }

class _Bubble extends StatelessWidget {
  const _Bubble({required this.text, this.by, this.state, this.bottom = 14});
  final String text;

  /// "Ramshree · 10:06 am" under the bubble.
  final String? by;
  final _Sent? state;
  final double bottom;

  @override
  Widget build(BuildContext context) {
    final muted = Wa.muted(context);
    return Align(
      alignment: Alignment.centerRight,
      child: Container(
        margin: EdgeInsets.only(bottom: bottom, left: 48),
        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
        decoration: BoxDecoration(color: Wa.surface2(context), borderRadius: BorderRadius.circular(Rad.sheet)),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.end,
          children: [
            SelectableText.rich(_inline(text, Ty.body.copyWith(height: 1.45, color: Wa.text(context)))),
            if (by != null || state != null)
              Padding(
                padding: const EdgeInsets.only(top: 4),
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    if (by != null) Flexible(child: Text(by!, style: Ty.small.copyWith(color: muted))),
                    if (state != null) ...[
                      const SizedBox(width: 4),
                      Semantics(
                        label: state == _Sent.saved ? 'Sent' : 'Sending',
                        child: Icon(state == _Sent.saved ? Icons.done_rounded : Icons.schedule_rounded, size: 13, color: state == _Sent.saved ? Wa.accent : muted),
                      ),
                    ],
                  ],
                ),
              ),
          ],
        ),
      ),
    );
  }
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
          // Every message in this list is saved on the server, so it has its ✓.
          if (youText.isNotEmpty) _Bubble(text: youText, by: '${e.byName ?? owner ?? '—'} · ${istClockOrDay(e.at)}', state: _Sent.saved),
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
    final text = e.text ?? '';
    return Padding(
      padding: const EdgeInsets.only(bottom: 10),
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
                // DEV-000263: headings, lists, bold, code and links as a chat app shows them.
                SarviMarkdown(text: text),
                if (e.link != null)
                  TextButton.icon(
                    style: TextButton.styleFrom(padding: EdgeInsets.zero),
                    onPressed: () => launchUrl(Uri.parse(e.link!), mode: LaunchMode.externalApplication),
                    icon: const Icon(Icons.download, size: 16),
                    label: const Text('Download APK'),
                  ),
                ReplyFooter(time: 'Sarvi · ${istClockOrDay(e.at)}', onCopy: () => copyText(context, markdownPlain(text)), speak: markdownPlain(text)),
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
    child: Center(child: child ?? const SarviLogo(size: 24)),
  );
}

class _Thinking extends StatelessWidget {
  const _Thinking({required this.label, this.text, this.steps = const []});
  final String label;
  final String? text;

  /// DEV-000259: the plain checklist; with it, the raw lines fold under "Technical details".
  final List<CeoStep> steps;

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
              if (steps.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 8), child: _StepList(steps: steps)),
              if (text != null && steps.isNotEmpty)
                ExpansionTile(
                  tilePadding: EdgeInsets.zero,
                  dense: true,
                  shape: const Border(),
                  collapsedShape: const Border(),
                  title: Text('Technical details', style: Ty.small.copyWith(color: Wa.muted(context))),
                  children: [_RawLines(text: text!)],
                )
              else if (text != null)
                _RawLines(text: text!),
            ],
          ),
        ),
      ],
    ),
  );
}

/// The last raw lines of the runner (`task.progress`).
class _RawLines extends StatelessWidget {
  const _RawLines({required this.text});
  final String text;

  @override
  Widget build(BuildContext context) => Container(
    width: double.infinity,
    margin: const EdgeInsets.only(top: 8),
    padding: const EdgeInsets.all(10),
    constraints: const BoxConstraints(maxHeight: 160),
    decoration: BoxDecoration(color: Wa.surface2(context), borderRadius: BorderRadius.circular(12)),
    child: SingleChildScrollView(
      reverse: true,
      child: Text(_clean(text), style: Ty.small.copyWith(fontFamily: 'monospace', height: 1.5, color: Wa.muted(context))),
    ),
  );
}

/// DEV-000259: Sarvi's work as a plain checklist — ✓ done, spinner in progress, ○ not started, ✕ stopped there.
class _StepList extends StatelessWidget {
  const _StepList({required this.steps});
  final List<CeoStep> steps;

  static const _label = {'done': 'Done', 'doing': 'In progress', 'todo': 'Not started', 'failed': 'Stopped here'};

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.start,
    children: [
      for (final s in steps)
        Padding(
          padding: const EdgeInsets.only(bottom: 6),
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Semantics(
                label: _label[s.state],
                child: SizedBox(
                  width: 18,
                  height: 18,
                  child: switch (s.state) {
                    'done' => const Icon(Icons.check, size: 18, color: Wa.green),
                    'doing' => const Padding(padding: EdgeInsets.all(3), child: CircularProgressIndicator(strokeWidth: 2)),
                    'failed' => const Icon(Icons.close, size: 18, color: Colors.red),
                    _ => Icon(Icons.radio_button_unchecked, size: 15, color: Wa.muted(context)),
                  },
                ),
              ),
              const SizedBox(width: 8),
              Expanded(
                child: Text(
                  s.text,
                  style: Ty.small.copyWith(
                    color: s.state == 'todo' ? Wa.muted(context) : Wa.text(context),
                    fontWeight: s.state == 'doing' ? FontWeight.w600 : null,
                  ),
                ),
              ),
            ],
          ),
        ),
    ],
  );
}

/// DEV-000259: after the run — "What Sarvi did (N steps)", folded; tap to see the checklist.
class _StepsCard extends StatelessWidget {
  const _StepsCard({required this.steps});
  final List<CeoStep> steps;

  @override
  Widget build(BuildContext context) => Container(
    margin: const EdgeInsets.only(bottom: 12),
    padding: const EdgeInsets.symmetric(horizontal: 12),
    decoration: BoxDecoration(color: Wa.surface2(context), borderRadius: BorderRadius.circular(16)),
    child: ExpansionTile(
      tilePadding: EdgeInsets.zero,
      shape: const Border(),
      collapsedShape: const Border(),
      title: Text('What Sarvi did (${steps.length} steps)', style: Ty.title.copyWith(color: Wa.text(context))),
      expandedCrossAxisAlignment: CrossAxisAlignment.start,
      children: [_StepList(steps: steps)],
    ),
  );
}


/// DEV-000265: New chat as a thin outline "square and pen" (the web's lucide SquarePen), drawn so no icon package is needed.
class _NewChatIcon extends StatelessWidget {
  const _NewChatIcon({required this.color});
  final Color color;

  @override
  Widget build(BuildContext context) => CustomPaint(size: const Size(22, 22), painter: _NewChatPainter(color));
}

class _NewChatPainter extends CustomPainter {
  _NewChatPainter(this.color);
  final Color color;

  @override
  void paint(Canvas canvas, Size size) {
    final s = size.width / 24;
    final paint = Paint()
      ..color = color
      ..style = PaintingStyle.stroke
      ..strokeWidth = 1.8 * s
      ..strokeCap = StrokeCap.round
      ..strokeJoin = StrokeJoin.round;
    Offset p(double x, double y) => Offset(x * s, y * s);
    final r = Radius.circular(2 * s);
    // The open box: top edge stops where the pen begins, right edge starts half way down.
    final box = Path()
      ..moveTo(12 * s, 3 * s)
      ..lineTo(5 * s, 3 * s)
      ..arcToPoint(p(3, 5), radius: r, clockwise: false)
      ..lineTo(3 * s, 19 * s)
      ..arcToPoint(p(5, 21), radius: r, clockwise: false)
      ..lineTo(19 * s, 21 * s)
      ..arcToPoint(p(21, 19), radius: r, clockwise: false)
      ..lineTo(21 * s, 12 * s);
    // The pen, tip down-left.
    final pen = Path()
      ..moveTo(18.4 * s, 2.6 * s)
      ..arcToPoint(p(21.4, 5.6), radius: Radius.circular(1.5 * s))
      ..lineTo(12.4 * s, 14.6 * s)
      ..lineTo(8.9 * s, 15.6 * s)
      ..lineTo(9.9 * s, 12.1 * s)
      ..close();
    canvas
      ..drawPath(box, paint)
      ..drawPath(pen, paint);
  }

  @override
  bool shouldRepaint(_NewChatPainter old) => old.color != color;
}
