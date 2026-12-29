import 'dart:async';

import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:flutter/material.dart';

import '../core/backend.dart';
import '../core/env.dart';

/// Core `tickets` — Client (CLT-…) ani Dev (DEV-…). Web `src/api/tickets.ts` sobat same shape.
/// Vachne Firestore (rules), lihne core functions (`core/functions/src/tickets.ts`).

enum TicketKind {
  dev('devTickets', 'Dev Tickets'),
  client('clientTickets', 'Client Tickets');

  const TicketKind(this.module, this.label);
  final String module;
  final String label;

  static TicketKind of(Object? v) => v == 'client' ? client : dev;
}

/// Open → Working → Testing → Review → Approved → Live → Closed; Hold from any step but Closed (server checks the same
/// table). DEV-000220: single-word labels, display only — the stored values (inProcess, uat, readyForApproval) are
/// unchanged. Same labels as web.
enum TicketStatus {
  open('Open', Color(0xFF0EA5E9)),
  inProcess('Working', Color(0xFF6366F1)),
  uat('Testing', Color(0xFF06B6D4)),
  readyForApproval('Review', Color(0xFF8B5CF6)),
  approved('Approved', Color(0xFF3B82F6)),
  live('Live', Color(0xFF10B981)),
  closed('Closed', Color(0xFF64748B)),
  hold('Hold', Color(0xFF94A3B8));

  const TicketStatus(this.label, this.color);
  final String label;
  final Color color;

  static TicketStatus of(Object? v) => values.where((s) => s.name == v).firstOrNull ?? open;

  List<TicketStatus> get next => switch (this) {
    open => const [inProcess, hold],
    inProcess => const [uat, readyForApproval, hold],
    uat => const [readyForApproval, approved, inProcess, hold],
    readyForApproval => const [approved, inProcess, hold],
    approved => const [live, inProcess, hold],
    live => const [closed],
    closed => const [],
    hold => const [inProcess],
  };
}

/// DEV-000192: the ONE tab set of every ticket list — Tickets, the Sarvi screen, and the same on web (`TICKET_TABS` in
/// src/api/tickets.ts). "Discarded" = a ticket the owner cancelled (closed without going Live). Display only.
enum TicketTab {
  open('Open', Color(0xFF0EA5E9)),
  inProcess('Working', Color(0xFF6366F1)),
  uat('Testing', Color(0xFF06B6D4)),
  readyForApproval('Review', Color(0xFF8B5CF6)),
  approved('Approved', Color(0xFF3B82F6)),
  live('Live', Color(0xFF10B981)),
  closed('Closed', Color(0xFF64748B)),
  discarded('Discarded', Color(0xFF64748B)),
  hold('Hold', Color(0xFF94A3B8)),
  waitingYou('Hold - Waiting for you', Color(0xFF7C3AED));

  const TicketTab(this.label, this.color);
  final String label;
  final Color color;

  /// Same rule as the web `tabOfTicket`: cancelled = Discarded, Hold while Sarvi waits for the owner = Waiting for you,
  /// an unassigned ticket in Working / Testing = Open.
  static TicketTab ofStatus(TicketStatus s, {bool cancelled = false, HoldReason? holdReason, bool unassigned = false}) {
    if (s == TicketStatus.closed && cancelled) return discarded;
    if (s == TicketStatus.hold && holdReason == HoldReason.waitingYou) return waitingYou;
    if (unassigned && (s == TicketStatus.inProcess || s == TicketStatus.uat)) return open;
    return values.firstWhere((t) => t.name == s.name);
  }
}

/// The list buttons: Open (open + unassigned), Working (In Process + UAT - Testing), Waiting for you, Pending (Ready for
/// Approval + Approved — waiting for the owner), Live, and a small More (Closed, Discarded, other Holds — picked in a
/// second row). Rows still show their real status. Same as `TicketPick` in src/api/tickets.ts.
enum TicketPick {
  open('Open', [TicketTab.open]),
  working('Working', [TicketTab.inProcess, TicketTab.uat]),
  waiting('Waiting for you', [TicketTab.waitingYou]),
  pending('Review', [TicketTab.readyForApproval, TicketTab.approved]),
  live('Live', [TicketTab.live]),
  closed('Closed', [TicketTab.closed]),
  discarded('Discarded', [TicketTab.discarded]),
  hold('Hold', [TicketTab.hold]);

  const TicketPick(this.label, this.tabs);
  final String label;
  final List<TicketTab> tabs;

