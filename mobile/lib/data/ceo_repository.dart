import 'dart:async';
import 'dart:io';
import 'dart:math';

import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:firebase_storage/firebase_storage.dart';
import 'package:mime/mime.dart';

import '../core/backend.dart';
import '../core/env.dart';
import '../core/ist.dart';
import 'ticket_repository.dart' show Ticket, TicketTab, brandName;

/// CEO agent — web `src/api/ceo.ts` sarkhech. Reads Firestore (`ceoTasks`, `ceoProjects`),
/// writes `ceoCommand` / `ceoAction` callables. Fakt super admin (rules ani server tapastat).

const ceoBusy = {'routing', 'working', 'deploying', 'releasing'};

/// Sarvi task status -> ticket status (Open / In Process / UAT - Testing / Ready for Approval / Approved / Live / Closed / Hold). Same as web
/// `CEO_TICKET_STATUS` in src/api/ceo.ts. Display only; the stored status is unchanged.
const ceoTicketStatus = {
  'routing': 'open',
  'needsProject': 'open',
  'working': 'inProcess',
  'deploying': 'inProcess',
  'releasing': 'inProcess',
  'preview': 'readyForApproval', // Sarvi tested it and posted the report (DEV-000179)
  'approved': 'approved',
  'deployed': 'live',
  'done': 'uat', // Sarvi only answered (no code); a discarded task ('rejected') is closed (cancelled)
  'rejected': 'closed',
  'failed': 'hold',
  'waitingLimit': 'inProcess', // own label via ceoStatusText; the ticket stays In Process, never Hold
  'waitingYou': 'hold', // DEV-000260: Sarvi's question mid-work; own label "Waiting for your answer"
};

/// DEV-000192: the tab (and status label) a Sarvi task shows — ONE source with the ticket lists. A task that has a ticket
/// follows that ticket's status (a Closed ticket is Closed here too, a ticket on Hold is Hold even if the task still says
/// approved); a task without a ticket falls back to its own status. Same as `taskTab` in src/api/ceo.ts.
TicketTab ceoTaskTab(CeoTask t, Ticket? ticket) {
  if (ticket != null) return ticket.tab;
  if (t.status == 'rejected') return TicketTab.discarded;
  // Chats that are not commands (add / new project, learn) have no ticket: finished = Live, running = In Process, the rest Open.
  if (t.kind != 'command') {
    return t.status == 'done' || t.status == 'deployed' ? TicketTab.live : (ceoTicketStatus[t.status] == 'inProcess' ? TicketTab.inProcess : TicketTab.open);
  }
  final name = ceoTicketStatus[t.status] ?? 'open';
  return TicketTab.values.firstWhere((x) => x.name == name, orElse: () => TicketTab.open);
}

const _ticketStatusText = {
  'open': 'Open',
  'inProcess': 'Working',
  'uat': 'Testing',
  'readyForApproval': 'Review',
  'approved': 'Approved',
  'live': 'Live',
  'closed': 'Closed',
  'hold': 'Hold',
};

/// Label shown for a Sarvi task status — the ticket wording.
/// `waitingLimit` reads "Waiting for limit reset · 10:10 pm" ([resetAt] = the time Claude reported).
/// `deploying` reads "Deploying" only for the ticket whose turn it is ([deployCurrent]); the others wait in the deploy queue.
String ceoStatusText(String status, [DateTime? resetAt, bool deployCurrent = true]) {
  if (status == 'deploying') return deployCurrent ? 'Deploying' : 'Waiting in the deploy queue';
  if (status == 'waitingLimit') return resetAt == null ? 'Waiting for limit reset' : 'Waiting for limit reset · ${limitTime(resetAt)}';
  if (status == 'waitingYou') return 'Waiting for your answer';
  return _ticketStatusText[ceoTicketStatus[status]] ?? status;
}

const ceoStatusLabel = {
  'routing': 'Finding project',
  'needsProject': 'Choose project',
  'working': 'Working',
  'preview': 'Ready for review',
  'approved': 'Approved',
  'deploying': 'Deploying',
  'deployed': 'Deployed',
  'releasing': 'Releasing',
  'rejected': 'Discarded',
  'failed': 'Needs attention',
  'waitingLimit': 'Waiting for limit reset',
  'waitingYou': 'Waiting for your answer',
  'done': 'Done',
};

DateTime? _when(Object? v) => v is Timestamp ? v.toDate() : null;
String? _str(Object? v) => v is String && v.isNotEmpty ? v : null;

class CeoProject {
  CeoProject.fromDoc(DocumentSnapshot<Map<String, dynamic>> d)
    : id = d.id,
      name = brandName('${d.data()?['name'] ?? d.id}'),
      branch = '${d.data()?['branch'] ?? 'main'}',
      web = d.data()?['web'] == true,
      mobile = d.data()?['mobile'] == true;

  /// A row of the server-filtered `ceoProjectList` (everyone except Master).
  CeoProject.fromMap(Map<Object?, Object?> m)
    : id = '${m['id']}',
      name = brandName('${m['name'] ?? m['id']}'),
      branch = '${m['branch'] ?? 'main'}',
      web = m['web'] == true,
      mobile = m['mobile'] == true;

