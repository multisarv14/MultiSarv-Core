import 'package:flutter/material.dart';

import '../../app/theme.dart';
import '../../core/backend.dart';
import '../../core/ist.dart';
import '../../data/ceo_repository.dart';

/// Claude plan usage — same wording as the web panel (Sarvi left panel + Settings > Sarvi):
/// "5-hour: 99% · resets 10:10 pm", "Weekly: 75% · resets Thu 17 Dec, 11:30 pm".
class UsagePanel extends StatefulWidget {
  const UsagePanel({super.key, required this.usage});
  final CeoUsage? usage;

  @override
  State<UsagePanel> createState() => _UsagePanelState();
}

class _UsagePanelState extends State<UsagePanel> {
  /// The long notes are folded away; tap the title to read them.
  bool _notes = false;
  bool _asking = false;

  /// Refresh: the backend starts a probe job; the box updates by itself when the new reading is saved.
  Future<void> _refresh() async {
    setState(() => _asking = true);
    try {
      await CeoRepository().refreshUsage();
    } catch (e) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('Could not refresh: ${errorText(e)}')));
    } finally {
      if (mounted) setState(() => _asking = false);
    }
  }

  /// Last try of the 30-minute limit check (same wording as web). Nothing before the first try.
  Widget _limitLine(BuildContext context) => StreamBuilder<CeoLimitProbe>(
    stream: _limit,
    builder: (_, s) {
      final line = s.data?.line;
      if (line == null) return const SizedBox.shrink();
      final ok = s.data?.result == 'ok' && !(s.data?.running ?? false);
      final muted = Ty.small.copyWith(color: Wa.muted(context));
      return Text(line, style: ok ? muted : muted.copyWith(color: Colors.amber.shade700));
    },
  );

  late final Stream<CeoLimitProbe> _limit = CeoRepository().limitProbe();

  Widget _refreshButton(BuildContext context, bool busy) => Align(
    alignment: Alignment.centerLeft,
    child: TextButton.icon(
      onPressed: busy ? null : _refresh,
      icon: busy
          ? const SizedBox(width: 14, height: 14, child: CircularProgressIndicator(strokeWidth: 2))
          : const Icon(Icons.refresh, size: 16),
      label: Text(busy ? 'Refreshing…' : 'Refresh', style: Ty.small),
    ),
  );

  static Color _tone(BuildContext context, int pct) => switch (CeoUsageWindow.tone(pct)) {
    'red' => Colors.red.shade600,
    'amber' => Colors.amber.shade700,
    _ => Wa.text(context),
  };

  Widget _row(BuildContext context, String label, CeoUsageWindow? w) {
    final muted = Ty.small.copyWith(color: Wa.muted(context));
    final pct = w?.pct;
    final old = w?.old ?? false;
    return Row(
      crossAxisAlignment: CrossAxisAlignment.baseline,
      textBaseline: TextBaseline.alphabetic,
      children: [
        Text('$label:', style: muted),
        const SizedBox(width: 6),
        Expanded(
          child: Text.rich(
            TextSpan(
              style: muted,
              children: [
                if (pct == null)
                  const TextSpan(text: 'Not reported yet')
                else
                  TextSpan(
                    text: '$pct%',
                    style: TextStyle(
                      fontWeight: FontWeight.w600,
                      color: old ? Wa.muted(context) : _tone(context, pct),
                      decoration: old ? TextDecoration.lineThrough : null,
                    ),
                  ),
                if (old)
                  const TextSpan(text: ' · old reading — press Refresh')
                else if (w?.resetsAt != null)
                  TextSpan(text: ' · resets ${istClockOrDay(w!.resetsAt)}'),
              ],
            ),
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
          ),
        ),
      ],
    );
  }

  @override
  Widget build(BuildContext context) {
    final u = widget.usage;
    final muted = Ty.small.copyWith(color: Wa.muted(context));
    return Padding(
      padding: const EdgeInsets.fromLTRB(Sp.side, 0, Sp.side, Sp.sm),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        mainAxisSize: MainAxisSize.min,
        children: [
          // Title row: 44px tap target that folds the long notes in and out.
          InkWell(
            onTap: u == null ? null : () => setState(() => _notes = !_notes),
            child: ConstrainedBox(
              constraints: const BoxConstraints(minHeight: Sp.touch - 8),
              child: Row(
                children: [
                  Text('Claude usage', style: Ty.small.copyWith(fontWeight: FontWeight.w700, color: Wa.text(context))),
                  const Spacer(),
                  if (u != null) Icon(_notes ? Icons.expand_less : Icons.info_outline, size: 16, color: Wa.muted(context)),
                ],
              ),
            ),
          ),
          if (u == null) ...[
            Text('Not reported yet', style: muted),
            _limitLine(context),
            _refreshButton(context, _asking),
          ] else ...[
            // Two short lines: 5-hour and weekly, each with its reset time.
            _row(context, '5-hour', u.fiveHour),
            const SizedBox(height: 2),
            _row(context, 'Weekly', u.sevenDay),
            if (u.stale || _notes) ...[
              const SizedBox(height: 4),
              if (u.updatedAt == null)
                Text('Not updated yet', style: muted)
              else
                Text(
                  u.stale ? 'Stale · last updated ${istTime(u.updatedAt)}' : 'Last updated ${istTime(u.updatedAt)}',
                  style: u.stale ? muted.copyWith(color: Colors.amber.shade700, fontWeight: FontWeight.w500) : muted,
                ),
              if (u.stale) Text('Refreshes by itself every 3 hours (every 25 minutes when usage is 70% or more), or press Refresh. Your own Claude use is not included.', style: muted),
            ],
            if (u.probeError != null && !u.refreshing) Text(u.probeError!, style: muted.copyWith(color: Colors.red.shade600)),
            _limitLine(context),
            _refreshButton(context, _asking || u.refreshing),
            if (_notes) Text('5-hour and weekly are two separate limits. Whichever fills up first stops Sarvi.', style: muted),
          ],
        ],
      ),
    );
  }
}

