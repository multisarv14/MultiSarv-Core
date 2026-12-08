import 'package:flutter/material.dart';

import '../../core/backend.dart';
import '../../core/env.dart';

/// Test mode — web `TestMode.tsx` sarkha: naranji patti, Test data screen, rikama test database.

const _orange = Color(0xFFEA580C);

/// Switch karnyapurvi vicharto; app band hote (punha ughadla ki navin database).
Future<void> confirmTestSwitch(BuildContext context, bool on) async {
  final ok = await showDialog<bool>(
    context: context,
    builder: (c) => AlertDialog(
      title: Text(on ? 'Switch to Test mode?' : 'Go back to Live?'),
      content: Text(
        on
            ? 'The app will use the separate test database. Nothing you do there changes live data, and no e-mail or push is sent.\n\nThe app closes now — open it again to continue in Test mode.'
            : 'The app closes now — open it again to continue with live data.',
      ),
      actions: [
        TextButton(onPressed: () => Navigator.pop(c, false), child: const Text('Cancel')),
        FilledButton(
          style: FilledButton.styleFrom(backgroundColor: on ? _orange : null),
          onPressed: () => Navigator.pop(c, true),
          child: Text(on ? 'Switch to Test' : 'Go live'),
        ),
      ],
    ),
  );
  if (ok == true) await AppEnv.switchTo(on);
}

/// Sagle screens var varti "TEST MODE" patti.
class TestModeFrame extends StatelessWidget {
  const TestModeFrame({super.key, required this.child});
  final Widget child;

  @override
  Widget build(BuildContext context) {
    return Column(
      children: [
        Material(
          color: _orange,
          child: SafeArea(
            bottom: false,
            child: InkWell(
              onTap: () => Navigator.of(context, rootNavigator: true).push(MaterialPageRoute(builder: (_) => const TestDataView())),
              child: const Padding(
                padding: EdgeInsets.symmetric(horizontal: 12, vertical: 4),
                child: Row(
                  mainAxisAlignment: MainAxisAlignment.center,
                  children: [
                    Icon(Icons.science_outlined, size: 14, color: Colors.white),
                    SizedBox(width: 6),
                    Text(
                      'TEST MODE · test database · tap for test data',
                      style: TextStyle(color: Colors.white, fontSize: 11, fontWeight: FontWeight.w600),
                    ),
                  ],
                ),
              ),
            ),
          ),
        ),
        // Patti ne top inset ghetla — khalchya screens la punha nako.
        Expanded(
          child: MediaQuery.removePadding(context: context, removeTop: true, child: child),
        ),
      ],
    );
  }
}

Future<Map<Object?, Object?>> _status() => callCore<Map<Object?, Object?>>('testStatus');

Future<String> _sync() async {
  final r = await callCore<Map<Object?, Object?>>('testSyncFromLive');
  return 'Copied ${r['docs']} records from live in ${r['seconds']}s';
}

String _when(Object? iso) {
  if (iso is! String) return '—';
  final d = DateTime.tryParse(iso)?.toLocal();
  if (d == null) return '—';
  String two(int n) => n.toString().padLeft(2, '0');
  return '${two(d.day)}/${two(d.month)} ${two(d.hour)}:${two(d.minute)}';
}

/// Status, Sync from live, Clear, ani na pathavlele (held) email / push.
class TestDataView extends StatefulWidget {
  const TestDataView({super.key});

  @override
  State<TestDataView> createState() => _TestDataViewState();
}

