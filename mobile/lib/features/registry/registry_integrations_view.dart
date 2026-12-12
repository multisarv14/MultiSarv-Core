import 'dart:io';

import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../../app/locator.dart';
import '../../app/theme.dart';
import '../../core/backend.dart';
import '../../core/env.dart';
import '../../core/ist.dart';
import '../../data/registry_repository.dart';
import '../../services/session_service.dart';
import 'registry_shared.dart';

/// What each provider needs — read-only access (web `Integrations.tsx` SETUP).
const _setup = {
  'gcp': [
    'Create a service account (any project) and a JSON key.',
    'Give it read-only roles on each project / the organisation: Browser, Firebase Viewer, Cloud Functions Viewer, Cloud SQL Viewer, Cloud Datastore Viewer.',
    'Billing status needs Billing Account Viewer on the billing account.',
    'Enable the APIs it reads: Cloud Resource Manager, Firebase Management, Firebase Hosting, Cloud Billing, Cloud Functions, Firestore, Cloud SQL Admin, Realtime Database Management.',
  ],
  'play': ['Uses the Google Cloud key above.', 'Play Console → Users and permissions → invite the service account e-mail with “View app information (read-only)”.', 'Enable the Google Play Android Developer API.'],
  'github': [
    'Preferred: a fine-grained token on the account / organisation with read-only Metadata, Contents, Pull requests and Actions.',
    'Or a GitHub App (read-only permissions) — paste App ID, Installation ID and the private key.',
    'Classic tokens with write scopes are refused.',
  ],
  'asc': ['App Store Connect → Users and Access → Integrations → generate an API key with the Developer (read) role.', 'Paste the Issuer ID, Key ID and the downloaded .p8 file.'],
};

/// Integrations (web `/registry/integrations`) — connect / test / sync / disconnect.
/// Buttons only for super admin. A saved key is never shown again.
class RegistryIntegrationsView extends StatefulWidget {
  const RegistryIntegrationsView({super.key});

  @override
  State<RegistryIntegrationsView> createState() => _RegistryIntegrationsViewState();
}

class _RegistryIntegrationsViewState extends State<RegistryIntegrationsView> {
  final _repo = RegistryRepository();
  final bool _canEdit = locator<SessionService>().me.superAdmin;
  String? _busy;

  Future<void> _run(String provider, String what, Future<Object?> Function() fn, Future<void> Function() reload) async {
    if (what == 'connect' || what == 'disconnect' || what == 'hook') {
      if (AppEnv.test) return regToast(context, regLiveOnlyNote);
    }
    setState(() => _busy = '$provider:$what');
    try {
      final r = await fn();
      final m = r is Map ? asMap(r) : const <String, dynamic>{};
      if (!mounted) return;
      if (m['ok'] == false) {
        regToast(context, str(m['error']) ?? 'Failed');
      } else {
        regToast(context, what == 'test' ? 'Connection works' : (what == 'sync' ? 'Sync started' : 'Done'));
      }
      await reload();
    } catch (e) {
      if (mounted) regToast(context, errorText(e));
    } finally {
      if (mounted) setState(() => _busy = null);
    }
  }