  /// Own colour of the button — same on web (`COLOR` in PickTabs.tsx): Open sky, Working blue, Waiting for you violet,
  /// Pending orange, Live green, the More ones gray.
  Color get color => switch (this) {
    open => const Color(0xFF0284C7),
    working => const Color(0xFF2563EB),
    waiting => const Color(0xFF7C3AED),
    pending => const Color(0xFFEA580C),
    live => const Color(0xFF16A34A),
    closed || discarded || hold => moreColor,
  };

  /// The "More" button itself.
  static const moreColor = Color(0xFF475569);

  static const main = [open, working, waiting, pending, live];
  static const more = [closed, discarded, hold];

  static TicketPick ofTab(TicketTab t) => values.firstWhere((p) => p.tabs.contains(t), orElse: () => working);

  /// The button a list opens on: the first of these with tickets (same order as the web `firstPick`); never an empty one
  /// if any has tickets.
  static TicketPick first(int Function(TicketPick) count) =>
      [working, waiting, pending, open, live, ...more].firstWhere((p) => count(p) > 0, orElse: () => working);
}

/// Why a ticket is on Hold — shown as "Hold - Fix Error".
enum HoldReason {
  fixError('Fix error'),
  liveFailed('Live failed'),
  waitingYou('Waiting for you');

  const HoldReason(this.label);
  final String label;

  static HoldReason? of(Object? v) => values.where((r) => r.name == v).firstOrNull;
}

/// Status text with the hold reason: "Hold - Fix Error", otherwise the plain label. [name] may be "changesRequested"
/// (a history-only entry).
String ticketStatusText(Object? name, [HoldReason? reason]) {
  if (name == 'changesRequested') return 'Changes Requested';
  final s = TicketStatus.of(name);
  return s == TicketStatus.hold && reason != null ? 'Hold - ${reason.label}' : s.label;
}

/// Dropdown kram (server `PRIORITIES` sobat same). Juna ticket = medium.
enum TicketPriority {
  medium('Medium', Color(0xFF0EA5E9), 1),
  low('Low', Color(0xFF94A3B8), 0),
  high('High', Color(0xFFF59E0B), 2),
  critical('Critical', Color(0xFFF43F5E), 3),
  showstopper('Showstopper', Color(0xFFBE123C), 4);

  const TicketPriority(this.label, this.color, this.rank);
  final String label;
  final Color color;
  final int rank;

  static TicketPriority of(Object? v) => values.where((p) => p.name == v).firstOrNull ?? medium;
}

class Person {
  const Person({required this.uid, required this.name, required this.email});

  static Person? of(Object? v) {
    if (v is! Map) return null;
    return Person(uid: '${v['uid'] ?? ''}', name: '${v['name'] ?? ''}', email: '${v['email'] ?? ''}');
  }

  final String uid;
  final String name;
  final String email;

  String get label => name.isNotEmpty ? name : email;
}

/// Firestore Timestamp kinva `listDevTickets` che millis.
DateTime? _when(Object? v) => v is Timestamp ? v.toDate() : (v is num ? DateTime.fromMillisecondsSinceEpoch(v.toInt()) : null);

class Ticket {
  const Ticket({
    required this.id,
    required this.kind,
    required this.title,
    required this.description,
    required this.projectId,
    required this.priority,
    required this.module,
    required this.status,
    required this.raisedBy,
    required this.assignedTo,
    required this.createdAt,
    required this.updatedAt,
    this.holdReason,
    this.cancelled = false,
    this.releaseWeb,
    this.releaseApk,
    this.limitWait,
    this.queuePos,
    this.queueRunning = false,
    this.queueReason,
    this.previewUrl,
    this.testSummary,
    this.ceoTaskId,
    this.sarviChat = false,
    this.apkChoice,
    this.apkLater = false,
    this.makeLiveRunning = false,
    this.makeLiveError,
    this.apkUrl,
    this.sarviAsk,
    this.apkBuildState,
    this.apkBuildAt,
    this.apkBuildReason,
  });

  /// Release stage written by the server for Sarvi tickets: `pending` (merged, not released) · `live` · null.
  static String? _stage(Object? v) => v == 'pending' || v == 'live' || v == 'none' ? v as String : null;

