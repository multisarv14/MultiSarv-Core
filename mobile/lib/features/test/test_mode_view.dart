import 'package:flutter/material.dart';

import '../../app/theme.dart';
import '../../app/ui.dart';
import '../../core/backend.dart';
import '../../core/env.dart';
import '../../core/ist.dart';

/// Test mode — web `TestMode.tsx` sarkha: naranji patti, Test data screen, rikama test database.

const _orange = Color(0xFFEA580C);

/// Live ⇄ Test — animation sobat app aatach restart (`EnvTransitionHost`). `from` = tap chi jaga.
Future<void> switchTestMode(bool on, {Offset? from}) => AppEnv.switchTo(on, from: from);

/// Dashboard var (fakt super admin): Live | Test toggle — sarakta thumb sadhya mode var.
class TestModeToggle extends StatelessWidget {
  const TestModeToggle({super.key});

  static const _green = Color(0xFF059669);

  @override
  Widget build(BuildContext context) {
    final test = AppEnv.test;
    final scheme = Theme.of(context).colorScheme;
    Widget side(bool isTest) {
      final active = isTest == test;
      return Expanded(
        child: GestureDetector(
          behavior: HitTestBehavior.opaque,
          onTapUp: active ? null : (d) => switchTestMode(isTest, from: d.globalPosition),
          child: Semantics(
            button: true,
            selected: active,
            label: isTest ? 'Test mode' : 'Live mode',
            child: AnimatedDefaultTextStyle(
              duration: const Duration(milliseconds: 300),
              style: TextStyle(fontSize: 13.5, height: 1, fontWeight: FontWeight.w600, color: active ? Colors.white : scheme.onSurfaceVariant),
              child: Builder(
                builder: (context) => Center(
                  child: Row(
                    mainAxisSize: MainAxisSize.min,
                    crossAxisAlignment: CrossAxisAlignment.center,
                    children: [
                      Icon(isTest ? Icons.science_rounded : Icons.sensors_rounded, size: 16, color: DefaultTextStyle.of(context).style.color),
                      const SizedBox(width: 6),
                      Text(isTest ? 'Test' : 'Live', textHeightBehavior: const TextHeightBehavior(applyHeightToFirstAscent: false, applyHeightToLastDescent: false)),
                    ],
                  ),
                ),
              ),
            ),
          ),
        ),
      );
    }

    return Container(
      width: 184,
      height: Sp.touch,
      padding: const EdgeInsets.all(3),
      decoration: BoxDecoration(
        color: scheme.surfaceContainerHighest.withValues(alpha: .5),
        borderRadius: BorderRadius.circular(99),
        border: Border.all(color: scheme.outlineVariant),
      ),
      child: Stack(
        children: [
          AnimatedAlign(
            duration: const Duration(milliseconds: 300),
            curve: Curves.easeOutCubic,
            alignment: test ? Alignment.centerRight : Alignment.centerLeft,
            child: FractionallySizedBox(
              widthFactor: .5,
              heightFactor: 1,
              child: DecoratedBox(
                decoration: BoxDecoration(
                  color: test ? _orange : _green,
                  borderRadius: BorderRadius.circular(99),
                  boxShadow: [BoxShadow(color: (test ? _orange : _green).withValues(alpha: .35), blurRadius: 8, offset: const Offset(0, 2))],
                ),
              ),
            ),
          ),
          Row(children: [side(false), side(true)]),
        ],
      ),
    );
  }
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
              child: const SizedBox(
                height: 20,
                child: Row(
                  mainAxisAlignment: MainAxisAlignment.center,
                  children: [
                    Icon(Icons.science_outlined, size: 12, color: Colors.white),
                    SizedBox(width: 6),
                    Text(
                      'TEST MODE · tap for test data',
                      style: TextStyle(color: Colors.white, fontSize: 10.5, height: 1, fontWeight: FontWeight.w700, letterSpacing: .3),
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

/// Test database punha: live cha paya (admins, roles, projects, settings) + dummy data.
Future<String> _seed() async {
  final r = await callCore<Map<Object?, Object?>>('testSeed');
  final skipped = (r['errors'] as List?)?.length ?? 0;
  return 'Added ${r['records']} dummy records in ${r['seconds']}s${skipped > 0 ? ' · $skipped skipped' : ''}';
}

String _when(Object? iso) {
  if (iso is! String) return '—';
  return istDateTime(iso);
}

/// Status, Reset dummy data, Clear, ani na pathavlele (held) email / push.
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
    final ok = what == 'seed'
        ? await _ask('Reset test data to dummy data?', 'Everything in the test database is replaced with fresh dummy data. Live data is not touched.', 'Reset')
        : await _ask('Clear test data?', 'Removes test records. Admins, roles, projects and settings are kept. Live is not touched.', 'Clear');
    if (!ok) return;
    setState(() => _busy = what);
    try {
      if (what == 'seed') {
        _toast(await _seed());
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
    final last = s?['lastSeed'] as Map?;
    final outbox = (s?['outbox'] as List?) ?? const [];
    return Scaffold(
      appBar: subBar(context, 'Test data'),
      body: RefreshIndicator(
        onRefresh: _load,
        child: ListView(
          padding: const EdgeInsets.all(Sp.side),
          children: [
            Text(
              'The test database is separate from live. Changes here never reach live data, real phones or real e-mail inboxes.',
              style: Ty.body.copyWith(color: Wa.muted(context)),
            ),
            const SizedBox(height: Sp.lg),
            if (_error != null) ErrorCard(title: "Couldn't load test status", message: _error, onRetry: _load),
            if (s == null && _error == null) const LoadingState(),
            if (s != null) ...[
              Text('Status: ${s['status']}', style: Ty.title.copyWith(color: Wa.text(context))),
              const SizedBox(height: 2),
              Text('Dummy data loaded: ${_when(s['lastSeedAt'])}${last != null ? ' · ${last['records']} records' : ''}', style: Ty.caption.copyWith(color: Wa.muted(context))),
              if (s['error'] != null) ErrorCard(title: 'Test database error', message: '${s['error']}'),
            ],
            const SizedBox(height: Sp.lg),
            FilledButton.icon(
              style: FilledButton.styleFrom(backgroundColor: _orange),
              onPressed: _busy != null ? null : () => _run('seed'),
              icon: _busy == 'seed'
                  ? const SizedBox(width: 16, height: 16, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white))
                  : const Icon(Icons.restart_alt),
              label: const Text('Reset dummy data'),
            ),
            const SizedBox(height: 8),
            OutlinedButton.icon(
              onPressed: _busy != null ? null : () => _run('clear'),
              icon: const Icon(Icons.delete_outline),
              label: const Text('Clear test data'),
            ),
            const SizedBox(height: 8),
            TextButton.icon(onPressed: () => switchTestMode(false), icon: const Icon(Icons.undo), label: const Text('Go back to Live')),
            const SectionLabel('Held messages (not sent)'),
            if (outbox.isEmpty)
              Padding(
                padding: const EdgeInsets.symmetric(horizontal: Sp.side),
                child: Text('Nothing yet. E-mails and push notifications made in test mode are listed here instead of being sent.', style: Ty.body.copyWith(color: Wa.muted(context))),
              ),
            for (final o in outbox.cast<Map>())
              ListTile(
                contentPadding: EdgeInsets.zero,
                leading: Icon(o['kind'] == 'email' ? Icons.mail_outline : Icons.notifications_none),
                title: Text('${(o['payload'] as Map?)?['title'] ?? (o['payload'] as Map?)?['subject'] ?? ''}'),
                subtitle: Text('to ${(o['payload'] as Map?)?['to'] ?? ''} · ${_when(o['at'])}'),
              ),
            const SizedBox(height: Sp.md),
            Text('Logins, other project panels, Sarvi and integration keys work only in Live mode.', style: Ty.small.copyWith(color: Wa.muted(context))),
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
          padding: const EdgeInsets.all(Sp.side),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              const Icon(Icons.storage_rounded, size: 48, color: _orange),
              const SizedBox(height: Sp.md),
              Text('Test database is empty', style: Ty.screenTitle.copyWith(fontSize: 18, color: Wa.text(context))),
              const SizedBox(height: 6),
              Text('Load dummy tickets, chats, finance and corporate records to start testing. Nothing in live changes.', textAlign: TextAlign.center, style: Ty.body.copyWith(color: Wa.muted(context))),
              if (_msg != null) ...[const SizedBox(height: 10), Text(_msg!, textAlign: TextAlign.center, style: Ty.caption.copyWith(color: Wa.muted(context)))],
              const SizedBox(height: Sp.xl),
              FilledButton.icon(
                style: FilledButton.styleFrom(backgroundColor: _orange),
                onPressed: _busy
                    ? null
                    : () async {
                        setState(() => (_busy = true, _msg = null));
                        try {
                          final m = await _seed();
                          setState(() => _msg = m);
                          await Future<void>.delayed(const Duration(milliseconds: 800));
                          await switchTestMode(true);
                        } catch (e) {
                          setState(() => (_busy = false, _msg = '$e'));
                        }
                      },
                icon: _busy
                    ? const SizedBox(width: 16, height: 16, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white))
                    : const Icon(Icons.auto_awesome),
                label: const Text('Load dummy data'),
              ),
              TextButton(onPressed: () => switchTestMode(false), child: const Text('Back to live')),
            ],
          ),
        ),
      ),
    );
  }
}