  Future<void> _connect(String provider, Future<void> Function() reload) async {
    if (AppEnv.test) return regToast(context, regLiveOnlyNote);
    final done = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      showDragHandle: true,
      builder: (_) => _ConnectSheet(provider: provider, repo: _repo),
    );
    if (done == true) await reload();
  }

  Future<void> _webhook(Future<void> Function() reload) async {
    if (AppEnv.test) return regToast(context, regLiveOnlyNote);
    setState(() => _busy = 'github:hook');
    try {
      final h = await _repo.webhookSecret();
      if (!mounted) return;
      await showDialog<void>(
        context: context,
        builder: (ctx) => AlertDialog(
          title: const Text('GitHub webhook'),
          content: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Text('Shown once. GitHub → Settings → Webhooks → Add webhook. Content type: application/json. Events: push, pull requests, workflow runs, deployments.', style: TextStyle(fontSize: 12.5)),
                const SizedBox(height: 12),
                _Copy('Payload URL', '${h['url']}'),
                _Copy('Secret', '${h['secret']}'),
              ],
            ),
          ),
          actions: [TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Close'))],
        ),
      );
      await reload();
    } catch (e) {
      if (mounted) regToast(context, errorText(e));
    } finally {
      if (mounted) setState(() => _busy = null);
    }
  }

  Future<void> _confirmDisconnect(String provider, Future<void> Function() reload) async {
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text('Disconnect ${regProviderLabel[provider]}?'),
        content: Text('The stored key is destroyed. Data already read stays but is marked Not Connected.${provider == 'gcp' ? ' Google Play uses this key and is disconnected too.' : ''}'),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Cancel')),
          FilledButton(style: FilledButton.styleFrom(backgroundColor: Theme.of(ctx).colorScheme.error), onPressed: () => Navigator.pop(ctx, true), child: const Text('Disconnect')),
        ],
      ),
    );
    if (ok == true) await _run(provider, 'disconnect', () => _repo.disconnect(provider).then((_) => null), reload);
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    backgroundColor: Wa.bg(context),
    appBar: AppBar(backgroundColor: Wa.bg(context), title: const Text('Integrations', style: TextStyle(fontWeight: FontWeight.w800))),
    body: RegLoader<List<Map<String, dynamic>>>(
      load: _repo.integrations,
      builder: (context, list, reload) {
        final gcpOk = list.any((i) => i['provider'] == 'gcp' && i['status'] == 'connected');
        return ListView(
          padding: const EdgeInsets.fromLTRB(16, 4, 16, 32),
          physics: const AlwaysScrollableScrollPhysics(),
          children: [
            Text('Read-only connections. Keys are kept in Google Secret Manager — they are never shown again.', style: TextStyle(fontSize: 12.5, color: Wa.muted(context))),
            if (_canEdit && AppEnv.test) Padding(padding: const EdgeInsets.only(top: 6), child: Text(regLiveOnlyNote, style: const TextStyle(fontSize: 12, color: Colors.amber))),
            const SizedBox(height: 12),
            for (final i in list) _card(context, i, reload, gcpOk),
          ],
        );
      },
    ),
  );

  Widget _card(BuildContext context, Map<String, dynamic> i, Future<void> Function() reload, bool gcpOk) {
    final p = '${i['provider']}';
    final status = '${i['status']}';
    final connected = status != 'notConnected';
    final sum = asMap(i['summary']);
    final run = asMap(i['lastRun']);
    final running = run['status'] == 'queued' || run['status'] == 'running';
    final errors = asList(run['errors']);
    final head = connected ? [sum['account'], sum['mode'] == 'app' ? 'App ${sum['appId']}' : (sum['last4'] != null ? 'token …${sum['last4']}' : null), sum['keyId'] != null ? 'key ${sum['keyId']}' : null].whereType<Object>().join(' · ') : 'Not connected';
    bool busy(String w) => _busy == '$p:$w';
    return RegCard(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Expanded(child: Text(regProviderLabel[p] ?? p, style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 15))),
              IntegrationBadge(status),
            ],
          ),
          Text(head.isEmpty ? '—' : head, style: TextStyle(fontSize: 12, color: Wa.muted(context))),
          const SizedBox(height: 6),
          KV('Connected by', str(i['connectedBy']) == null ? null : '${i['connectedBy']} · ${istDateTime(i['connectedAt'])}'),
          KV('Last success', str(i['lastSuccessAt']) == null ? null : istDateTime(i['lastSuccessAt'])),
          KV('Last run', run.isEmpty ? null : '${run['status']} · ${run['fetched']} fetched · ${run['changed']} changed'),
          if (str(i['lastError']) != null) Padding(padding: const EdgeInsets.only(top: 8), child: Text('${i['lastError']}', style: const TextStyle(fontSize: 12, color: Colors.red))),
          if (errors.isNotEmpty && run['status'] != 'failed')
            ExpansionTile(
              tilePadding: EdgeInsets.zero,
              dense: true,
              title: Text('${errors.length} parts could not be read', style: TextStyle(fontSize: 12, color: Wa.muted(context))),
              children: [for (final e in errors) Align(alignment: Alignment.centerLeft, child: Padding(padding: const EdgeInsets.only(bottom: 4), child: Text('$e', style: TextStyle(fontSize: 11.5, color: Wa.muted(context)))))],
            ),
          if (!connected)
            Padding(
              padding: const EdgeInsets.only(top: 8),
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [for (final s in _setup[p] ?? const <String>[]) Text('• $s', style: TextStyle(fontSize: 11.5, color: Wa.muted(context)))]),
            ),
          if (_canEdit)
            Padding(
              padding: const EdgeInsets.only(top: 10),
              child: Wrap(
                spacing: 8,
                runSpacing: 4,
                children: [
                  if (p == 'play' && !connected)
                    FilledButton(onPressed: gcpOk && _busy == null ? () => _run(p, 'connect', () => _repo.connect(p, {}), reload) : null, child: Text(busy('connect') ? 'Connecting…' : (gcpOk ? 'Connect' : 'Connect Google Cloud first')))
                  else
                    (connected ? OutlinedButton.new : FilledButton.new)(onPressed: _busy == null ? () => _connect(p, reload) : null, child: Text(connected ? 'Reconnect' : 'Connect')),
                  if (connected) ...[
                    OutlinedButton(onPressed: _busy == null ? () => _run(p, 'test', () => _repo.test(p), reload) : null, child: Text(busy('test') ? 'Testing…' : 'Test')),
                    OutlinedButton(onPressed: _busy == null && !running && status == 'connected' ? () => _run(p, 'sync', () => _repo.syncNow(p).then((_) => null), reload) : null, child: Text(running ? 'Syncing…' : (busy('sync') ? 'Starting…' : 'Sync now'))),
                    if (p == 'github' && status == 'connected') OutlinedButton(onPressed: _busy == null ? () => _webhook(reload) : null, child: Text(asMap(i['webhook'])['secretSet'] == true ? 'New webhook secret' : 'Set up webhook')),
                    TextButton(onPressed: _busy == null ? () => _confirmDisconnect(p, reload) : null, child: const Text('Disconnect')),
                  ],
                ],
              ),
            ),
        ],
      ),
    );
  }
}