  final String id;
  final String name;
  final String branch;
  final bool web;
  final bool mobile;
}

/// DEV-000259: one plain step of Sarvi's work. `state`: done / doing / todo / failed (same as `CeoStep` in src/api/ceo.ts).
class CeoStep {
  CeoStep.fromMap(Map<dynamic, dynamic> m)
    : text = '${m['text']}'.trim(),
      state = const {'done', 'doing', 'todo', 'failed'}.contains(m['state']) ? '${m['state']}' : 'todo';

  final String text;
  final String state;
}

class CeoTask {
  CeoTask.fromDoc(DocumentSnapshot<Map<String, dynamic>> d)
    : id = d.id,
      command = '${d.data()?['command'] ?? ''}',
      projectId = _str(d.data()?['projectId']),
      ticketId = _str(d.data()?['ticketId']),
      masterChat = d.data()?['masterChat'] == true,
      byName = _str(d.data()?['byName']),
      createdBy = _str(d.data()?['createdBy']),
      status = '${d.data()?['status'] ?? 'routing'}',
      waiting = d.data()?['needsRunner'] == true,
      candidates = [for (final c in ((d.data()?['match'] as Map?)?['candidates'] as List? ?? const [])) '$c'],
      previewUrl = _str(d.data()?['previewUrl']),
      apkUrl = _str(d.data()?['apkUrl']),
      progress = _str(d.data()?['progress']),
      steps = [for (final x in (d.data()?['steps'] as List? ?? const [])) if (x is Map && x['text'] is String && '${x['text']}'.trim().isNotEmpty) CeoStep.fromMap(x)],
      limitResetAt = _when(d.data()?['limitResetAt']),
      liveAt = _when(d.data()?['liveAt']),
      webPending = switch (d.data()?['webPending']) {
        final bool b => b,
        _ => null,
      },
      apkAt = _when(d.data()?['apkAt']),
      apkPending = switch (d.data()?['apkPending']) {
        final bool b => b,
        _ => null,
      },
      deployedAt = _when(d.data()?['deployedAt']),
      manualSteps = [for (final x in (d.data()?['manualSteps'] as List? ?? const [])) if (x is String && x.trim().isNotEmpty) x],
      changeSummary = _str(d.data()?['changeSummary']) ?? _str(d.data()?['summary']),
      queuePos = switch (d.data()?['queuePos']) {
        final num n => n.toInt(),
        _ => null,
      },
      queueReason = _str(d.data()?['queueReason']),
      // Only a batch ticket waiting for its turn has `false`; a single deploy has no flag and is "deploying now".
      deployCurrent = d.data()?['deployCurrent'] != false,
      kind = '${d.data()?['kind'] ?? 'command'}',
      modelUsed = _str(d.data()?['modelUsed']),
      model = _str(d.data()?['model']),
      agentMs = switch (d.data()?['agentMs']) {
        final num n => n.toInt(),
        _ => null,
      },
      agentRuns = switch (d.data()?['agentRuns']) {
        final num n => n.toInt(),
        _ => null,
      },
      stopRequested = d.data()?['stopRequested'] == true,
      asking = (const {'waitingYou', 'failed'}.contains(d.data()?['status']) && (d.data()?['askCeo'] ?? false) != false) || (d.data()?['status'] == 'done' && (d.data()?['blockedCommand'] ?? false) != false),
      askCeo = const {'waitingYou', 'failed'}.contains(d.data()?['status']) ? _str(d.data()?['askCeo']) : null,
      createdAt = _when(d.data()?['createdAt']),
      updatedAt = _when(d.data()?['updatedAt']);

  final String id;
  final String command;
  final String kind;

  /// Model name the runner reported (shown only when Default is picked). null = not reported.
  final String? modelUsed;

  /// The alias picked in the panel (sonnet / opus / fable); null = Default.
  final String? model;

  /// DEV-000172: Claude time (ms) and run count summed over the task's rounds. null = not recorded.
  final int? agentMs;
  final int? agentRuns;
  final bool stopRequested;

  /// DEV-000231: Sarvi asked a yes / no question and waits — only Master may answer it (server `questionOpen`).
  final bool asking;

  /// DEV-000260: Sarvi's open question (risky step / decision), shown plainly with Yes / No. null = none.
  final String? askCeo;
  final String? projectId;

  /// Dev ticket raised for this command (e.g. DEV-000045). null = none.
  final String? ticketId;

  /// The thread holds a Sarvi chat kept for Master: nobody else may read it (firestore.rules) or write in it.
  final bool masterChat;

  /// Name of the admin who started the task (author of its first message).
  final String? byName;

  /// DEV-000265: uid of the admin who started it (to open the newest chat of this user).
  final String? createdBy;
  final String status;
  final bool waiting;
  final List<String> candidates;
  final String? previewUrl;
  final String? apkUrl;
  final String? progress;

  /// DEV-000259: Sarvi's work as a plain checklist ("Reading the code" · done). Kept after the run.
  final List<CeoStep> steps;

  /// `waitingLimit`: when Claude said the limit resets (show in IST). null = not reported.
  final DateTime? limitResetAt;
  final DateTime? liveAt;

  /// Merged but web not released yet. null = old task, unknown.
  final bool? webPending;

