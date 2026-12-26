import 'dart:async';

import 'package:firebase_storage/firebase_storage.dart';
import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../app/locator.dart';
import '../../app/theme.dart';
import '../../app/ui.dart';
import '../../core/backend.dart';
import '../../core/ist.dart';
import '../../data/ticket_repository.dart';
import '../../services/push_service.dart';
import '../../services/session_service.dart';
import '../conversation/widgets/avatar.dart';
import 'make_live_bar.dart';
import 'raise_ticket_view.dart';
import 'tickets_view.dart';

/// Ek ticket (web TicketDetail) — mahiti, status badal, assign, comments / updates.
class TicketDetailView extends StatefulWidget {
  const TicketDetailView({super.key, required this.id});
  final String id;

  @override
  State<TicketDetailView> createState() => _TicketDetailViewState();
}

class _TicketDetailViewState extends State<TicketDetailView> {
  final _repo = locator<TicketRepository>();
  final _push = locator<PushService>();
  final Me _me = locator<SessionService>().me;

  // DEV-000231: on Sarvi's ticket actions need Sarvi access, Approve / Close need Master (the server checks the same).
  bool _canMove(Ticket t) => _me.can(t.kind.module, 'status') && (!t.sarviWork || _me.sarvi);
  bool _canApprove(Ticket t) => !t.sarviWork || _me.master;
  bool _canAssign(Ticket t) => _me.can(t.kind.module, 'assign') && (t.assignedTo?.uid != 'ceo-agent' || _me.sarvi);
  final _comment = TextEditingController();
  final _commentFocus = FocusNode();
  final _scroll = ScrollController();

  late final StreamSubscription<Ticket?> _tSub;
  late final StreamSubscription<List<TicketComment>> _cSub;
  Ticket? _t;
  bool _missing = false;
  String? _error;
  List<TicketComment> _comments = const [];
  StreamSubscription<List<TicketComment>>? _chatSub;
  List<TicketComment> _chat = const [];
  String? _project;
  bool _busy = false;
  bool _sending = false;

  @override
  void initState() {
    super.initState();
    _push.openTicketId = widget.id;
    _tSub = _repo
        .ticket(widget.id)
        .listen(
          (t) {
            if (!mounted) return;
            setState(() {
              _t = t;
              _missing = t == null;
            });
            if (t != null && t.sarviChat && _me.master) {
              _chatSub ??= _repo.chat(widget.id).listen((c) {
                if (mounted) setState(() => _chat = c);
              }, onError: (Object _) {});
            }
            if (t != null && _project == null) {
              _repo.projects().then((p) {
                final name = p.where((x) => x.id == t.projectId).firstOrNull?.name;
                if (mounted) setState(() => _project = name ?? t.projectId);
              });
            }
          },
          onError: (Object e) {
            if (mounted) setState(() => _error = errorText(e));
          },
        );
    _cSub = _repo.comments(widget.id).listen((c) {
      if (mounted) setState(() => _comments = c);
    }, onError: (Object _) {});
  }

  @override
  void dispose() {
    if (_push.openTicketId == widget.id) _push.openTicketId = null;
    _tSub.cancel();
    _cSub.cancel();
    _chatSub?.cancel();
    _comment.dispose();
    _commentFocus.dispose();
    _scroll.dispose();
    super.dispose();
  }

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

  /// One-line hint under each status option (same words as the web menu).
  static String _hint(TicketStatus s) => switch (s) {
    TicketStatus.open => 'Not started yet.',
    TicketStatus.inProcess => 'Being worked on. Sarvi starts by itself.',
    TicketStatus.uat => 'A preview exists and is being tested.',
    TicketStatus.readyForApproval => 'Waiting for the owner to look and approve.',
    TicketStatus.approved => 'Approved, waiting for Make Live.',
    TicketStatus.live => 'Released. Status is now read-only.',
    TicketStatus.closed => 'Finished. No more changes.',
    TicketStatus.hold => 'Paused. Work is kept. Pick a reason.',
  };

  Future<void> _followUp() async {
    final t = _t!;
    final id = await Navigator.of(context).push<String>(MaterialPageRoute(builder: (_) => RaiseTicketView(kind: t.kind, followUpOf: t)));
    if (id != null && mounted) {
      await Navigator.of(context).push(MaterialPageRoute(builder: (_) => TicketDetailView(id: id)));
    }
  }