  factory Ticket.fromMap(String id, Map<Object?, Object?> d) => Ticket(
    id: id,
    kind: TicketKind.of(d['kind']),
    title: '${d['title'] ?? ''}',
    description: '${d['description'] ?? ''}',
    projectId: '${d['projectId'] ?? ''}',
    priority: TicketPriority.of(d['priority']),
    module: d['module'] is String && (d['module'] as String).isNotEmpty ? d['module'] as String : null,
    status: TicketStatus.of(d['status']),
    holdReason: HoldReason.of(d['holdReason']),
    cancelled: d['cancelled'] == true,
    raisedBy: Person.of(d['raisedBy']),
    assignedTo: Person.of(d['assignedTo']),
    createdAt: _when(d['createdAt']),
    updatedAt: _when(d['updatedAt']),
    releaseWeb: _stage(d['release'] is Map ? (d['release'] as Map)['web'] : null),
    releaseApk: _stage(d['release'] is Map ? (d['release'] as Map)['apk'] : null),
    limitWait: d['limitWait'] is Map ? _when((d['limitWait'] as Map)['at']) : null,
    queuePos: d['deployQueue'] is Map && (d['deployQueue'] as Map)['pos'] is num ? ((d['deployQueue'] as Map)['pos'] as num).toInt() : null,
    queueRunning: d['deployQueue'] is Map && (d['deployQueue'] as Map)['running'] == true,
    queueReason: d['deployQueue'] is Map && (d['deployQueue'] as Map)['reason'] is String ? (d['deployQueue'] as Map)['reason'] as String : null,
    previewUrl: _previewUrl(d['uat']),
    testSummary: _testSummary(d['uat']),
    ceoTaskId: d['ceoTaskId'] is String && (d['ceoTaskId'] as String).isNotEmpty ? d['ceoTaskId'] as String : null,
    sarviChat: d['sarviChat'] == true,
    apkChoice: d['apkChoice'] is String ? d['apkChoice'] as String : null,
    apkLater: d['apkLater'] == true,
    makeLiveRunning: d['makeLiveRunning'] == true,
    makeLiveError: d['makeLiveError'] is String && (d['makeLiveError'] as String).isNotEmpty ? d['makeLiveError'] as String : null,
    apkUrl: d['apkUrl'] is String && (d['apkUrl'] as String).startsWith('https://') ? d['apkUrl'] as String : null,
    sarviAsk: d['sarviAsk'] is String && (d['sarviAsk'] as String).isNotEmpty ? d['sarviAsk'] as String : null,
    apkBuildState: d['apkBuild'] is Map && const {'queued', 'building', 'ready', 'failed'}.contains((d['apkBuild'] as Map)['state']) ? (d['apkBuild'] as Map)['state'] as String : null,
    apkBuildAt: d['apkBuild'] is Map ? _when((d['apkBuild'] as Map)['at']) : null,
    apkBuildReason: d['apkBuild'] is Map && (d['apkBuild'] as Map)['reason'] is String && ((d['apkBuild'] as Map)['reason'] as String).isNotEmpty ? (d['apkBuild'] as Map)['reason'] as String : null,
  );

  /// DEV-000225: APK build state (`queued` / `building` / `ready` / `failed`), when it last changed, and the failure reason.
  final String? apkBuildState;
  final DateTime? apkBuildAt;
  final String? apkBuildReason;

  /// A build is queued or running: Build APK is hidden and "APK building..." shows instead.
  bool get apkInBuild => apkBuildState == 'queued' || apkBuildState == 'building';

  /// DEV-000220: APK link of the ticket's Sarvi task (Download APK on any status) and what Sarvi waits on (question / blocked command).
  final String? apkUrl;
  final String? sarviAsk;

  /// Live and Closed: status is read-only; a comment starts no Sarvi run (the server enforces the same).
  bool get readOnly => status == TicketStatus.live || status == TicketStatus.closed;

  /// A Sarvi ticket that should be worked on (Open / Working) but has no Sarvi task for 2+ minutes ("Sarvi has not started").
  bool get sarviNotStarted =>
      assignedTo?.uid == 'ceo-agent' &&
      (status == TicketStatus.open || status == TicketStatus.inProcess) &&
      ceoTaskId == null &&
      updatedAt != null &&
      DateTime.now().difference(updatedAt!) > const Duration(minutes: 2);

  /// Preview link of Sarvi's UAT build (DEV-000179); only https links are used.
  static String? _previewUrl(Object? uat) {
    final u = uat is Map ? uat['previewUrl'] : null;
    return u is String && u.startsWith('https://') ? u : null;
  }