  /// Same for the production APK.
  final DateTime? apkAt;
  final bool? apkPending;
  final DateTime? deployedAt;

  /// Manual steps Sarvi listed at preview; "Deploy approved" asks to confirm them (DEV-000168).
  final List<String> manualSteps;

  /// DEV-000252: plain-language "What changed" (older tasks: the finished-task summary). null = not written.
  final String? changeSummary;

  /// Deploy queue (approved / deploying): stored number, Sarvi's one-line reason, and "its turn is now".
  final int? queuePos;
  final String? queueReason;
  final bool deployCurrent;
  final DateTime? createdAt;
  final DateTime? updatedAt;

  /// Position (1..N, no gaps) of every approved / deploying task in its project's deploy queue: the running one
  /// first, then the stored order; a task without a number yet goes by its last update. Same rule as `queuePositions` in src/api/ceo.ts.
  static Map<String, ({int pos, int total})> queuePositions(Iterable<CeoTask> tasks) {
    final byProject = <String, List<CeoTask>>{};
    for (final t in tasks) {
      final p = t.projectId;
      if (t.kind != 'command' || p == null || (t.status != 'approved' && t.status != 'deploying')) continue;
      (byProject[p] ??= []).add(t);
    }
    final out = <String, ({int pos, int total})>{};
    for (final list in byProject.values) {
      list.sort((a, b) {
        final run = (b.status == 'deploying' && b.deployCurrent ? 1 : 0) - (a.status == 'deploying' && a.deployCurrent ? 1 : 0);
        if (run != 0) return run;
        final dep = (b.status == 'deploying' ? 1 : 0) - (a.status == 'deploying' ? 1 : 0);
        if (dep != 0) return dep;
        final pa = a.queuePos ?? 1 << 30, pb = b.queuePos ?? 1 << 30;
        if (pa != pb) return pa.compareTo(pb);
        return (a.updatedAt ?? DateTime(0)).compareTo(b.updatedAt ?? DateTime(0));
      });
      for (var i = 0; i < list.length; i++) {
        out[list[i].id] = (pos: i + 1, total: list.length);
      }
    }
    return out;
  }

  /// Old task (no pending flag) that a later release of the same project already shipped. Set by [resolveLegacyRelease].
  bool webShipped = false;
  bool apkShipped = false;

  /// Deployed and not released yet (old tasks without the flag: not released = no liveAt / apkAt, and no later
  /// release of the project). Same rule as web.
  bool get webReleasePending => status == 'deployed' && (webPending ?? (liveAt == null && !webShipped));
  bool get apkReleasePending => status == 'deployed' && (apkPending ?? (apkAt == null && !apkShipped));

  /// A release ships everything merged before it, so an old flag-less task is released once any task of the same
  /// project went live / got an APK after it was merged. Keep in sync with `resolveLegacyRelease` in src/api/ceo.ts.
  static List<CeoTask> resolveLegacyRelease(List<CeoTask> tasks) {
    DateTime at(CeoTask t) => t.deployedAt ?? t.updatedAt ?? t.createdAt ?? DateTime(0);
    final lastLive = <String, DateTime>{};
    final lastApk = <String, DateTime>{};
    for (final t in tasks) {
      final p = t.projectId;
      if (p == null) continue;
      if (t.liveAt != null && (lastLive[p] == null || t.liveAt!.isAfter(lastLive[p]!))) lastLive[p] = t.liveAt!;
      if (t.apkAt != null && (lastApk[p] == null || t.apkAt!.isAfter(lastApk[p]!))) lastApk[p] = t.apkAt!;
    }
    for (final t in tasks) {
      final p = t.projectId;
      if (p == null || t.status != 'deployed') continue;
      t.webShipped = t.webPending == null && t.liveAt == null && lastLive[p] != null && !lastLive[p]!.isBefore(at(t));
      t.apkShipped = t.apkPending == null && t.apkAt == null && lastApk[p] != null && !lastApk[p]!.isBefore(at(t));
    }
    return tasks;
  }

  bool get busy => waiting || ceoBusy.contains(status);
  bool get stoppable => kind == 'command' && const {'routing', 'working'}.contains(status);
  bool get canChange => !busy && const {'preview', 'approved', 'failed', 'deployed', 'waitingYou'}.contains(status);
}

/// Command sobat jodleli file (Storage `ceo/{uid}/{batch}/{naav}`).
class CeoFile {
  const CeoFile({required this.path, required this.name, required this.type, required this.size});
  CeoFile.fromMap(Map<Object?, Object?> m)
    : path = '${m['path']}',
      name = '${m['name']}',
      type = '${m['type'] ?? ''}',
      size = (m['size'] as num?)?.toInt() ?? 0;

  final String path;
  final String name;
  final String type;
  final int size;

  bool get isImage => type.startsWith('image/');
  Map<String, Object> toMap() => {'path': path, 'name': name, 'type': type, 'size': size};
}

/// Phone var nivadleli file (upload adhi).
class CeoDraft {
  const CeoDraft(this.file, this.name, this.size);
  final File file;
  final String name;
  final int size;
}

const ceoMaxFile = 25 * 1024 * 1024;
const ceoMaxFiles = 10;