class _TestDataViewState extends State<TestDataView> {
  Map<Object?, Object?>? _s;
  String? _error;
  String? _busy;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final s = await _status();
      if (mounted) setState(() => (_s = s, _error = null));
    } catch (e) {
      if (mounted) setState(() => _error = '$e');
    }
  }

  void _toast(String m) => ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(m)));

  Future<bool> _ask(String title, String body, String action) async =>
      await showDialog<bool>(
        context: context,
        builder: (c) => AlertDialog(
          title: Text(title),
          content: Text(body),
          actions: [
            TextButton(onPressed: () => Navigator.pop(c, false), child: const Text('Cancel')),
            FilledButton(onPressed: () => Navigator.pop(c, true), child: Text(action)),
          ],
        ),
      ) ==
      true;

  Future<void> _run(String what) async {
    final ok = what == 'sync'
        ? await _ask('Copy live data into test?', 'Current test data is replaced. Live data is only read, never changed.', 'Sync from live')
        : await _ask('Clear test data?', 'Removes test records. Admins, roles, projects and settings are kept. Live is not touched.', 'Clear');
    if (!ok) return;
    setState(() => _busy = what);
    try {
      if (what == 'sync') {
        _toast(await _sync());
      } else {
        await callCore<Object?>('testClear');
        _toast('Test data cleared');
      }
    } catch (e) {
      _toast('$e');
    } finally {
      if (mounted) setState(() => _busy = null);
      _load();
    }
  }

  @override
  Widget build(BuildContext context) {
    final s = _s;
    final last = s?['lastSync'] as Map?;
    final outbox = (s?['outbox'] as List?) ?? const [];
    return Scaffold(
      appBar: AppBar(title: const Text('Test data')),
      body: RefreshIndicator(
        onRefresh: _load,
        child: ListView(
          padding: const EdgeInsets.all(16),
          children: [
            const Text('The test database is separate from live. Changes here never reach live data, real phones or real e-mail inboxes.'),
            const SizedBox(height: 16),
            if (_error != null) Text(_error!, style: const TextStyle(color: Colors.red)),
            if (s == null && _error == null) const Center(child: CircularProgressIndicator()),
            if (s != null) ...[
              Text('Status: ${s['status']}', style: const TextStyle(fontWeight: FontWeight.w600)),
              Text('Last copy from live: ${_when(s['lastSyncAt'])}${last != null ? ' · ${last['docs']} records' : ''}'),
              if (s['error'] != null) Text('${s['error']}', style: const TextStyle(color: Colors.red)),
            ],
            const SizedBox(height: 16),
            FilledButton.icon(
              style: FilledButton.styleFrom(backgroundColor: _orange),
              onPressed: _busy != null ? null : () => _run('sync'),
              icon: _busy == 'sync'
                  ? const SizedBox(width: 16, height: 16, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white))
                  : const Icon(Icons.sync),
              label: const Text('Sync from live'),
            ),
            const SizedBox(height: 8),
            OutlinedButton.icon(
              onPressed: _busy != null ? null : () => _run('clear'),
              icon: const Icon(Icons.delete_outline),
              label: const Text('Clear test data'),
            ),
            const SizedBox(height: 8),
            TextButton.icon(onPressed: () => confirmTestSwitch(context, false), icon: const Icon(Icons.undo), label: const Text('Go back to Live')),
            const SizedBox(height: 16),
            const Text('Held messages (not sent)', style: TextStyle(fontWeight: FontWeight.w600)),
            const SizedBox(height: 6),
            if (outbox.isEmpty) const Text('Nothing yet. E-mails and push notifications made in test mode are listed here instead of being sent.'),
            for (final o in outbox.cast<Map>())
              ListTile(
                dense: true,
                contentPadding: EdgeInsets.zero,
                leading: Icon(o['kind'] == 'email' ? Icons.mail_outline : Icons.notifications_none),
                title: Text('${(o['payload'] as Map?)?['title'] ?? (o['payload'] as Map?)?['subject'] ?? ''}'),
                subtitle: Text('to ${(o['payload'] as Map?)?['to'] ?? ''} · ${_when(o['at'])}'),
              ),
            const SizedBox(height: 12),
            const Text('Logins, other project panels, CEO agent and integration keys work only in Live mode.', style: TextStyle(fontSize: 12)),
          ],
        ),
      ),
    );
  }
}

/// Test database madhe ajun profile nahi — pahila sync.
class TestEmptyView extends StatefulWidget {
  const TestEmptyView({super.key});

  @override
  State<TestEmptyView> createState() => _TestEmptyViewState();
}

class _TestEmptyViewState extends State<TestEmptyView> {
  bool _busy = false;
  String? _msg;

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: Center(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              const Icon(Icons.storage_rounded, size: 48, color: _orange),
              const SizedBox(height: 12),
              const Text('Test database is empty', style: TextStyle(fontSize: 18, fontWeight: FontWeight.w600)),
              const SizedBox(height: 6),
              const Text('Copy live data into the test database to start. Live data is only read — nothing in live changes.', textAlign: TextAlign.center),
              if (_msg != null) ...[const SizedBox(height: 10), Text(_msg!, textAlign: TextAlign.center)],
              const SizedBox(height: 20),
              FilledButton.icon(
                style: FilledButton.styleFrom(backgroundColor: _orange),
                onPressed: _busy
                    ? null
                    : () async {
                        setState(() => (_busy = true, _msg = null));
                        try {
                          final m = await _sync();
                          setState(() => _msg = '$m. Open the app again to continue.');
                          await Future<void>.delayed(const Duration(seconds: 2));
                          await AppEnv.switchTo(true);
                        } catch (e) {
                          setState(() => (_busy = false, _msg = '$e'));
                        }
                      },
                icon: _busy
                    ? const SizedBox(width: 16, height: 16, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white))
                    : const Icon(Icons.sync),
                label: const Text('Sync from live'),
              ),
              TextButton(onPressed: () => AppEnv.switchTo(false), child: const Text('Back to live')),
            ],
          ),
        ),
      ),
    );
  }
}
