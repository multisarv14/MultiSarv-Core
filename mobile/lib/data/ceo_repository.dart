import 'package:cloud_firestore/cloud_firestore.dart';

import '../core/backend.dart';
import '../core/env.dart';

/// CEO agent — web `src/api/ceo.ts` sarkhech. Reads Firestore (`ceoTasks`, `ceoProjects`),
/// writes `ceoCommand` / `ceoAction` callables. Fakt super admin (rules ani server tapastat).

const ceoBusy = {'routing', 'working', 'deploying', 'releasing'};

const ceoStatusLabel = {
  'routing': 'Finding project',
  'needsProject': 'Choose project',
  'working': 'Working',
  'preview': 'Ready for review',
  'deploying': 'Deploying',
  'deployed': 'Deployed',
  'releasing': 'Releasing',
  'rejected': 'Discarded',
  'failed': 'Needs attention',
  'done': 'Project added',
};

DateTime? _when(Object? v) => v is Timestamp ? v.toDate() : null;
String? _str(Object? v) => v is String && v.isNotEmpty ? v : null;

class CeoProject {
  CeoProject.fromDoc(DocumentSnapshot<Map<String, dynamic>> d)
    : id = d.id,
      name = '${d.data()?['name'] ?? d.id}',
      branch = '${d.data()?['branch'] ?? 'main'}',
      web = d.data()?['web'] == true,
      mobile = d.data()?['mobile'] == true;

  final String id;
  final String name;
  final String branch;
  final bool web;
  final bool mobile;
}

class CeoTask {
  CeoTask.fromDoc(DocumentSnapshot<Map<String, dynamic>> d)
    : id = d.id,
      command = '${d.data()?['command'] ?? ''}',
      projectId = _str(d.data()?['projectId']),
      status = '${d.data()?['status'] ?? 'routing'}',
      waiting = d.data()?['needsRunner'] == true,
      candidates = [for (final c in ((d.data()?['match'] as Map?)?['candidates'] as List? ?? const [])) '$c'],
      previewUrl = _str(d.data()?['previewUrl']),
      apkUrl = _str(d.data()?['apkUrl']),
      progress = _str(d.data()?['progress']),
      createdAt = _when(d.data()?['createdAt']);

  final String id;
  final String command;
  final String? projectId;
  final String status;
  final bool waiting;
  final List<String> candidates;
  final String? previewUrl;
  final String? apkUrl;
  final String? progress;
  final DateTime? createdAt;

  bool get busy => waiting || ceoBusy.contains(status);
  bool get canChange => !busy && const {'preview', 'failed', 'deployed'}.contains(status);
}

class CeoEvent {
  CeoEvent.fromDoc(DocumentSnapshot<Map<String, dynamic>> d)
    : id = d.id,
      role = '${d.data()?['role'] ?? 'ceo'}',
      text = _str(d.data()?['text']),
      action = _str(d.data()?['action']),
      projectId = _str(d.data()?['projectId']),
      link = _str(d.data()?['link']),
      error = d.data()?['error'] == true;

  final String id;
  final String role;
  final String? text;
  final String? action;
  final String? projectId;
  final String? link;
  final bool error;
}

class CeoRepository {
  Stream<List<CeoProject>> projects() => AppEnv.db
      .collection('ceoProjects')
      .snapshots()
      .map((s) => s.docs.map(CeoProject.fromDoc).toList()..sort((a, b) => a.name.toLowerCase().compareTo(b.name.toLowerCase())));

  Stream<List<CeoTask>> tasks() => AppEnv.db
      .collection('ceoTasks')
      .orderBy('createdAt', descending: true)
      .limit(100)
      .snapshots()
      .map((s) => s.docs.map(CeoTask.fromDoc).toList());

  Stream<List<CeoEvent>> events(String taskId) => AppEnv.db
      .collection('ceoTasks')
      .doc(taskId)
      .collection('events')
      .orderBy('at')
      .snapshots()
      .map((s) => s.docs.map(CeoEvent.fromDoc).toList());

  /// Agent cha Claude account set ahe ka (key / token web Settings madhun).
  Stream<bool> hasKey() => AppEnv.db.collection('ceoSettings').doc('claude').snapshots().map((d) => d.data()?['hasKey'] == true);

  Future<String> send(String command, String? projectId) async {
    final r = await callCore<Map<Object?, Object?>>('ceoCommand', {'command': command, 'projectId': projectId});
    return '${r['id']}';
  }

  Future<void> action(String taskId, String action, {String? text, String? projectId}) =>
      callCore<Object?>('ceoAction', {'taskId': taskId, 'action': action, 'text': ?text, 'projectId': ?projectId});
}