  /// Same wording as the web ticket page.
  static String? _testSummary(Object? uat) {
    if (uat is! Map || _previewUrl(uat) == null) return null;
    if (uat['tested'] != true) return 'Sarvi could not test this automatically';
    return 'Sarvi tested: ${uat['passed'] ?? 0} passed, ${uat['failed'] ?? 0} failed';
  }

  /// Make Live: the Sarvi task, APK choice (none / now / later), "APK later" label, running flag, last error (ticket stayed Pending).
  final String? ceoTaskId;

  /// Raised from a Sarvi chat: the comment thread is that chat, and the Sarvi screen draws it too.
  final bool sarviChat;
  final String? apkChoice;
  final bool apkLater;
  final bool makeLiveRunning;
  final String? makeLiveError;

  /// Set by the server when the ticket reaches UAT with a preview build.
  final String? previewUrl;
  final String? testSummary;

  /// Set by the server while Sarvi waits for the Claude limit reset: when it resumes.
  final DateTime? limitWait;
  final String? releaseWeb;
  final String? releaseApk;

  /// Deploy queue (server-written, Approved tickets only): position 1..N, whether it deploys now, Sarvi's one-line reason.
  final int? queuePos;
  final bool queueRunning;
  final String? queueReason;
  final String id;
  final TicketKind kind;
  final String title;
  final String description;
  final String projectId;
  final TicketPriority priority;
  final String? module;
  final TicketStatus status;

  /// Reason while the status is Hold (null = none / old Hold tickets).
  final HoldReason? holdReason;

  /// Closed by the owner without going Live (Cancel) — listed and labelled as Discarded.
  final bool cancelled;

  /// The tab this ticket is counted in (same rule as the web `tabOfTicket`).
  TicketTab get tab => TicketTab.ofStatus(status, cancelled: cancelled, holdReason: holdReason, unassigned: assignedTo == null);
  final Person? raisedBy;
  final Person? assignedTo;
  final DateTime? createdAt;
  final DateTime? updatedAt;

  /// DEV-000231: assigned to Sarvi or carries Sarvi's work — who may act on it follows Sarvi access.
  bool get sarviWork => assignedTo?.uid == 'ceo-agent' || ceoTaskId != null;
}

/// A file attached to a comment (Storage `tickets/{id}/…`).
typedef TicketFile = ({String path, String name});

class TicketComment {
  const TicketComment({required this.id, required this.type, this.text, this.from, this.to, this.reason, this.by, this.at, this.files = const []});

  final List<TicketFile> files;

  factory TicketComment.fromDoc(DocumentSnapshot<Map<String, dynamic>> d) {
    final x = d.data() ?? const {};
    return TicketComment(
      id: d.id,
      type: '${x['type'] ?? 'comment'}',
      text: _trueTestText(x['text'] as String?),
      from: x['from'] as String?,
      to: x['to'] as String?,
      reason: x['reason'] as String?,
      by: Person.of(x['by']),
      at: _when(x['at']),
      files: [for (final f in (x['files'] as List? ?? const [])) (path: '${(f as Map)['path']}', name: '${f['name']}')],
    );
  }

  /// DEV-000252: comments written before this rule could say "Testing done" under a report that said it was not tested
  /// (web `trueTestText`).
  static String? _trueTestText(String? text) => text != null && RegExp('NOT tested automatically', caseSensitive: false).hasMatch(text)
      ? text.replaceAll(RegExp(r'\n*Testing done, please approve\.'), '')
      : text;

  /// created / comment / status / assign / edit.
  final String type;
  final String id;
  final String? text;
  final String? from;
  final String? to;

  /// Hold reason of a status change to Hold.
  final String? reason;
  final Person? by;
  final DateTime? at;
}

/// DEV-000252: the product is "WaitAsk" everywhere, also where an old record still stores "PauseAsk" (display only).
String brandName(String name) => name.replaceAll(RegExp(r'pause[\s-]?ask', caseSensitive: false), 'WaitAsk');

/// "Multisarv" (master panel) — Firebase project nahi, tickets sathi.
const multisarvId = 'multisarv';

class ProjectOption {
  const ProjectOption(this.id, this.name);
  final String id;
  final String name;
}

class TicketRepository {
  final _db = AppEnv.db;