class CeoEvent {
  CeoEvent.fromDoc(DocumentSnapshot<Map<String, dynamic>> d)
    : id = d.id,
      role = '${d.data()?['role'] ?? 'ceo'}',
      text = _str(d.data()?['text']),
      action = _str(d.data()?['action']),
      projectId = _str(d.data()?['projectId']),
      link = _str(d.data()?['link']),
      files = [for (final f in (d.data()?['files'] as List? ?? const [])) CeoFile.fromMap(f as Map)],
      error = d.data()?['error'] == true,
      ask = d.data()?['ask'] == true,
      byName = _str(d.data()?['byName']),
      at = _when(d.data()?['at']);

  final String id;

  /// Who sent a "you" message (null on older ones → the task owner) and when.
  final String? byName;
  final DateTime? at;
  final String role;
  final String? text;
  final String? action;
  final String? projectId;
  final String? link;
  final List<CeoFile> files;
  final bool error;

  /// DEV-000246: Sarvi asks "shall I start this?" — Yes / No show while it is the last message.
  final bool ask;
}

/// One changed file of a task (`ceoTasks/{id}/changes`). `live` rows come from the agent's edits while it
/// works; `final` rows are the real git diff used for review.
class CeoChange {
  CeoChange.fromDoc(DocumentSnapshot<Map<String, dynamic>> d)
    : path = '${d.data()?['path'] ?? ''}',
      isFinal = d.data()?['state'] == 'final',
      status = '${d.data()?['status'] ?? 'modified'}',
      add = (d.data()?['add'] as num?)?.toInt() ?? 0,
      del = (d.data()?['del'] as num?)?.toInt() ?? 0,
      patch = '${d.data()?['patch'] ?? ''}';

  final String path;
  final bool isFinal;

  /// `added` · `modified` · `deleted`.
  final String status;
  final int add;
  final int del;

  /// Unified diff (final) or the last `- old / + new` snippet (live).
  final String patch;
}

/// One Claude plan limit window (`ceoSettings/usage` → `fiveHour` / `sevenDay`). Same rules as web `src/api/ceo.ts`.
class CeoUsageWindow {
  CeoUsageWindow({this.utilization, this.resetsAt, this.seenAt});
  static CeoUsageWindow? from(Object? v) {
    if (v is! Map) return null;
    final u = v['utilization'];
    return CeoUsageWindow(utilization: u is num ? u.toDouble() : null, resetsAt: _when(v['resetsAt']), seenAt: _when(v['seenAt']));
  }

  /// 0–1, as Claude reported it.
  final double? utilization;
  final DateTime? resetsAt;

  /// When Claude last reported this window (DEV-000186: the doc-level updatedAt can be fresh while this number is not).
  final DateTime? seenAt;

  /// Whole percent (the colour and the warning use this same number).
  int? get pct => utilization == null ? null : (utilization! * 100).round();

  /// Reset time already passed (finished window), or Claude did not report this window for 3.5 hours
  /// (DEV-000265: a low reading is read again every 3 hours).
  bool get old =>
      (resetsAt != null && resetsAt!.isBefore(DateTime.now())) ||
      (seenAt != null && DateTime.now().difference(seenAt!) > const Duration(minutes: 210));

  /// Claude reported this window in the last 30 minutes (only such a number may hold back a task).
  bool get seenRecently => seenAt == null || DateTime.now().difference(seenAt!) <= const Duration(minutes: 30);

  /// Normal under 70%, amber from 70%, red from 90%.
  static String tone(int pct) => pct >= 90 ? 'red' : (pct >= 70 ? 'amber' : 'ok');
}

class CeoUsage {
  CeoUsage({this.fiveHour, this.sevenDay, this.updatedAt, this.refreshing = false, this.probeError});
  factory CeoUsage.fromDoc(DocumentSnapshot<Map<String, dynamic>> d) {
    final m = d.data();
    final asked = _when(m?['refreshRequestedAt']);
    final err = m?['probeError'];
    return CeoUsage(
      fiveHour: CeoUsageWindow.from(m?['fiveHour']),
      sevenDay: CeoUsageWindow.from(m?['sevenDay']),
      updatedAt: _when(m?['updatedAt']),
      // A probe job that never reported back (crash) stops counting as "refreshing" after 10 minutes.
      refreshing: m?['refreshing'] == true && asked != null && DateTime.now().difference(asked) < const Duration(minutes: 10),
      probeError: err is String && err.isNotEmpty ? err : null,
    );
  }
  final CeoUsageWindow? fiveHour;
  final CeoUsageWindow? sevenDay;
  final DateTime? updatedAt;

  /// A probe job was started (scheduler / Refresh) and has not finished.
  final bool refreshing;

  /// Why the last probe got no reading (null = fine).
  final String? probeError;

  /// DEV-000265: the backend reads a low number again every 3 hours, one at 70% or more every 25 minutes. Older than
  /// that by a margin (or never saved) = stale.
  bool get stale {
    if (updatedAt == null) return true;
    final high = [fiveHour?.pct, sevenDay?.pct].any((p) => (p ?? 0) >= 70);
    return DateTime.now().difference(updatedAt!) > (high ? const Duration(minutes: 30) : const Duration(minutes: 210));
  }

