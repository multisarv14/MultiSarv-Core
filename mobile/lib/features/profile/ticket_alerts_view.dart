import 'package:flutter/material.dart';

import '../../app/theme.dart';
import '../../app/ui.dart';
import '../../core/backend.dart';

/// DEV-000226: which ticket events notify the owner (bell + phone push). Default all on.
/// Keys match `core/functions/src/ownerAlerts.ts` and the web Settings → General card.
const ticketAlertEvents = <(String, String, String)>[
  ('ready', 'Ready for Approval', 'A ticket is ready for your review, with what changed.'),
  ('live', 'Live', 'A ticket or its web release went live.'),
  ('apk', 'APK ready / failed', 'The APK build finished, or failed (with the reason).'),
  ('closed', 'Closed', 'A ticket was closed.'),
  ('blocked', 'Hold / blocked', 'A ticket is on Hold, Sarvi is stuck, or Make Live stopped (with the reason).'),
];

class TicketAlertsView extends StatefulWidget {
  const TicketAlertsView({super.key});

  @override
  State<TicketAlertsView> createState() => _TicketAlertsViewState();
}

class _TicketAlertsViewState extends State<TicketAlertsView> {
  Map<String, bool>? _prefs;
  String? _error;
  final _saving = <String>{};

  @override
  void initState() {
    super.initState();
    _load();
  }

  Map<String, bool> _parse(Object? r) {
    final p = (r as Map?)?['prefs'] as Map? ?? const {};
    return {for (final e in ticketAlertEvents) e.$1: p[e.$1] != false};
  }

  Future<void> _load() async {
    try {
      final r = await callCore<Map<Object?, Object?>>('getTicketAlerts');
      if (mounted) setState(() => _prefs = _parse(r));
    } catch (e) {
      if (mounted) setState(() => _error = 'Could not load the alert settings. Pull back and try again.');
    }
  }

  Future<void> _set(String event, bool on) async {
    final before = _prefs!;
    setState(() {
      _prefs = {...before, event: on};
      _saving.add(event);
    });
    try {
      final r = await callCore<Map<Object?, Object?>>('setTicketAlerts', {'event': event, 'on': on});
      if (mounted) setState(() => _prefs = _parse(r));
    } catch (e) {
      if (!mounted) return;
      setState(() => _prefs = before);
      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Could not save. Try again.')));
    } finally {
      if (mounted) setState(() => _saving.remove(event));
    }
  }

  @override
  Widget build(BuildContext context) {
    final prefs = _prefs;
    return Scaffold(
      appBar: subBar(context, 'Ticket alerts'),
      body: prefs == null
          ? Center(
              child: _error == null
                  ? const CircularProgressIndicator()
                  : Padding(padding: const EdgeInsets.all(Sp.side), child: Text(_error!, textAlign: TextAlign.center)),
            )
          : ListView(
              children: [
                Padding(
                  padding: const EdgeInsets.fromLTRB(Sp.side, Sp.md, Sp.side, Sp.sm),
                  child: Text('Notify me in the bell and on this phone when a ticket reaches one of these.', style: Ty.caption.copyWith(color: Wa.muted(context))),
                ),
                for (final e in ticketAlertEvents)
                  SwitchListTile(
                    title: Text(e.$2, style: Ty.title.copyWith(fontWeight: FontWeight.w500)),
                    subtitle: Text(e.$3, style: Ty.caption.copyWith(color: Wa.muted(context))),
                    value: prefs[e.$1] ?? true,
                    onChanged: _saving.contains(e.$1) ? null : (v) => _set(e.$1, v),
                  ),
              ],
            ),
    );
  }
}