  /// Master: live query. Everyone else (Client and Dev, super admins too): `listDevTickets` — the server applies
  /// Project Access and the Dev rules (Firestore rules deny a direct list query), [refresh] / every 20s reloads.
  Stream<List<Ticket>> tickets(TicketKind kind, {required bool master}) =>
      _ticketsRaw(kind, master: master).map((list) {
        if (kind == TicketKind.dev) _nextDeployPos = _lowestDeployPos(list);
        return list;
      });

  /// Lowest deploy number among a project's Approved tickets (null = none). Every project has its own queue (1..N), so
  /// Make Live is enabled for that one ticket of each project and tickets go live in queue order.
  static Map<String, int> _nextDeployPos = {};
  static int? nextDeployPos(String projectId) => _nextDeployPos[projectId];
  static Map<String, int> _lowestDeployPos(List<Ticket> list) {
    final low = <String, int>{};
    for (final t in list) {
      final p = t.queuePos;
      if (t.status == TicketStatus.approved && p != null && p < (low[t.projectId] ?? p + 1)) low[t.projectId] = p;
    }
    return low;
  }

  /// Make Live order: tickets with a deploy number first (#1, #2 ...), the others after them.
  static int byDeployNumber(Ticket? a, Ticket? b) => (a?.queuePos ?? 1 << 30).compareTo(b?.queuePos ?? 1 << 30);

  Stream<List<Ticket>> _ticketsRaw(TicketKind kind, {required bool master}) {
    if (!master) {
      late StreamController<List<Ticket>> c;
      Timer? timer;
      Future<void> load() async {
        try {
          // Server thamla tar spinner kayamcha nako — error + pull-to-refresh.
          final rows = await callCore<List<Object?>>('listDevTickets', {'kind': kind.name}).timeout(
            const Duration(seconds: 30),
            onTimeout: () => throw AppError("Couldn't reach the server. Check your connection and pull down to retry."),
          );
          if (!c.isClosed) c.add(rows.map((r) => Ticket.fromMap('${(r as Map)['id']}', r)).toList());
        } catch (e) {
          if (!c.isClosed) c.addError(e);
        }
      }

      c = StreamController<List<Ticket>>(
        onListen: () {
          load();
          timer = Timer.periodic(const Duration(seconds: 20), (_) => load());
          _reloaders.add(load);
        },
        onCancel: () {
          timer?.cancel();
          _reloaders.remove(load);
          c.close();
        },
      );
      return c.stream;
    }
    final live = _db
        .collection('tickets')
        .where('kind', isEqualTo: kind.name)
        .orderBy('createdAt', descending: true)
        .limit(1000)
        .snapshots()
        .map((s) => s.docs.map((d) => Ticket.fromMap(d.id, d.data())).toList());
    return _firstWithin(live, const Duration(seconds: 25));
  }

  /// Pahila result `wait` madhe ala nahi (offline, cache nahi) tar error — listener chalu rahto,
  /// data ala ki list yete (screen error kadhto).
  Stream<List<Ticket>> _firstWithin(Stream<List<Ticket>> src, Duration wait) {
    late StreamController<List<Ticket>> c;
    StreamSubscription<List<Ticket>>? sub;
    Timer? timer;
    c = StreamController<List<Ticket>>(
      onListen: () {
        timer = Timer(wait, () {
          if (!c.isClosed) c.addError(AppError("Couldn't reach the server. Check your connection and pull down to retry."));
        });
        sub = src.listen(
          (v) {
            timer?.cancel();
            c.add(v);
          },
          onError: (Object e) {
            timer?.cancel();
            c.addError(e);
          },
        );
      },
      onCancel: () async {
        timer?.cancel();
        await sub?.cancel();
        await c.close();
      },
    );
    return c.stream;
  }

  final _reloaders = <Future<void> Function()>{};

  /// Badal zala (raise / assign / status / comment) — server list taji.
  Future<void> refresh() => Future.wait(_reloaders.map((f) => f()));

  Stream<Ticket?> ticket(String id) => _db.collection('tickets').doc(id).snapshots().map((d) => d.exists ? Ticket.fromMap(d.id, d.data()!) : null);

  Stream<List<TicketComment>> comments(String id) => _thread(id, 'comments');

  /// The Sarvi chat of a ticket raised from it — Master only (Firestore rules). Shown merged in with [comments].
  Stream<List<TicketComment>> chat(String id) => _thread(id, 'chat');

  Stream<List<TicketComment>> _thread(String id, String name) =>
      _db.collection('tickets').doc(id).collection(name).orderBy('at').limit(500).snapshots().map((s) => s.docs.map(TicketComment.fromDoc).toList());