  /// 5-hour window at 95% or more and not reset yet → its reset time (a new task must not start silently). Otherwise null.
  DateTime? get fiveHourBlock {
    final w = fiveHour;
    final p = w?.pct;
    // A reading older than 30 minutes never blocks or delays a task: Sarvi must not wait on an old number.
    final fresh = updatedAt != null && DateTime.now().difference(updatedAt!) <= const Duration(minutes: 30) && (w?.seenRecently ?? false);
    return w != null && w.resetsAt != null && w.resetsAt!.isAfter(DateTime.now()) && fresh && p != null && p >= 95 ? w.resetsAt : null;
  }
}

/// Last try of the 30-minute limit check (`ceoSettings/limitProbe`): a real small Claude job run while tickets wait for the limit.
class CeoLimitProbe {
  CeoLimitProbe({this.lastTryAt, this.result, this.message, this.running = false});
  factory CeoLimitProbe.fromDoc(DocumentSnapshot<Map<String, dynamic>> d) {
    final m = d.data();
    final started = _when(m?['startedAt']);
    final r = m?['lastResult'];
    return CeoLimitProbe(
      lastTryAt: _when(m?['lastTryAt']),
      result: r is String && const ['ok', 'limit', 'error'].contains(r) ? r : null,
      message: m?['lastMessage'] is String ? m!['lastMessage'] as String : null,
      // A job that never reported back counts as finished after 12 minutes.
      running: m?['running'] == true && started != null && DateTime.now().difference(started) < const Duration(minutes: 12),
    );
  }
  final DateTime? lastTryAt;
  final String? result;
  final String? message;
  final bool running;

  /// "Limit check: Claude works · last try 10:10 pm" (null before the first try). Same wording as web.
  String? get line {
    if (lastTryAt == null && !running) return null;
    final what = running ? 'trying now…' : (result == 'ok' ? 'Claude works' : (result == 'limit' ? 'limit still reached' : 'no answer'));
    return 'Limit check: $what · last try ${lastTryAt == null ? '—' : istTime(lastTryAt)}';
  }
}

class CeoRepository {
  Stream<CeoLimitProbe> limitProbe() => AppEnv.db.collection('ceoSettings').doc('limitProbe').snapshots().map(CeoLimitProbe.fromDoc);

  /// Refresh button: ask the backend to read the current Claude limits now (the box updates when the reading is saved).
  Future<void> refreshUsage() => callCore<Object?>('ceoUsageRefresh', {});

  Stream<CeoUsage> usage() => AppEnv.db.collection('ceoSettings').doc('usage').snapshots().map(CeoUsage.fromDoc);

  Stream<List<CeoChange>> changes(String taskId) => AppEnv.db
      .collection('ceoTasks')
      .doc(taskId)
      .collection('changes')
      .snapshots()
      .map((s) => s.docs.map(CeoChange.fromDoc).toList()..sort((a, b) => a.path.compareTo(b.path)));

  /// Project Access: Master reads the collection; everyone else gets the server-filtered `ceoProjectList`
  /// (Firestore rules cannot filter a collection query by project).
  Stream<List<CeoProject>> projects({required bool master}) {
    if (!master) {
      return Stream.fromFuture(_allowed()).map((rows) => rows.map(CeoProject.fromMap).toList()..sort((a, b) => a.name.toLowerCase().compareTo(b.name.toLowerCase())));
    }
    return AppEnv.db
        .collection('ceoProjects')
        .snapshots()
        .map((s) => s.docs.map(CeoProject.fromDoc).toList()..sort((a, b) => a.name.toLowerCase().compareTo(b.name.toLowerCase())));
  }

  Future<List<Map<Object?, Object?>>> _allowed() async =>
      (await callCore<List<Object?>>('ceoProjectList')).map((r) => r as Map<Object?, Object?>).toList();

  /// Master: newest 100. Others: one query per allowed project (rules only allow a query that names its project), merged newest first.
  Stream<List<CeoTask>> tasks({required bool master}) {
    final tasks = AppEnv.db.collection('ceoTasks');
    if (master) {
      return tasks.orderBy('createdAt', descending: true).limit(100).snapshots().map((s) => CeoTask.resolveLegacyRelease(s.docs.map(CeoTask.fromDoc).toList()));
    }
    late StreamController<List<CeoTask>> c;
    final subs = <StreamSubscription<QuerySnapshot<Map<String, dynamic>>>>[];
    final rows = <String, List<CeoTask>>{};
    c = StreamController<List<CeoTask>>(
      onListen: () async {
        try {
          final projects = await _allowed();
          if (c.isClosed) return;
          if (projects.isEmpty) c.add(const []);
          for (final p in projects) {
            final id = '${p['id']}';
            subs.add(
              tasks.where('projectId', isEqualTo: id).orderBy('createdAt', descending: true).limit(100).snapshots().listen(
                (s) {
                  rows[id] = s.docs.map(CeoTask.fromDoc).toList();
                  final all = rows.values.expand((x) => x).toList()..sort((a, b) => (b.createdAt ?? DateTime(0)).compareTo(a.createdAt ?? DateTime(0)));
                  c.add(CeoTask.resolveLegacyRelease(all.take(100).toList()));
                },
                onError: c.addError,
              ),
            );
          }
        } catch (e) {
          if (!c.isClosed) c.addError(e);
        }
      },
      onCancel: () async {
        for (final s in subs) {
          await s.cancel();
        }
        await c.close();
      },
    );
    return c.stream;
  }

