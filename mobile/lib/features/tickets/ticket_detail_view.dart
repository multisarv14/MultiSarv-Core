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

  // DEV-000231: on Sarvi's ticket actions need Sarvi access (the server checks the same).
  bool _canMove(Ticket t) => _me.can(t.kind.module, 'status') && (!t.sarviWork || _me.sarvi);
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

  Future<void> _startSarvi() => _run(() => _repo.startSarvi(_t!.id), 'Sarvi started');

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
                        Text('This ticket is ${t.status.label}: status is read-only. A comment gets a reply but starts no work. Use Follow-up ticket (⋮) for new work.', style: Ty.small.copyWith(color: Wa.muted(context))),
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
