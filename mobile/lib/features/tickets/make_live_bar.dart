import 'package:flutter/material.dart';

import '../../app/locator.dart';
import '../../app/theme.dart';
import '../../app/ui.dart';
import '../../core/backend.dart';
import '../../data/ticket_repository.dart';
import '../../services/session_service.dart';
import '../conversation/widgets/avatar.dart';
import 'raise_ticket_view.dart';

/// One-line hint under each status option (same words as the web menu).
String _hint(TicketStatus s) => switch (s) {
  TicketStatus.open => 'Not started yet.',
  TicketStatus.inProcess => 'Being worked on. Sarvi starts by itself.',
  TicketStatus.uat => 'A preview exists and is being tested.',
  TicketStatus.readyForApproval => 'Waiting for the owner to look and approve.',
  TicketStatus.approved => 'Approved, waiting for Make Live.',
  TicketStatus.live => 'Released. Status is now read-only.',
  TicketStatus.closed => 'Finished. No more changes.',
  TicketStatus.hold => 'Paused. Work is kept. Pick a reason.',
};

/// DEV-000252: every action of a ticket — ONE main button for its status (Review = Approve, Approved = Make Live,
/// Hold = Resume, others = none) and a ⋮ menu for the rest (Back to work, Discard, Assign, status moves). Make Live is
/// never shown disabled; the APK is decided and released by the server with it. Same rules and wording as the web
/// `MakeLiveBar`; the server checks who may do it.
class MakeLiveBar extends StatefulWidget {
  const MakeLiveBar({super.key, required this.ticket, this.extra = const []});
  final Ticket ticket;

  /// More ⋮ entries from the screen (the Sarvi chat's Retry deploy / Discard).
  final List<({String label, VoidCallback? run})> extra;

  @override
  State<MakeLiveBar> createState() => _MakeLiveBarState();
}

class _MakeLiveBarState extends State<MakeLiveBar> {
  final _repo = locator<TicketRepository>();
  bool _busy = false;