  /// DEV-000265: one task by id — for a chat older than the newest 100 (the last chat, a link in a message).
  Stream<CeoTask?> task(String id) => AppEnv.db.collection('ceoTasks').doc(id).snapshots().map((d) => d.exists ? CeoTask.fromDoc(d) : null);

  /// DEV-000265: Sarvi's reply while it is being written (word by word) — `sarviDrafts/{uid}_{key}`, read by its owner
  /// only (firestore.rules). `key` = the new chat's id, or `task-<id>`. Empty when there is none.
  Stream<String> draft(String key) {
    final uid = FirebaseAuth.instance.currentUser?.uid;
    if (uid == null) return const Stream.empty();
    return AppEnv.db
        .collection('sarviDrafts')
        .doc('${uid}_$key')
        .snapshots()
        .map((d) => d.exists ? (d.data()?['text'] as String? ?? '') : '')
        .handleError((_) {});
  }

  /// DEV-000265: the Sarvi chat this user had open last — `admins/{uid}/prefs/sarviLast` (firestore.rules), same doc as
  /// the web, so the phone and the web open the same chat.
  DocumentReference<Map<String, dynamic>>? get _lastRef {
    final uid = FirebaseAuth.instance.currentUser?.uid;
    return uid == null ? null : AppEnv.db.collection('admins').doc(uid).collection('prefs').doc('sarviLast');
  }

  Future<SarviLast?> readLast() async {
    final d = (await _lastRef?.get())?.data();
    final kind = d?['kind'];
    final id = d?['id'];
    return (kind == 'task' || kind == 'talk') && id is String && id.isNotEmpty ? (kind: kind as String, id: id) : null;
  }

  String _lastSaved = '';

  /// Remembers the open chat (best effort: a failed write only means the next open falls back to the newest chat).
  void saveLast(String kind, String id) {
    final ref = _lastRef;
    final key = '${ref?.path}|$kind|$id';
    if (ref == null || !_safeId.hasMatch(id) || key == _lastSaved) return;
    _lastSaved = key;
    ref.set({'kind': kind, 'id': id, 'at': FieldValue.serverTimestamp()}).catchError((Object _) {
      _lastSaved = '';
    });
  }

  static final _safeId = RegExp(r'^[A-Za-z0-9_-]{1,64}$');

  Stream<List<CeoEvent>> events(String taskId) =>
      AppEnv.db.collection('ceoTasks').doc(taskId).collection('events').orderBy('at').snapshots().map((s) => s.docs.map(CeoEvent.fromDoc).toList());

  /// Agent cha Claude account set ahe ka (key / token web Settings madhun).
  Stream<bool> hasKey() => AppEnv.db.collection('ceoSettings').doc('claude').snapshots().map((d) => d.data()?['hasKey'] == true);

  /// Files Storage var — web `uploadCeoFiles` sarkhech path.
  Future<List<CeoFile>> upload(List<CeoDraft> drafts) async {
    if (drafts.isEmpty) return const [];
    final uid = FirebaseAuth.instance.currentUser?.uid;
    if (uid == null) throw AppError('Not signed in');
    final rnd = Random.secure();
    final batch = List.generate(20, (_) => 'abcdefghijklmnopqrstuvwxyz0123456789'[rnd.nextInt(36)]).join();
    final out = <CeoFile>[];
    for (final (i, d) in drafts.indexed) {
      var safe = d.name.replaceAll(RegExp(r'[^\w.\-() ]+'), '_');
      if (safe.length > 120) safe = safe.substring(safe.length - 120);
      final path = 'ceo/$uid/$batch/$i-$safe';
      final type = lookupMimeType(d.name) ?? 'application/octet-stream';
      await FirebaseStorage.instance.ref(path).putFile(d.file, SettableMetadata(contentType: type));
      out.add(CeoFile(path: path, name: d.name, type: type, size: d.size));
    }
    return out;
  }

  Future<String> fileUrl(String path) => FirebaseStorage.instance.ref(path).getDownloadURL();

  /// DEV-000246: one message of the new-chat conversation. `taskId` is set when a yes created the ticket and started Sarvi.
  /// DEV-000258: `queued` = Sarvi was still replying, so the message was saved and goes with the next turn;
  /// `empty` = a [flush] found nothing waiting. Pass [flush] with an empty [text] to send what waits.
  /// DEV-000264: [files] = what was attached to this message ([upload] first); Sarvi reads them while it talks.
  Future<({String reply, bool asked, bool ready, String? taskId, bool queued, bool empty})> discuss(String chatId, String text, String? projectId, {bool flush = false, List<CeoFile> files = const [], String? model, String? effort, bool startAfterReset = false}) async {
    final r = await callCore<Map<Object?, Object?>>('ceoDiscuss', {
      'chatId': chatId,
      if (text.isNotEmpty) 'text': text,
      if (flush) 'flush': true,
      'projectId': projectId,
      if (startAfterReset) 'startAfterReset': true,
      'model': ?model,
      'effort': ?effort,
      if (files.isNotEmpty) 'files': [for (final f in files) f.toMap()],
    });
    return (reply: '${r['reply'] ?? ''}', asked: r['asked'] == true, ready: r['ready'] == true, taskId: r['taskId'] as String?, queued: r['queued'] == true, empty: r['empty'] == true);
  }