  Future<void> _startSarvi() => _run(() => _repo.startSarvi(_t!.id), 'Sarvi started');

  Future<void> _changeStatus() async {
    final t = _t!;
    // Hold is offered once per reason ("Hold - Fix Error"); super admins can also Cancel (close without Live).
    final canCancel = _me.superAdmin && t.status != TicketStatus.closed && t.status != TicketStatus.live;
    final pick = await showModalBottomSheet<({TicketStatus to, HoldReason? reason, bool cancel})>(
      context: context,
      builder: (ctx) => SafeArea(
        child: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const SheetHeader('Move to'),
              // DEV-000220: only the allowed next statuses, one word each, each once, with a one-line hint. Hold is one
              // row; its reason is picked next.
              // DEV-000231: on Sarvi's ticket, Approved / Live / Closed are Master only.
              for (final s in t.status.next.where((s) => !t.sarviWork || _me.master || !const {TicketStatus.approved, TicketStatus.live, TicketStatus.closed}.contains(s)))
                SheetOption(
                  icon: Icons.circle,
                  label: s.label,
                  subtitle: _hint(s),
                  onTap: () async {
                    if (s != TicketStatus.hold) return Navigator.pop(ctx, (to: s, reason: null, cancel: false));
                    final r = await showModalBottomSheet<HoldReason>(
                      context: ctx,
                      builder: (c2) => SafeArea(
                        child: Column(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            const SheetHeader('Hold: reason'),
                            for (final r in HoldReason.values) SheetOption(icon: Icons.circle, label: r.label, onTap: () => Navigator.pop(c2, r)),
                            const SizedBox(height: Sp.sm),
                          ],
                        ),
                      ),
                    );
                    if (r != null && ctx.mounted) Navigator.pop(ctx, (to: s, reason: r, cancel: false));
                  },
                ),
              if (canCancel)
                SheetOption(
                  icon: Icons.cancel_outlined,
                  label: 'Cancel ticket',
                  subtitle: 'Closes it without going Live',
                  danger: true,
                  onTap: () => Navigator.pop(ctx, (to: TicketStatus.closed, reason: null, cancel: true)),
                ),
              const SizedBox(height: Sp.sm),
            ],
          ),
        ),
      ),
    );
    if (pick == null) return;
    final to = pick.to;
    final sarviHold = to == TicketStatus.hold && t.assignedTo?.uid == 'ceo-agent';
    // DEV-000220: Review by hand while Sarvi has made no change / posted no preview needs a confirm.
    var confirmNoChanges = false;
    if ((to == TicketStatus.readyForApproval || to == TicketStatus.approved) && t.assignedTo?.uid == 'ceo-agent' && t.previewUrl == null) {
      if (!mounted) return;
      final ok = await showDialog<bool>(
        context: context,
        builder: (ctx) => AlertDialog(
          title: const Text('No code changes yet'),
          content: Text('Sarvi has not made a change or posted a preview for ${t.id}. ${to == TicketStatus.approved ? 'Approve' : 'Move it to Review'} anyway?'),
          actions: [
            TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Cancel')),
            TextButton(onPressed: () => Navigator.pop(ctx, true), child: Text(to == TicketStatus.approved ? 'Approve anyway' : 'Move to Review')),
          ],
        ),
      );
      if (ok != true) return;
      confirmNoChanges = true;
    }
    await _run(
      () => _repo.setStatus(t.id, to, holdReason: pick.reason, cancel: pick.cancel, confirmNoChanges: confirmNoChanges),
      sarviHold ? "On Hold. Sarvi's work is kept (branch and preview stay)." : 'Moved to ${ticketStatusText(to.name, pick.reason)}',
    );
  }

  /// Ready for Approval / UAT - Testing → Approved (the owner's approval) or back to In Process (changes requested).
  Future<void> _review(bool approve) async {
    final t = _t!;
    // DEV-000221: Approve with no preview / code change yet shows the same "No code changes yet" warning as Review.
    final noPreview = approve && t.assignedTo?.uid == 'ceo-agent' && t.previewUrl == null;
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(noPreview ? 'No code changes yet' : (approve ? 'Approve ${t.id}?' : 'Request changes on ${t.id}?')),
        content: Text(
          noPreview
              ? 'Sarvi has not made a change or posted a preview for ${t.id}. Approve anyway?'
              : approve
              ? "Approved tickets are deployed by the project's Deploy approved button. The ticket becomes Live after the release and can then be closed."
              : 'The ticket goes back to In Process with your comment. Add the comment first so Sarvi or the developer knows what to change.',
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Cancel')),
          TextButton(onPressed: () => Navigator.pop(ctx, true), child: Text(noPreview ? 'Approve anyway' : (approve ? 'Approve' : 'Request changes'))),
        ],
      ),
    );
    if (ok != true) return;
    final to = approve ? TicketStatus.approved : TicketStatus.inProcess;
    await _run(() => _repo.setStatus(t.id, to, confirmNoChanges: noPreview), approve ? 'Approved' : 'Changes requested');
  }

  /// Discard deletes Sarvi's branch — separate from Hold, with its own confirmation.
  Future<void> _discard() async {
    final t = _t!;
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text("Discard Sarvi's work on ${t.id}?"),
        content: const Text("This deletes Sarvi's branch and all its changes. It cannot be undone. Use Hold instead to pause and keep the work."),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Cancel')),
          TextButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('Discard work')),
        ],
      ),
    );
    if (ok == true) await _run(() => _repo.discardWork(t.id), "Discarded Sarvi's work");
  }

  Future<void> _assign() async {
    final t = _t!;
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
    if (picked == null || picked.p?.uid == t.assignedTo?.uid) return;
    await _run(() => _repo.assign(t.id, picked.p?.uid), picked.p == null ? 'Unassigned' : 'Assigned to ${picked.p!.label}');
  }

  Future<void> _send() async {
    final text = _comment.text.trim();
    if (text.isEmpty || _sending) return;
    setState(() => _sending = true);
    try {
      await _repo.comment(widget.id, text);
      _comment.clear();
      await Future<void>.delayed(const Duration(milliseconds: 150));
      if (_scroll.hasClients) _scroll.animateTo(_scroll.position.maxScrollExtent, duration: const Duration(milliseconds: 300), curve: Curves.easeOut);
    } catch (e) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(errorText(e))));
    } finally {
      if (mounted) setState(() => _sending = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final t = _t;
    return Scaffold(
      backgroundColor: Wa.bg(context),
      appBar: subBar(context, widget.id),
      body: t == null
          ? (_missing || _error != null
                ? EmptyState(icon: Icons.error_outline_rounded, title: _error == null ? 'Ticket not found' : "Couldn't load ticket", body: _error)
                : const LoadingState())
          : Column(
              children: [
                if (_busy) const LinearProgressIndicator(minHeight: 2),
                Expanded(
                  child: ListView(
                    controller: _scroll,
                    padding: const EdgeInsets.fromLTRB(Sp.side, Sp.sm, Sp.side, Sp.lg),
                    children: [
                      // Wrap, not Row: at 320 dp / large font the pill, priority and kind drop to a second line instead of overflowing.
                      Wrap(
                        spacing: Sp.md,
                        runSpacing: Sp.xs,
                        crossAxisAlignment: WrapCrossAlignment.center,
                        children: [
                          StatusPill(t.status, cancelled: t.cancelled, releaseWeb: t.releaseWeb, releaseApk: t.releaseApk, apkBuildState: t.apkBuildState, apkBuildAt: t.apkBuildAt, apkBuildReason: t.apkBuildReason, limitWait: t.limitWait, holdReason: t.holdReason, queuePos: t.queuePos, queueRunning: t.queueRunning, hasTask: t.ceoTaskId != null, apkChoice: t.apkChoice, apkLater: t.apkLater),
                          PriorityTag(t.priority),
                          Text(t.kind.label, style: Ty.small.copyWith(color: Wa.muted(context))),
                        ],
                      ),
                      MakeLiveBar(ticket: t),
                      // DEV-000220: Download APK on every ticket that has an APK, whatever its status.
                      if (t.apkUrl != null) ...[
                        const SizedBox(height: Sp.sm),
                        OutlinedButton.icon(
                          onPressed: () => launchUrl(Uri.parse(t.apkUrl!), mode: LaunchMode.externalApplication),
                          icon: const Icon(Icons.download_rounded, size: 18),
                          label: const Text('Download APK'),
                        ),
                      ],
                      // Live / Closed: read-only. A comment gets a reply but starts no work; new work = a follow-up ticket.
                      if (t.readOnly) ...[
                        const SizedBox(height: Sp.sm),
                        Text('This ticket is ${t.status.label}: status is read-only. A comment gets a reply but starts no work. Use Follow-up ticket for new work.', style: Ty.small.copyWith(color: Wa.muted(context))),
                        if (_me.can(t.kind.module, 'raise'))
                          TextButton.icon(onPressed: _busy ? null : _followUp, icon: const Icon(Icons.add_circle_outline_rounded, size: 18), label: const Text('Follow-up ticket')),
                      ],
                      if (t.sarviNotStarted && _canMove(t)) ...[
                        const SizedBox(height: Sp.sm),
                        Row(
                          children: [
                            const Expanded(child: Text('Sarvi has not started', style: TextStyle(color: Colors.red, fontWeight: FontWeight.w600))),
                            FilledButton(onPressed: _busy ? null : _startSarvi, child: const Text('Start')),
                          ],
                        ),
                      ],
                      if (t.status == TicketStatus.hold && t.holdReason == HoldReason.waitingYou && t.sarviAsk != null) ...[
                        const SizedBox(height: Sp.sm),
                        Text('Sarvi asks', style: Ty.small.copyWith(fontWeight: FontWeight.w700)),
                        Text(t.sarviAsk!, style: Ty.small.copyWith(color: Wa.text(context))),
                        TextButton(onPressed: () => FocusScope.of(context).requestFocus(_commentFocus), child: const Text('Answer')),
                      ],
                      const SizedBox(height: Sp.md),
                      Text(t.title, style: Ty.screenTitle.copyWith(color: Wa.text(context))),
                      const SizedBox(height: Sp.md),
                      // Status and Assign sit right under the title.
                      Row(
                        children: [
                          if (_canMove(t) && t.status.next.isNotEmpty)
                            Expanded(
                              child: FilledButton.icon(
                                onPressed: _busy ? null : _changeStatus,
                                icon: const Icon(Icons.swap_horiz_rounded, size: 18),
                                label: const Text('Change status'),
                              ),
                            ),
                          if (_canMove(t) && t.status.next.isNotEmpty && _canAssign(t)) const SizedBox(width: Sp.md),
                          if (_canAssign(t))
                            Expanded(
                              child: OutlinedButton.icon(
                                onPressed: _busy ? null : _assign,
                                icon: const Icon(Icons.person_add_alt_1_rounded, size: 18),
                                label: const Text('Assign'),
                              ),
                            ),
                        ],
                      ),
                      if (_canMove(t) && (t.status == TicketStatus.uat || t.status == TicketStatus.readyForApproval)) ...[
                        const SizedBox(height: Sp.md),
                        Row(
                          children: [
                            if (_canApprove(t)) ...[
                              Expanded(
                                child: FilledButton.icon(
                                  onPressed: _busy ? null : () => _review(true),
                                  icon: const Icon(Icons.check_circle_outline_rounded, size: 18),
                                  label: const Text('Approve'),
                                ),
                              ),
                              const SizedBox(width: Sp.md),
                            ],
                            Expanded(
                              child: OutlinedButton.icon(
                                onPressed: _busy ? null : () => _review(false),
                                icon: const Icon(Icons.undo_rounded, size: 18),
                                label: const Text('Request changes'),
                              ),
                            ),
                          ],
                        ),
                      ],
                      if (_canMove(t) && _canApprove(t) && t.status == TicketStatus.live) ...[
                        const SizedBox(height: Sp.md),
                        FilledButton.icon(
                          onPressed: _busy ? null : () => _run(() => _repo.setStatus(t.id, TicketStatus.closed), 'Closed'),
                          icon: const Icon(Icons.check_circle_outline_rounded, size: 18),
                          label: const Text('Close ticket'),
                        ),
                      ],
                      if (_canMove(t) &&
                          t.assignedTo?.uid == 'ceo-agent' &&
                          (t.status == TicketStatus.uat || t.status == TicketStatus.readyForApproval || t.status == TicketStatus.hold)) ...[
                        const SizedBox(height: Sp.md),
                        OutlinedButton.icon(
                          onPressed: _busy ? null : _discard,
                          icon: const Icon(Icons.delete_outline_rounded, size: 18),
                          label: const Text('Discard work'),
                        ),
                      ],
                      if ((t.status == TicketStatus.uat || t.status == TicketStatus.readyForApproval) && t.previewUrl != null) ...[
                        const SizedBox(height: Sp.md),
                        if (t.testSummary != null) Text(t.testSummary!, style: Ty.small.copyWith(color: Wa.muted(context))),
                        const SizedBox(height: Sp.sm),
                        OutlinedButton.icon(
                          onPressed: () => launchUrl(Uri.parse(t.previewUrl!), mode: LaunchMode.externalApplication),
                          icon: const Icon(Icons.open_in_new_rounded, size: 18),
                          label: const Text('Open preview'),
                        ),
                      ],
                      const SizedBox(height: Sp.lg),
                      _Card(
                        children: [
                          _Row('Project', _project ?? t.projectId),
                          if (t.module != null) _Row('Module', t.module!),
                          _Row('Raised by', t.raisedBy?.label ?? '—'),
                          _Row('Assigned to', t.assignedTo?.label ?? 'Unassigned'),
                          if (t.createdAt != null) _Row('Created', istDateTime(t.createdAt!)),
                        ],
                      ),
                      const SizedBox(height: Sp.xl),
                      Text('Description', style: Ty.title.copyWith(color: Wa.text(context))),
                      const SizedBox(height: Sp.sm),
                      _DescriptionBlocks(t.description),
                      const SizedBox(height: Sp.xl),
                      Text('Comments & updates', style: Ty.title.copyWith(color: Wa.text(context))),
                      const SizedBox(height: Sp.sm),
                      for (final c in TicketRepository.merged(_comments, _chat)) CommentTile(c),
                    ],
                  ),
                ),
                _CommentBar(controller: _comment, focusNode: _commentFocus, sending: _sending, onSend: _send),
              ],
            ),
    );
  }
}

