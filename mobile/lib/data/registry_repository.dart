import '../core/backend.dart';

/// Project Registry — core `reg*` callables (web `src/api/registry.ts`). Reads need Module Access
/// "projectRegistry: view"; connect / map / sync / disconnect are super admin only (server checks).
/// Responses stay plain maps — the screens read only the fields the server returned.
Map<String, dynamic> asMap(Object? v) => v is Map ? {for (final e in v.entries) '${e.key}': e.value} : <String, dynamic>{};
List<dynamic> asList(Object? v) => v is List ? v : const [];
String? str(Object? v) => v == null || '$v'.isEmpty ? null : '$v';

class RegistryRepository {
  Future<Map<String, dynamic>> _call(String fn, [Map<String, dynamic> data = const {}]) async => asMap(await callCore<Object?>(fn, data));

  Future<Map<String, dynamic>> overview() => _call('regOverview');
  Future<Map<String, dynamic>> projects() => _call('regProjects');
  Future<Map<String, dynamic>> project(String id) => _call('regProject', {'id': id});
  Future<Map<String, dynamic>> resources() => _call('regResources');
  Future<Map<String, dynamic>> history(Map<String, String> filters) => _call('regHistory', filters);

  Future<Map<String, dynamic>> checklist() => _call('regChecklist');

  /// Hand entry (super admin). `status: ''` clears it.
  Future<void> setChecklistItem(String projectId, String key, String status, String note) => _call('regChecklistSet', {'projectId': projectId, 'key': key, 'status': status, 'note': note});

  /// Super admin. `chatId: ''` removes the link.
  Future<void> linkChatGroup(String projectId, String chatId) => _call('regChatLink', {'projectId': projectId, 'chatId': chatId});

  /// `regIntegrations` returns a list.
  Future<List<Map<String, dynamic>>> integrations() async => asList(await callCore<Object?>('regIntegrations')).map(asMap).toList();

  /// `action`: link (needs [projectId]) · accept · ignore · unlink.
  Future<void> map(String resourceId, String action, {String? projectId}) => _call('regMap', {'resourceId': resourceId, 'action': action, 'projectId': ?projectId});

  Future<Map<String, dynamic>> connect(String provider, Map<String, dynamic> credentials) => _call('regConnect', {'provider': provider, 'credentials': credentials});
  Future<Map<String, dynamic>> test(String provider) => _call('regTest', {'provider': provider});
  Future<void> disconnect(String provider) => _call('regDisconnect', {'provider': provider});
  Future<void> syncNow(String provider) => _call('regSyncNow', {'provider': provider});
  Future<Map<String, dynamic>> webhookSecret() => _call('regGithubWebhookSecret');
}