  /// DEV-000258: the signed-in user's own saved Sarvi-page talks, newest first.
  Future<List<CeoSavedChat>> chats() async {
    final r = await callCore<Map<Object?, Object?>>('ceoDiscussChats', {});
    final list = r['chats'];
    return [
      if (list is List)
        for (final c in list)
          if (c is Map) CeoSavedChat.fromMap(c),
    ];
  }

  /// DEV-000265: Sarvi's open items from chat (its task list), newest first.
  Future<List<SarviTodo>> todos() async {
    final r = await callCore<Map<Object?, Object?>>('ceoTodos', {});
    final list = r['items'];
    return [
      if (list is List)
        for (final m in list)
          if (m is Map) SarviTodo.fromMap(m),
    ];
  }

  /// DEV-000265: the owner closes one of their own open items.
  Future<void> setTodo(String id, String state) => callCore<Object?>('ceoTodoSet', {'id': id, 'state': state});

  /// DEV-000265 (gap 6): a document or page Sarvi made in a chat.
  Future<SarviDoc> doc(String id) async => SarviDoc.fromMap(await callCore<Map<Object?, Object?>>('ceoDoc', {'id': id}));

  /// DEV-000265: pin a talk as a topic (top of the list, its own notes) or unpin it.
  Future<void> setTopic(String chatId, bool topic) => callCore<Object?>('ceoDiscussTopic', {'chatId': chatId, 'topic': topic});

  /// DEV-000265: "Delete chat": the talk leaves the owner's list (kept hidden on the server, never lost).
  Future<void> deleteChat(String chatId) => callCore<Object?>('ceoDiscussDelete', {'chatId': chatId});

  /// DEV-000258: one saved talk, to open it again.
  Future<CeoLoadedChat> loadChat(String chatId) async {
    final r = await callCore<Map<Object?, Object?>>('ceoDiscussLoad', {'chatId': chatId});
    final msgs = r['messages'];
    final asked = r['asked'];
    return (
      messages: [
        if (msgs is List)
          for (final m in msgs)
            if (m is Map)
              (
                you: m['you'] == true,
                text: '${m['text'] ?? ''}',
                files: [for (final f in (m['files'] as List? ?? const [])) if (f is Map) CeoFile.fromMap(f)],
                // DEV-000265: the time the server saved the message (null on an older server).
                at: m['at'] is num ? DateTime.fromMillisecondsSinceEpoch((m['at'] as num).toInt()) : null,
              ),
      ],
      title: (r['title'] as String?) ?? '',
      ticketId: r['ticketId'] as String?,
      asked: asked is Map ? (ready: asked['ready'] == true) : null,
      projectId: r['projectId'] as String?,
      startedTaskId: r['startedTaskId'] as String?,
      waiting: (r['waiting'] as num?)?.toInt() ?? 0,
      replying: r['replying'] == true,
    );
  }

  /// DEV-000258: messages sent while Sarvi works or replies on a task — saved on the server, oldest first.
  Stream<List<CeoQueued>> pending(String taskId) => AppEnv.db
      .collection('ceoTasks')
      .doc(taskId)
      .collection('pending')
      .orderBy('at')
      .snapshots()
      .map((s) => [for (final d in s.docs) (id: d.id, text: '${d.data()['text'] ?? ''}', byName: d.data()['byName'] as String?)]);

  /// DEV-000258: take back one waiting message of a task.
  Future<void> removePending(String taskId, String id) => callCore<Object?>('ceoDiscuss', {'taskId': taskId, 'removeQueued': id});


  /// DEV-000246: one message in the chat of an existing task. `true` = it was a yes and the work went to Sarvi.
  /// DEV-000258: while Sarvi works or replies the server saves the message (see [pending]); [flush] sends what waits.
  Future<bool> discussTask(String taskId, String text, {bool flush = false, List<CeoFile> files = const [], String? model, String? effort, bool startAfterReset = false}) async {
    final r = await callCore<Map<Object?, Object?>>('ceoDiscuss', {
      'taskId': taskId,
      if (text.isNotEmpty) 'text': text,
      if (flush) 'flush': true,
      if (startAfterReset) 'startAfterReset': true,
      'model': ?model,
      'effort': ?effort,
      if (files.isNotEmpty) 'files': [for (final f in files) f.toMap()],
    });
    return r['started'] == true;
  }

  /// The owner moves a waiting ticket to position [to] (1-based) in the project's deploy queue.
  Future<void> queueMove(String taskId, int to) => callCore<Object?>('ceoQueueMove', {'taskId': taskId, 'to': to});

  /// "Deploy approved (N)": deploys the project's approved tasks one at a time in queue order (rebase on the latest main, check, push, backend deploy).
  /// [confirmSteps]: the CEO saw and confirmed the batch's manual steps (required when any task has them).
  Future<void> deployApproved(String projectId, {bool confirmSteps = false}) =>
      callCore<Object?>('ceoDeployApproved', {'projectId': projectId, if (confirmSteps) 'confirmSteps': true});

