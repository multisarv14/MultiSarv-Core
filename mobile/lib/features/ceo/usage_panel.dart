import 'package:flutter/material.dart';

import '../../app/theme.dart';
import '../../core/ist.dart';
import '../../data/ceo_repository.dart';

/// Claude plan usage — same wording as the web panel (Sarvi left panel + Settings > Sarvi):
/// "5-hour: 99% · resets 10:10 pm", "Weekly: 75% · resets Thu 17 Dec, 11:30 pm".
class UsagePanel extends StatelessWidget {
  const UsagePanel({super.key, required this.usage});
  final CeoUsage? usage;

  static Color _tone(BuildContext context, int pct) => switch (CeoUsageWindow.tone(pct)) {
    'red' => Colors.red.shade600,
    'amber' => Colors.amber.shade700,
    _ => Wa.text(context),
  };

  Widget _row(BuildContext context, String label, CeoUsageWindow? w) {
    final muted = TextStyle(fontSize: 11, color: Wa.muted(context));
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
                  const TextSpan(text: ' · old reading — resets on next run')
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
    final u = usage;
    final muted = TextStyle(fontSize: 11, color: Wa.muted(context));
    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 8, 16, 8),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        mainAxisSize: MainAxisSize.min,
        children: [
          const Text('Claude usage', style: TextStyle(fontSize: 11, fontWeight: FontWeight.w600)),
          const SizedBox(height: 4),
          if (u == null)
            Text('Not reported yet', style: muted)
          else ...[
            _row(context, '5-hour', u.fiveHour),
            const SizedBox(height: 2),
            _row(context, 'Weekly', u.sevenDay),
            const SizedBox(height: 2),
            if (u.updatedAt == null)
              Text('Not updated yet', style: muted)
            else
              Text(
                u.stale ? 'Stale · last updated ${istTime(u.updatedAt)}' : 'Last updated ${istTime(u.updatedAt)}',
                style: u.stale ? muted.copyWith(color: Colors.amber.shade700, fontWeight: FontWeight.w500) : muted,
              ),
            if (u.stale) Text('Updates only when Sarvi runs. Your own Claude use is not included.', style: muted),
            Text('5-hour and weekly are two separate limits. Whichever fills up first stops Sarvi.', style: muted),
          ],
        ],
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
