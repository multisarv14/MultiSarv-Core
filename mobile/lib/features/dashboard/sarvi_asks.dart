import 'package:flutter/material.dart';

import '../../app/locator.dart';
import '../../app/theme.dart';
import '../../core/backend.dart';
import '../../core/env.dart';
import '../../data/ceo_repository.dart';
import '../../data/ticket_repository.dart';
import '../projects/projects_view.dart';
import '../tickets/ticket_detail_view.dart';

/// DEV-000229: Home → every ticket on Hold - Waiting for you, with Sarvi's question and the answer right there.
/// Hidden when nothing waits. Master only: only Master may answer Sarvi (server `mayMessage`).
class SarviAsks extends StatelessWidget {
  const SarviAsks({super.key, required this.tickets});

  /// All tickets the user sees (Dev first, then Client); the waiting ones are picked here.
  final Iterable<Ticket> tickets;

  @override
  Widget build(BuildContext context) {
    final waiting = tickets.where((t) => t.status == TicketStatus.hold && t.holdReason == HoldReason.waitingYou).toList();
    if (waiting.isEmpty) return const SizedBox.shrink();
    return Padding(
      padding: const EdgeInsets.fromLTRB(Sp.side, Sp.lg, Sp.side, 0),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text('Waiting for your answer · ${waiting.length}', style: Ty.title.copyWith(color: Wa.text(context))),
          for (final t in waiting) _Ask(key: ValueKey(t.id), ticket: t),
        ],
      ),
    );
  }
}

/// One waiting question. The answer is a ticket comment, same as on the ticket page.
class _Ask extends StatefulWidget {
  const _Ask({super.key, required this.ticket});
  final Ticket ticket;

  @override
  State<_Ask> createState() => _AskState();
}

class _AskState extends State<_Ask> with AutomaticKeepAliveClientMixin {
  final _text = TextEditingController();
  bool _busy = false;

  /// The ticket's Sarvi task — `asking` = a yes / no question, so Yes / No buttons show.
  late final Stream<CeoTask?> _task = widget.ticket.ceoTaskId == null
      ? Stream.value(null)
      : AppEnv.db.collection('ceoTasks').doc(widget.ticket.ceoTaskId).snapshots().map((d) => d.exists ? CeoTask.fromDoc(d) : null);

  /// A half-typed answer survives scrolling Home.
  @override
  bool get wantKeepAlive => true;

  @override
  void dispose() {
    _text.dispose();
    super.dispose();
  }

  void _openTicket() => Navigator.of(context).push(MaterialPageRoute(builder: (_) => TicketDetailView(id: widget.ticket.id)));

  Future<void> _send(String answer) async {
    final text = answer.trim();
    if (text.isEmpty || _busy) return;
    final messenger = ScaffoldMessenger.of(context);
    setState(() => _busy = true);
    try {
      final reached = await locator<TicketRepository>().answer(widget.ticket.id, text);
      if (mounted) _text.clear();
      messenger.showSnackBar(SnackBar(content: Text(reached ? 'Sent to Sarvi' : 'Comment saved, but Sarvi did not start. Open the ticket.')));
    } catch (e) {
      messenger.showSnackBar(SnackBar(content: Text(errorText(e))));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    super.build(context);
    final t = widget.ticket;
    final canReply = t.assignedTo?.uid == 'ceo-agent' && t.sarviAsk != null;
    return Container(
      margin: const EdgeInsets.only(top: Sp.sm),
      padding: const EdgeInsets.all(Sp.md),
      decoration: BoxDecoration(color: Wa.surface2(context), borderRadius: BorderRadius.circular(Rad.md)),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          InkWell(
            onTap: _openTicket,
            child: Row(
              children: [
                if (t.projectId.isNotEmpty) ...[ProjectLogo(projectId: t.projectId, size: 18), const SizedBox(width: Sp.sm)],
                Expanded(child: Text('${t.id} · ${t.title}', maxLines: 2, overflow: TextOverflow.ellipsis, style: Ty.label.copyWith(color: Wa.text(context)))),
                Icon(Icons.chevron_right_rounded, color: Wa.muted(context)),
              ],
            ),
          ),
          // The whole question, never cut: Yes may allow exactly the command written here.
          if (t.sarviAsk != null) ...[const SizedBox(height: Sp.xs), Text(t.sarviAsk!, style: Ty.small.copyWith(color: Wa.muted(context)))],
          const SizedBox(height: Sp.sm),
          if (!canReply)
            TextButton(onPressed: _openTicket, child: const Text('Open ticket'))
          else ...[
            StreamBuilder<CeoTask?>(
              stream: _task,
              builder: (context, snap) => snap.data?.asking != true
                  ? const SizedBox.shrink()
                  : Padding(
                      padding: const EdgeInsets.only(bottom: Sp.sm),
                      child: Wrap(
                        spacing: Sp.sm,
                        children: [
                          FilledButton(onPressed: _busy ? null : () => _send('yes'), child: const Text('Yes')),
                          OutlinedButton(onPressed: _busy ? null : () => _send('no'), child: const Text('No')),
                        ],
                      ),
                    ),
            ),
            Row(
              children: [
                Expanded(
                  child: TextField(
                    controller: _text,
                    minLines: 1,
                    maxLines: 4,
                    maxLength: 2000,
                    decoration: const InputDecoration(hintText: 'Or write your answer…', counterText: '', isDense: true),
                  ),
                ),
                const SizedBox(width: Sp.sm),
                ValueListenableBuilder<TextEditingValue>(
                  valueListenable: _text,
                  builder: (context, v, _) => IconButton.filled(
                    tooltip: 'Send',
                    onPressed: _busy || v.text.trim().isEmpty ? null : () => _send(_text.text),
                    icon: const Icon(Icons.send_rounded, size: 18),
                  ),
                ),
              ],
            ),
          ],
        ],
      ),
    );
  }
}