class _Copy extends StatelessWidget {
  const _Copy(this.label, this.value);
  final String label;
  final String value;

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.only(bottom: 8),
    child: Row(
      children: [
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [Text(label, style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w700)), SelectableText(value, style: const TextStyle(fontFamily: 'monospace', fontSize: 11.5))],
          ),
        ),
        IconButton(
          tooltip: 'Copy',
          icon: const Icon(Icons.copy_rounded, size: 18),
          onPressed: () async {
            await Clipboard.setData(ClipboardData(text: value));
            if (context.mounted) regToast(context, 'Copied');
          },
        ),
      ],
    ),
  );
}

/// Connect form: the key is tested first and saved only if the test passes (server). Fields are never echoed back.
class _ConnectSheet extends StatefulWidget {
  const _ConnectSheet({required this.provider, required this.repo});
  final String provider;
  final RegistryRepository repo;

  @override
  State<_ConnectSheet> createState() => _ConnectSheetState();
}

class _ConnectSheetState extends State<_ConnectSheet> {
  final _c = <String, TextEditingController>{};
  String _mode = 'token';
  bool _busy = false;
  String? _err;

  TextEditingController _t(String k, [String init = '']) => _c.putIfAbsent(k, () => TextEditingController(text: init));

  @override
  void dispose() {
    for (final c in _c.values) {
      c.dispose();
    }
    super.dispose();
  }

  /// Fill a field from a key file on the phone (.json / .pem / .p8).
  Future<void> _file(String key) async {
    try {
      final picked = await FilePicker.pickFiles();
      final path = picked.firstOrNull?.path;
      if (path == null) return;
      final text = await File(path).readAsString();
      setState(() => _t(key).text = text);
    } catch (_) {
      if (mounted) regToast(context, "Couldn't read that file.");
    }
  }