  static List<TicketComment> merged(List<TicketComment> a, List<TicketComment> b) =>
      [...a, ...b]..sort((x, y) => (x.at ?? DateTime(0)).compareTo(y.at ?? DateTime(0)));

  /// Projects — Multisarv + NOAI (built-in) + core `projects` (naav sathi / raise).
  Future<List<ProjectOption>>? _projects;

  Future<List<ProjectOption>> projects() => _projects ??= _db
      .collection('projects')
      .get()
      .then(
        (s) => [
          const ProjectOption(multisarvId, 'MultiSarv Core'),
          const ProjectOption('noai', 'NOAI'),
          ...s.docs.where((d) => d.id != 'noai').map((d) => ProjectOption(d.id, brandName('${d.data()['name'] ?? d.id}'))),
        ],
      )
      .catchError((Object _) {
        _projects = null;
        return const [ProjectOption(multisarvId, 'MultiSarv Core'), ProjectOption('noai', 'NOAI')];
      });

  Future<List<Person>> assignees(TicketKind kind, String projectId) =>
      callCore<List<Object?>>('listTicketAssignees', {'kind': kind.name, 'projectId': projectId}).then((l) => l.map((e) => Person.of(e)!).toList());

  Future<String> raise(
    TicketKind kind, {
    required String title,
    required String description,
    required String projectId,
    required TicketPriority priority,
    String? assignee,
  }) async {
    final r = await callCore<Map<Object?, Object?>>('raiseTicket', {
      'kind': kind.name,
      'title': title,
      'description': description,
      'projectId': projectId,
      'priority': priority.name,
      'assignee': assignee,
    });
    await refresh();
    return '${r['id']}';
  }

  Future<void> assign(String id, String? uid) => callCore<Object?>('assignTicket', {'id': id, 'assignee': uid}).then((_) => refresh());

  /// [holdReason] applies to Hold; [cancel] (super admin) closes a ticket that never went Live.
  Future<void> setStatus(String id, TicketStatus s, {HoldReason? holdReason, bool cancel = false, bool confirmNoChanges = false}) =>
      callCore<Object?>('setTicketStatus', {
        'id': id,
        'status': s.name,
        if (holdReason != null) 'holdReason': holdReason.name,
        if (cancel) 'cancel': true,
        if (confirmNoChanges) 'confirmNoChanges': true,
      }).then((_) => refresh());

  /// "Sarvi has not started" → Start: creates the missing Sarvi task of a Sarvi ticket.
  Future<void> startSarvi(String id) => callCore<Object?>('startSarviTicket', {'id': id}).then((_) => refresh());

  /// Discard = delete Sarvi's branch (cannot be undone). Hold and reassign never do this; the server needs `confirm: true`.
  Future<void> discardWork(String id) => callCore<Object?>('discardTicketWork', {'id': id, 'confirm': true}).then((_) => refresh());

  /// Make Live. Returns the manual steps when Sarvi listed some and nothing was started yet (show them, call again with [confirmSteps]).
  Future<List<String>> makeLive(String id, {bool confirmSteps = false}) async {
    final r = await callCore<Map<Object?, Object?>>('ticketMakeLive', {'id': id, if (confirmSteps) 'confirmSteps': true});
    await refresh();
    return r['ok'] == false && r['steps'] is List ? (r['steps'] as List).map((e) => '$e').toList() : const [];
  }

  /// Send back: the ticket returns to Working and Sarvi gets [text] as the change request.
  Future<void> sendBack(String id, String text) => callCore<Object?>('ticketSendBack', {'id': id, 'text': text}).then((_) => refresh());

  /// Build APK on a Live ticket (the production APK build of its Sarvi task).
  Future<void> buildApk(String ceoTaskId) => callCore<Object?>('ceoAction', {'taskId': ceoTaskId, 'action': 'apk'}).then((_) => refresh());

  Future<void> comment(String id, String text) => callCore<Object?>('addTicketComment', {'id': id, 'text': text}).then((_) => refresh());

  /// A comment that answers Sarvi (Home). false = saved, but it did not reach Sarvi.
  Future<bool> answer(String id, String text) async {
    final r = await callCore<Map<Object?, Object?>>('addTicketComment', {'id': id, 'text': text});
    await refresh();
    return r['ceo'] == true;
  }

  void clear() => _projects = null;
}