/// ONE small line at the very bottom of the Sarvi and Tickets screens: "5h 42% · Week 18% · Updated 10:12".
/// Stale (older than 3.5 hours, or 30 min at 70% or more) is marked; tap = refresh. Claude usage belongs to the account, so it does not change with the project filter.
class UsageLine extends StatefulWidget {
  const UsageLine({super.key, required this.usage});
  final CeoUsage? usage;

  @override
  State<UsageLine> createState() => _UsageLineState();
}

class _UsageLineState extends State<UsageLine> {
  bool _asking = false;

  Future<void> _refresh() async {
    setState(() => _asking = true);
    try {
      await CeoRepository().refreshUsage();
    } catch (e) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('Could not refresh: ${errorText(e)}')));
    } finally {
      if (mounted) setState(() => _asking = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final u = widget.usage;
    final muted = Ty.caption.copyWith(color: Wa.muted(context));
    String win(String label, CeoUsageWindow? w) => w?.pct == null ? '$label —' : '$label ${w!.pct}%${w.old ? ' (old)' : ''}';
    final text = u == null
        ? 'Claude usage: not reported'
        : [
            // Same wording as the web line (`UsageLine.tsx`): "Claude 5-hour 42% · Weekly 18% · Stale".
            win('Claude 5-hour', u.fiveHour),
            win('Weekly', u.sevenDay),
            if (u.stale) 'Stale',
          ].join(' · ');
    return InkWell(
      onTap: _asking || (u?.refreshing ?? false) ? null : _refresh,
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: Sp.side, vertical: 6),
        child: Row(
          children: [
            Expanded(
              child: Text(
                text,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: u != null && u.stale ? muted.copyWith(color: Colors.amber.shade700) : muted,
              ),
            ),
            if (_asking || (u?.refreshing ?? false))
              const SizedBox(width: 12, height: 12, child: CircularProgressIndicator(strokeWidth: 2))
            else
              Icon(Icons.refresh, size: 14, color: Wa.muted(context)),
          ],
        ),
      ),
    );
  }
}

/// 5-hour limit at 95% or more: a task must not start (or be queued) silently and fail halfway.
/// Returns `false` = go ahead (no warning needed, or "Start anyway"), `true` = "Start after reset", `null` = cancelled.
Future<bool?> askLimit(BuildContext context, CeoUsage? usage) async {
  final at = usage?.fiveHourBlock;
  if (at == null) return false;
  final pct = usage?.fiveHour?.pct ?? 0;
  return showDialog<bool>(
    context: context,
    builder: (dc) => AlertDialog(
      title: const Text('5-hour Claude limit is almost full'),
      content: Text('The 5-hour limit is $pct% used and resets ${istClockOrDay(at)}. A task started now may stop halfway.'),
      actions: [
        TextButton(onPressed: () => Navigator.of(dc).pop(), child: const Text('Cancel')),
        TextButton(onPressed: () => Navigator.of(dc).pop(false), child: const Text('Start anyway')),
        FilledButton(onPressed: () => Navigator.of(dc).pop(true), child: const Text('Start after reset')),
      ],
    ),
  );
}