    Future<void> action(String taskId, String action, {String? text, String? projectId, List<CeoFile> files = const [], String? model, String? effort, bool startAfterReset = false}) => callCore<Object?>('ceoAction', {
    'taskId': taskId,
    'action': action,
    if (startAfterReset) 'startAfterReset': true,
    'text': ?text,
    'projectId': ?projectId,
    'model': ?model,
    'effort': ?effort,
    if (files.isNotEmpty) 'files': [for (final f in files) f.toMap()],
  });
}

/// DEV-000258: a message waiting for Sarvi on a task.
typedef CeoQueued = ({String id, String text, String? byName});

/// DEV-000258: one saved talk opened again.
typedef CeoLoadedChat = ({List<({bool you, String text, List<CeoFile> files, DateTime? at})> messages, String title, String? ticketId, ({bool ready})? asked, String? projectId, String? startedTaskId, int waiting, bool replying});

/// DEV-000265: the Sarvi chat a user had open last. [kind] is `task` or `talk`.
typedef SarviLast = ({String kind, String id});

/// DEV-000265: which chat to open when Sarvi opens — the one open last, else the newest talk or task chat of this user
/// (a talk that raised a ticket opens that ticket's task chat). Same rules as web `pickSarviResume` (src/lib/sarviResume.ts).
/// [tasks]: each task's id, who started it and its last activity (`updatedAt ?? createdAt`).
SarviLast? pickSarviResume(SarviLast? last, List<CeoSavedChat> talks, List<({String id, String? createdBy, DateTime? at})> tasks, String? uid) {
  if (last != null) return last;
  SarviLast? best;
  var bestAt = 0;
  void offer(int at, SarviLast target) {
    if (at > 0 && at > bestAt) {
      bestAt = at;
      best = target;
    }
  }

  for (final c in talks) {
    offer(c.updatedAt.millisecondsSinceEpoch, c.startedTaskId != null ? (kind: 'task', id: c.startedTaskId!) : (kind: 'talk', id: c.chatId));
  }
  for (final t in tasks) {
    if (uid != null && t.createdBy == uid) offer(t.at?.millisecondsSinceEpoch ?? 0, (kind: 'task', id: t.id));
  }
  return best;
}

/// DEV-000258: a saved talk of the Sarvi page (new chat).
class CeoSavedChat {
  const CeoSavedChat({required this.chatId, required this.title, required this.updatedAt, this.projectId, this.startedTaskId, this.ticketId, this.waiting = 0, this.topic = false});
  factory CeoSavedChat.fromMap(Map<Object?, Object?> m) => CeoSavedChat(
    chatId: '${m['chatId'] ?? ''}',
    title: '${m['title'] ?? ''}',
    projectId: m['projectId'] as String?,
    updatedAt: DateTime.fromMillisecondsSinceEpoch((m['updatedAt'] as num?)?.toInt() ?? 0),
    startedTaskId: m['startedTaskId'] as String?,
    ticketId: m['ticketId'] as String?,
    waiting: (m['waiting'] as num?)?.toInt() ?? 0,
    topic: m['topic'] == true,
  );
  final String chatId;
  final String title;
  final String? projectId;
  final DateTime updatedAt;
  final String? startedTaskId;

  /// DEV-000265: the Dev ticket the talk raised (it stays in the list with this chip; a tap opens the task chat).
  final String? ticketId;
  final int waiting;

  /// DEV-000265: pinned as a topic (top of the list, Sarvi keeps notes for it).
  final bool topic;
}

/// DEV-000265: one open item from chat (not a ticket, not finished in one reply).
class SarviTodo {
  const SarviTodo({required this.id, required this.title, required this.state, this.note = ''});
  factory SarviTodo.fromMap(Map<Object?, Object?> m) => SarviTodo(id: '${m['id'] ?? ''}', title: '${m['title'] ?? ''}', state: '${m['state'] ?? 'waitingYou'}', note: '${m['note'] ?? ''}');
  final String id;
  final String title;

  /// waitingYou, waitingOther, working, blocked or done.
  final String state;
  final String note;

  String get stateText => const {'waitingYou': 'Waiting for you', 'waitingOther': 'Waiting on others', 'working': 'Working', 'blocked': 'Blocked'}[state] ?? '';
}

/// DEV-000265 (gap 6): a document (markdown) or a page (HTML) Sarvi made in a chat.
class SarviDoc {
  const SarviDoc({required this.id, required this.page, required this.title, required this.body, required this.updatedAt});
  factory SarviDoc.fromMap(Map<Object?, Object?> m) => SarviDoc(
    id: '${m['id'] ?? ''}',
    page: m['kind'] == 'page',
    title: '${m['title'] ?? ''}',
    body: '${m['body'] ?? ''}',
    updatedAt: DateTime.fromMillisecondsSinceEpoch((m['updatedAt'] as num?)?.toInt() ?? 0),
  );
  final String id;
  final bool page;
  final String title;
  final String body;
  final DateTime updatedAt;
}