  Future<void> _run(Future<void> Function() job, [String? done]) async {
    setState(() => _busy = true);
    final messenger = ScaffoldMessenger.of(context);
    try {
      await job();
      if (done != null) messenger.showSnackBar(SnackBar(content: Text(done)));
    } catch (e) {
      messenger.showSnackBar(SnackBar(content: Text(errorText(e))));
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
      final steps = await _repo.makeLive(t.id);
      if (steps.isEmpty || !mounted) return;
      final go = await _confirm('Manual steps', 'Do these first, then confirm:\n\n${steps.map((s) => '• $s').join('\n')}', 'Done — Make Live');
      if (go) await _repo.makeLive(t.id, confirmSteps: true);
    });
  }

  /// DEV-000220 / 221: Review or Approve on a Sarvi ticket with no preview / code change yet asks first.
  Future<void> _move(TicketStatus to, {HoldReason? reason, bool cancel = false}) async {
    final t = widget.ticket;
    final noPreview = (to == TicketStatus.readyForApproval || to == TicketStatus.approved) && t.assignedTo?.uid == 'ceo-agent' && t.previewUrl == null;
    if (noPreview &&
        !await _confirm(
          'No code changes yet',
          'Sarvi has not made a change or posted a preview for ${t.id}. ${to == TicketStatus.approved ? 'Approve' : 'Move it to Review'} anyway?',
          to == TicketStatus.approved ? 'Approve anyway' : 'Move to Review',
        )) {
      return;
    }
    final sarviHold = to == TicketStatus.hold && t.assignedTo?.uid == 'ceo-agent';
    await _run(
      () => _repo.setStatus(t.id, to, holdReason: reason, cancel: cancel, confirmNoChanges: noPreview),
      sarviHold ? "On Hold. Sarvi's work is kept (branch and preview stay)." : 'Moved to ${ticketStatusText(to.name, reason)}',
    );
  }

  /// Resume does not answer Sarvi's yes / no question, so a waiting ticket asks first.
  Future<void> _resume() async {
    final t = widget.ticket;
    if (t.holdReason == HoldReason.waitingYou && t.sarviAsk != null) {
      final ok = await _confirm('Resume ${t.id}?', 'Sarvi asked you a question. Resume does not answer it with yes — to answer, reply on the ticket.', 'Resume');
      if (!ok || !mounted) return;
    }
    await _move(TicketStatus.inProcess);
  }

  Future<void> _close() async {
    final t = widget.ticket;
    if (!await _confirm('Close ${t.id}?', 'Closing is final. No more changes.', 'Close ticket') || !mounted) return;
    await _move(TicketStatus.closed);
  }

  Future<void> _cancelTicket() async {
    final t = widget.ticket;
    if (!await _confirm('Cancel ${t.id}?', 'Closes it without going Live.', 'Cancel ticket') || !mounted) return;
    await _move(TicketStatus.closed, cancel: true);
  }

  Future<void> _hold() async {
    final r = await showModalBottomSheet<HoldReason>(
      context: context,
      builder: (ctx) => SafeArea(
        child: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              const SheetHeader('Hold: reason'),
              for (final r in HoldReason.values) SheetOption(icon: Icons.circle, label: r.label, onTap: () => Navigator.pop(ctx, r)),
              const SizedBox(height: Sp.sm),
            ],
          ),
        ),
      ),
    );
    if (r != null && mounted) await _move(TicketStatus.hold, reason: r);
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

  /// Discard deletes Sarvi's branch — separate from Hold, with its own confirmation.
  Future<void> _discard() async {
    final t = widget.ticket;
    final ok = await _confirm(
      "Discard Sarvi's work on ${t.id}?",
      "This deletes Sarvi's branch and all its changes. It cannot be undone. Use Hold instead to pause and keep the work.",
      'Discard work',
    );
    if (ok && mounted) await _run(() => _repo.discardWork(t.id), "Discarded Sarvi's work");
  }

  Future<void> _assign() async {
    final t = widget.ticket;
    final list = _repo.assignees(t.kind, t.projectId);
    final picked = await showModalBottomSheet<({Person? p})>(
      context: context,
      isScrollControlled: true,
      builder: (ctx) => SafeArea(
        child: ConstrainedBox(
          constraints: BoxConstraints(maxHeight: MediaQuery.sizeOf(ctx).height * .7),
          child: FutureBuilder<List<Person>>(
            future: list,
            builder: (ctx, snap) {
              if (snap.hasError) return ErrorCard(title: "Couldn't load people", message: errorText(snap.error!));
              if (!snap.hasData) return const LoadingState();
              return ListView(
                shrinkWrap: true,
                children: [
                  const SheetHeader('Assign to'),
                  if (t.assignedTo?.uid == 'ceo-agent')
                    Padding(
                      padding: const EdgeInsets.symmetric(horizontal: Sp.lg),
                      child: Text(
                        'Sarvi stops, but its branch and preview are kept. Use Discard on the ticket to delete the work.',
                        style: Ty.small.copyWith(color: Wa.muted(ctx)),
                      ),
                    ),
                  SheetOption(icon: Icons.person_off_outlined, label: 'Unassigned', onTap: () => Navigator.pop(ctx, (p: null))),
                  for (final p in snap.data!)
                    ListTile(
                      leading: Avatar(name: p.label, seed: p.uid, radius: 22),
                      title: Text(p.label, style: Ty.title.copyWith(fontWeight: FontWeight.w500, color: Wa.text(ctx))),
                      subtitle: Text(p.email, style: Ty.caption.copyWith(color: Wa.muted(ctx))),
                      trailing: p.uid == t.assignedTo?.uid ? const Icon(Icons.check_rounded, color: Wa.accent) : null,
                      onTap: () => Navigator.pop(ctx, (p: p)),
                    ),
                ],
              );
            },
          ),
        ),
      ),
    );
    if (picked == null || picked.p?.uid == t.assignedTo?.uid || !mounted) return;
    await _run(() => _repo.assign(t.id, picked.p?.uid), picked.p == null ? 'Unassigned' : 'Assigned to ${picked.p!.label}');
  }

  Future<void> _followUp() async {
    final t = widget.ticket;
    final id = await Navigator.of(context).push<String>(MaterialPageRoute(builder: (_) => RaiseTicketView(kind: t.kind, followUpOf: t)));
    if (id != null && mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('Raised $id')));
  }

  @override
  Widget build(BuildContext context) {
    final t = widget.ticket;
    final me = locator<SessionService>().me;
    // DEV-000231: Sarvi's work goes live (Approve, Make Live, APK) only by Master; the rest needs Sarvi access.
    final canLive = t.sarviWork ? me.master : me.superAdmin;
    final canBack = t.sarviWork ? me.sarvi : me.superAdmin;
    final rightsApprove = !t.sarviWork || me.master;
    final canMove = me.can(t.kind.module, 'status') && (!t.sarviWork || me.sarvi);
    final sarviTicket = t.assignedTo?.uid == 'ceo-agent';
    final approved = t.status == TicketStatus.approved;
    final running = approved && t.makeLiveRunning;
    final review = t.status == TicketStatus.readyForApproval;
    final small = Ty.caption.copyWith(fontWeight: FontWeight.w600);
    // Queue order: only the lowest deploy number may go live now (no number known = no gate).
    final low = TicketRepository.nextDeployPos(t.projectId);
    final turn = t.queuePos == null || low == null || t.queuePos! <= low;
    final green = FilledButton.styleFrom(visualDensity: VisualDensity.compact, backgroundColor: TicketPick.live.color, foregroundColor: Colors.white);

    Widget? main;
    if (review && canLive) {
      main = FilledButton(style: green, onPressed: _busy ? null : () => _move(TicketStatus.approved), child: const Text('Approve'));
    } else if (approved && canLive) {
      main = running || !turn
          ? Text(running ? 'Make Live is running…' : 'Deploy #$low goes first', style: small.copyWith(color: Wa.muted(context)))
          : FilledButton(style: green, onPressed: _busy ? null : _makeLive, child: const Text('Make Live'));
    } else if (t.status == TicketStatus.hold && canMove) {
      main = FilledButton(style: FilledButton.styleFrom(visualDensity: VisualDensity.compact), onPressed: _busy ? null : _resume, child: const Text('Resume'));
    }

    final backToWork = canBack && !running && (review || approved);
    final items = <({String label, VoidCallback? run})>[
      ...widget.extra,
      if (backToWork) (label: 'Back to work', run: _sendBack),
      if (me.can(t.kind.module, 'assign') && (!sarviTicket || me.sarvi)) (label: t.assignedTo == null ? 'Assign' : 'Reassign', run: _assign),
      // Discard deletes Sarvi's branch — only where Sarvi has work to delete (review or Hold).
      if (canMove && sarviTicket && !running && const {TicketStatus.uat, TicketStatus.readyForApproval, TicketStatus.approved, TicketStatus.hold}.contains(t.status))
        (label: 'Discard work', run: _discard),
      if (t.readOnly && me.can(t.kind.module, 'raise')) (label: 'Follow-up ticket', run: _followUp),
      // DEV-000225: while a build is queued or running there is no Build APK entry, only "APK building...".
      if (canLive && t.readOnly && t.releaseApk == 'pending' && t.ceoTaskId != null)
        (label: t.apkInBuild ? 'APK building...' : 'Build APK', run: t.apkInBuild ? null : () => _run(() => _repo.buildApk(t.ceoTaskId!))),
      if (canMove)
        for (final s in t.status.next)
          // Not repeated: the main button (Approve, Resume) and Back to work do these.
          if (!(s == TicketStatus.approved && review) &&
              !(s == TicketStatus.inProcess && (t.status == TicketStatus.hold || backToWork)) &&
              (rightsApprove || !const {TicketStatus.approved, TicketStatus.live, TicketStatus.closed}.contains(s)))
            (
              label: 'Move to ${s.label}\n${_hint(s)}',
              run: s == TicketStatus.hold ? _hold : (s == TicketStatus.closed ? _close : () => _move(s)),
            ),
      // Closed without Live — the owner's own choice, kept apart from the normal flow.
      if (canMove && me.superAdmin && t.status != TicketStatus.closed && t.status != TicketStatus.live) (label: 'Cancel ticket', run: _cancelTicket),
    ];

    final error = approved && !running ? t.makeLiveError : null;
    if (main == null && items.isEmpty && !t.apkLater && error == null) return const SizedBox.shrink();
    return Padding(
      padding: const EdgeInsets.only(top: 4),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          if (t.apkLater) Text('APK later', style: small.copyWith(color: Colors.amber.shade800)),
          if (error != null) Text(error, maxLines: 3, overflow: TextOverflow.ellipsis, style: Ty.caption.copyWith(color: Colors.red.shade600)),
          if (main != null || items.isNotEmpty)
            // DEV-000227: always one row; a long label or a large font shrinks to fit instead of clipping.
            Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                if (main != null) Flexible(child: FittedBox(fit: BoxFit.scaleDown, alignment: Alignment.centerLeft, child: main)),
                if (items.isNotEmpty)
                  PopupMenuButton<VoidCallback>(
                    tooltip: 'More actions',
                    icon: const Icon(Icons.more_vert_rounded),
                    enabled: !_busy,
                    onSelected: (run) => run(),
                    itemBuilder: (_) => [
                      for (final it in items) PopupMenuItem<VoidCallback>(value: it.run, enabled: it.run != null, child: Text(it.label)),
                    ],
                  ),
              ],
            ),
        ],
      ),
    );
  }
}