/// Description shown as short blocks: paragraphs split on blank lines (text itself unchanged).
class _DescriptionBlocks extends StatelessWidget {
  const _DescriptionBlocks(this.text);
  final String text;

  @override
  Widget build(BuildContext context) {
    final parts = text.split(RegExp(r'\n\s*\n')).map((p) => p.trim()).where((p) => p.isNotEmpty).toList();
    if (parts.isEmpty) return Text('No description.', style: Ty.body.copyWith(color: Wa.muted(context)));
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        for (final p in parts)
          Padding(
            padding: const EdgeInsets.only(bottom: Sp.md),
            child: SizedBox(width: double.infinity, child: SelectableText(p, style: Ty.body.copyWith(height: 1.5, color: Wa.text(context)))),
          ),
      ],
    );
  }
}

class _Card extends StatelessWidget {
  const _Card({required this.children});
  final List<Widget> children;

  @override
  Widget build(BuildContext context) => Container(
    padding: const EdgeInsets.symmetric(horizontal: Sp.md, vertical: 6),
    decoration: BoxDecoration(
      color: Wa.surface(context),
      borderRadius: BorderRadius.circular(Rad.lg),
      border: Border.all(color: Wa.border(context)),
    ),
    child: Column(children: children),
  );
}

class _Row extends StatelessWidget {
  const _Row(this.label, this.value);
  final String label;
  final String value;

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.symmetric(vertical: 7),
    child: Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        // DEV-000222: the label column grows with the phone's font size (up to 150 dp) so large fonts do not squeeze it.
        SizedBox(
          width: MediaQuery.textScalerOf(context).scale(100).clamp(100, 150).toDouble(),
          child: Text(label, style: Ty.caption.copyWith(color: Wa.muted(context))),
        ),
        Expanded(
          child: Text(
            value,
            style: Ty.body.copyWith(fontWeight: FontWeight.w500, color: Wa.text(context)),
          ),
        ),
      ],
    ),
  );
}

