import 'package:flutter/material.dart';

import '../../app/locator.dart';
import '../../app/theme.dart';
import '../../core/backend.dart';
import '../../data/ticket_repository.dart';
import '../../services/session_service.dart';

/// Actions of a Pending ticket (Ready for Approval / Approved): Make Live and Back to work, with the APK choice next to
/// Make Live. A Live ticket whose APK is still to build gets a small Build APK button. Same wording as the web
/// `MakeLiveBar`. Only super admins see the buttons (the server checks too).
class MakeLiveBar extends StatefulWidget {
  const MakeLiveBar({super.key, required this.ticket});
  final Ticket ticket;

  @override
  State<MakeLiveBar> createState() => _MakeLiveBarState();
}

class _MakeLiveBarState extends State<MakeLiveBar> {
  final _repo = locator<TicketRepository>();
  String _apk = 'later';
  bool _busy = false;

  static const _apkLabels = {'none': 'Not needed', 'now': 'Build now', 'later': 'Next APK'};

  Future<void> _run(Future<void> Function() job) async {
    setState(() => _busy = true);
    try {
      await job();
    } catch (e) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(errorText(e))));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<bool> _confirm(String title, String body, String yes) async =>
      await showDialog<bool>(
        context: context,
        builder: (ctx) => AlertDialog(
          title: Text(title),
          content: SingleChildScrollView(child: Text(body)),
          actions: [
            TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Cancel')),
            FilledButton(onPressed: () => Navigator.pop(ctx, true), child: Text(yes)),
          ],
        ),
      ) ??
      false;

  Future<void> _makeLive() async {
    final t = widget.ticket;
    final ok = await _confirm(
      'Are you sure?',
      'Make Live runs the whole release in queue order: merge, checks, backend deploy, web deploy and the live page check. If a step fails, the ticket stays Pending.',
      'Make Live',
    );
    if (!ok || !mounted) return;
    await _run(() async {
      final steps = await _repo.makeLive(t.id, _apk);
      if (steps.isEmpty || !mounted) return;
      final go = await _confirm('Manual steps', 'Do these first, then confirm:\n\n${steps.map((s) => '• $s').join('\n')}', 'Done — Make Live');
      if (go) await _repo.makeLive(t.id, _apk, confirmSteps: true);
    });
  }

  /// The existing approval (ticket status Ready for Approval → Approved), same call as the ticket page.
  /// DEV-000221: a Sarvi ticket with no preview / code change yet shows the "No code changes yet" warning first.
  Future<void> _approve() async {
    final t = widget.ticket;
    final noPreview = t.assignedTo?.uid == 'ceo-agent' && t.previewUrl == null;
    if (noPreview && !await _confirm('No code changes yet', 'Sarvi has not made a change or posted a preview for ${t.id}. Approve anyway?', 'Approve anyway')) return;
    await _run(() => _repo.setStatus(t.id, TicketStatus.approved, confirmNoChanges: noPreview));
  }

  Future<void> _sendBack() async {
    final c = TextEditingController();
    final text = await showDialog<String>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, set) => AlertDialog(
          title: const Text('Back to work'),
          content: TextField(controller: c, autofocus: true, minLines: 3, maxLines: 6, onChanged: (_) => set(() {}), decoration: const InputDecoration(hintText: 'What should change?')),
          actions: [
            TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
            FilledButton(onPressed: c.text.trim().length >= 3 ? () => Navigator.pop(ctx, c.text.trim()) : null, child: const Text('Back to work')),
          ],
        ),
      ),
    );
    c.dispose();
    if (text == null || !mounted) return;
    await _run(() => _repo.sendBack(widget.ticket.id, text));
  }

  @override
  Widget build(BuildContext context) {
    final t = widget.ticket;
    // DEV-000231: Sarvi's work goes live (Approve, Make Live, APK) only by Master; Back to work needs Sarvi access.
    final me = locator<SessionService>().me;
    final admin = t.sarviWork ? me.master : me.superAdmin;
    final canBack = t.sarviWork ? me.sarvi : me.superAdmin;
    final pending = t.status == TicketStatus.readyForApproval || t.status == TicketStatus.approved;
    final buildApk = t.status == TicketStatus.live && t.releaseApk == 'pending' && t.ceoTaskId != null;
    if (!t.apkLater && !(pending && (t.makeLiveRunning || t.makeLiveError != null || admin || canBack)) && !(admin && buildApk)) return const SizedBox.shrink();
    final small = Ty.caption.copyWith(fontWeight: FontWeight.w600);
    // Queue order: only the lowest deploy number may go live now (no number known = no gate).
    final low = TicketRepository.nextDeployPos(t.projectId);
    final turn = t.queuePos == null || low == null || t.queuePos! <= low;
    return Padding(
      padding: const EdgeInsets.only(top: 4),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          if (t.apkLater) Text('APK later', style: small.copyWith(color: Colors.amber.shade800)),
          if (pending && t.makeLiveRunning) Text('Make Live is running…', style: small.copyWith(color: Colors.blue)),
          if (pending && t.makeLiveError != null)
            Text(t.makeLiveError!, maxLines: 3, overflow: TextOverflow.ellipsis, style: Ty.caption.copyWith(color: Colors.red.shade600)),
          if ((admin || canBack) && pending && !t.makeLiveRunning)
            // DEV-000227: always one row — on a narrow phone or with large text it scales down instead of wrapping.
            FittedBox(
              fit: BoxFit.scaleDown,
              alignment: Alignment.centerLeft,
              child: Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  if (admin && t.status == TicketStatus.readyForApproval) ...[
                    FilledButton(
                      style: FilledButton.styleFrom(visualDensity: VisualDensity.compact, backgroundColor: Colors.amber.shade700),
                      onPressed: _busy ? null : _approve,
                      child: const Text('Approve'),
                    ),
                    const SizedBox(width: Sp.sm),
                  ],
                  if (admin) ...[
                  Tooltip(
                    message: t.status != TicketStatus.approved ? 'Approve first' : !turn ? 'Deploy #$low goes first' : 'Make Live',
                    child: FilledButton(
                      style: FilledButton.styleFrom(visualDensity: VisualDensity.compact, backgroundColor: TicketPick.live.color),
                      onPressed: _busy || t.status != TicketStatus.approved || !turn ? null : _makeLive,
                      child: const Text('Make Live'),
                    ),
                  ),
                  const SizedBox(width: Sp.sm),
                  DropdownButton<String>(
                    value: _apk,
                    isDense: true,
                    underline: const SizedBox.shrink(),
                    style: Ty.caption.copyWith(color: Wa.text(context)),
                    items: [for (final e in _apkLabels.entries) DropdownMenuItem(value: e.key, child: Text(e.key == 'later' ? e.value : 'APK: ${e.value}'))],
                    onChanged: _busy ? null : (v) => setState(() => _apk = v ?? 'later'),
                  ),
                  const SizedBox(width: Sp.sm),
                  ],
                  if (canBack)
                    OutlinedButton.icon(
                      style: OutlinedButton.styleFrom(visualDensity: VisualDensity.compact),
                      icon: const Icon(Icons.undo, size: 16),
                      label: const Text('Back to work'),
                      onPressed: _busy ? null : _sendBack,
                    ),
                ],
              ),
            ),
          if (admin && buildApk && t.apkInBuild) Text('APK building...', style: small.copyWith(color: Colors.amber.shade800)),
          if (admin && buildApk && !t.apkInBuild)
            Align(
              alignment: Alignment.centerLeft,
              child: OutlinedButton(
                style: OutlinedButton.styleFrom(visualDensity: VisualDensity.compact),
                onPressed: _busy ? null : () => _run(() => _repo.buildApk(t.ceoTaskId!)),
                child: const Text('Build APK'),
              ),
            ),
        ],
      ),
    );
  }
}