  Future<void> _submit() async {
    final p = widget.provider;
    final creds = <String, dynamic>{};
    if (p == 'gcp') creds['keyJson'] = _t('keyJson').text.trim();
    if (p == 'github') {
      creds
        ..['mode'] = _mode
        ..['account'] = _t('account', 'multisarv14').text.trim();
      if (_mode == 'token') {
        creds['token'] = _t('token').text.trim();
      } else {
        creds
          ..['appId'] = _t('appId').text.trim()
          ..['installationId'] = _t('installationId').text.trim()
          ..['privateKey'] = _t('privateKey').text.trim();
      }
    }
    if (p == 'asc') {
      creds
        ..['issuerId'] = _t('issuerId').text.trim()
        ..['keyId'] = _t('keyId').text.trim()
        ..['privateKey'] = _t('privateKey').text.trim();
    }
    setState(() {
      _busy = true;
      _err = null;
    });
    try {
      final r = await widget.repo.connect(p, creds);
      if (!mounted) return;
      if (r['ok'] == false) {
        setState(() => _err = str(r['error']) ?? 'Connection failed');
      } else {
        regToast(context, 'Connected — first sync started');
        Navigator.pop(context, true);
      }
    } catch (e) {
      if (mounted) setState(() => _err = errorText(e));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Widget _field(String key, String label, {bool secret = false, int lines = 1, bool file = false, String init = ''}) => Padding(
    padding: const EdgeInsets.only(bottom: 10),
    child: TextField(
      controller: _t(key, init),
      obscureText: secret,
      minLines: secret ? 1 : lines,
      maxLines: secret ? 1 : lines,
      autocorrect: false,
      enableSuggestions: false,
      decoration: InputDecoration(
        labelText: label,
        isDense: true,
        border: const OutlineInputBorder(),
        suffixIcon: file ? IconButton(tooltip: 'Choose file', icon: const Icon(Icons.attach_file_rounded), onPressed: () => _file(key)) : null,
      ),
    ),
  );

  @override
  Widget build(BuildContext context) {
    final p = widget.provider;
    return Padding(
      padding: EdgeInsets.fromLTRB(16, 0, 16, 16 + MediaQuery.of(context).viewInsets.bottom),
      child: SingleChildScrollView(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          mainAxisSize: MainAxisSize.min,
          children: [
            Text('Connect ${regProviderLabel[p]}', style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w800)),
            const SizedBox(height: 4),
            Text('The key is tested first; it is saved only if the test passes.', style: TextStyle(fontSize: 12.5, color: Wa.muted(context))),
            const SizedBox(height: 8),
            for (final s in _setup[p] ?? const <String>[]) Text('• $s', style: TextStyle(fontSize: 11.5, color: Wa.muted(context))),
            const SizedBox(height: 12),
            if (p == 'gcp') _field('keyJson', 'Service account key (JSON)', lines: 5, file: true),
            if (p == 'github') ...[
              SegmentedButton<String>(
                showSelectedIcon: false,
                segments: const [ButtonSegment(value: 'token', label: Text('Fine-grained token')), ButtonSegment(value: 'app', label: Text('GitHub App'))],
                selected: {_mode},
                onSelectionChanged: (v) => setState(() => _mode = v.first),
              ),
              const SizedBox(height: 10),
              _field('account', 'Account / organisation', init: 'multisarv14'),
              if (_mode == 'token')
                _field('token', 'Token', secret: true)
              else ...[
                _field('appId', 'App ID'),
                _field('installationId', 'Installation ID'),
                _field('privateKey', 'Private key (.pem)', lines: 4, file: true),
              ],
            ],
            if (p == 'asc') ...[
              _field('issuerId', 'Issuer ID'),
              _field('keyId', 'Key ID'),
              _field('privateKey', 'Private key (.p8)', lines: 4, file: true),
            ],
            if (_err != null) Padding(padding: const EdgeInsets.only(bottom: 10), child: Text(_err!, style: const TextStyle(color: Colors.red, fontSize: 12.5))),
            SizedBox(
              width: double.infinity,
              child: FilledButton(onPressed: _busy ? null : _submit, child: Text(_busy ? 'Testing…' : 'Test & connect')),
            ),
          ],
        ),
      ),
    );
  }
}