/// One entry of the ticket thread. The Sarvi screen draws a chat-raised ticket's thread with it too.
class CommentTile extends StatelessWidget {
  const CommentTile(this.c, {super.key});
  final TicketComment c;

  Future<void> _open(BuildContext context, TicketFile f) async {
    try {
      await launchUrl(Uri.parse(await FirebaseStorage.instance.ref(f.path).getDownloadURL()), mode: LaunchMode.externalApplication);
    } catch (e) {
      if (context.mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(errorText(e))));
    }
  }

  String get _update => switch (c.type) {
    'created' => 'raised this ticket',
    'status' => 'moved ${ticketStatusText(c.from)} → ${ticketStatusText(c.to, HoldReason.of(c.reason))}',
    'assign' => c.to == null ? 'unassigned the ticket' : 'assigned to ${c.to}',
    'edit' => 'edited the ticket',
    _ => '',
  };

  @override
  Widget build(BuildContext context) {
    final muted = Wa.muted(context);
    final who = c.by?.label ?? 'Someone';
    // Author + date/time on every comment and status change, e.g. "Ramshree · 18 Dec, 10:06 AM".
    final when = c.at == null ? '' : istStamp(c.at!);
    if (c.type != 'comment') {
      return Padding(
        padding: const EdgeInsets.symmetric(vertical: 6),
        child: Row(
          children: [
            Icon(Icons.history_rounded, size: 15, color: muted),
            const SizedBox(width: 8),
            Expanded(
              child: Text.rich(
                TextSpan(
                  children: [
                    TextSpan(
                      text: who,
                      style: const TextStyle(fontWeight: FontWeight.w600),
                    ),
                    TextSpan(text: ' $_update'),
                  ],
                ),
                style: Ty.caption.copyWith(color: muted),
              ),
            ),
            Text(when, style: Ty.small.copyWith(color: muted)),
          ],
        ),
      );
    }
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 6),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Avatar(name: who, seed: c.by?.uid ?? who, radius: 15),
          const SizedBox(width: 10),
          Expanded(
            child: Container(
              padding: const EdgeInsets.fromLTRB(12, 8, 12, 10),
              decoration: BoxDecoration(
                color: Wa.surface(context),
                borderRadius: BorderRadius.circular(12),
                border: Border.all(color: Wa.border(context)),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      Expanded(
                        child: Text(
                          who,
                          style: Ty.caption.copyWith(fontWeight: FontWeight.w700, color: Wa.text(context)),
                        ),
                      ),
                      Text(when, style: Ty.small.copyWith(color: muted)),
                    ],
                  ),
                  const SizedBox(height: 4),
                  SelectableText(c.text ?? '', style: Ty.body.copyWith(color: Wa.text(context))),
                  if (c.files.isNotEmpty)
                    Wrap(
                      spacing: Sp.sm,
                      children: [
                        for (final f in c.files)
                          ActionChip(
                            avatar: const Icon(Icons.attach_file, size: 16),
                            label: Text(f.name, overflow: TextOverflow.ellipsis),
                            onPressed: () => _open(context, f),
                          ),
                      ],
                    ),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class _CommentBar extends StatelessWidget {
  const _CommentBar({required this.controller, required this.focusNode, required this.sending, required this.onSend});
  final TextEditingController controller;
  final FocusNode focusNode;
  final bool sending;
  final VoidCallback onSend;

  @override
  Widget build(BuildContext context) => Container(
    decoration: BoxDecoration(
      color: Wa.surface(context),
      border: Border(top: BorderSide(color: Wa.border(context))),
    ),
    padding: const EdgeInsets.fromLTRB(Sp.side, Sp.sm, Sp.sm, Sp.sm),
    child: SafeArea(
      top: false,
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.end,
        children: [
          Expanded(
            child: TextField(
              controller: controller,
              focusNode: focusNode,
              minLines: 1,
              maxLines: 5,
              maxLength: 2000,
              textCapitalization: TextCapitalization.sentences,
              decoration: const InputDecoration(hintText: 'Add a comment', counterText: '', isDense: true),
            ),
          ),
          const SizedBox(width: 6),
          IconButton.filled(
            style: IconButton.styleFrom(backgroundColor: Wa.accent, foregroundColor: Wa.accentFg, minimumSize: const Size(48, 48)),
            onPressed: sending ? null : onSend,
            icon: sending
                ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white))
                : const Icon(Icons.send_rounded, size: 20),
          ),
        ],
      ),
    ),
  );
}
