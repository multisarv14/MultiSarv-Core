import 'package:flutter/material.dart';
import '../../app/theme.dart';
import '../../app/ui.dart';
import '../../data/ticket_repository.dart';

/// Working / Needs me / Live / More buttons shared by the Tickets and Sarvi screens (same names as the web).
/// More opens a second row (on tap) with Closed, Discarded and Hold and their counts.
class TicketPickBar extends StatefulWidget {
  const TicketPickBar({super.key, required this.selected, required this.counts, required this.onChanged, this.leading = const []});

  final TicketPick selected;
  final Map<TicketPick, int> counts;
  final ValueChanged<TicketPick> onChanged;

  /// Extra pills before the buttons (the Tickets screen puts its project filter here).
  final List<Widget> leading;

  @override
  State<TicketPickBar> createState() => _TicketPickBarState();
}

class _TicketPickBarState extends State<TicketPickBar> {
  bool _moreOpen = false;

  int _n(TicketPick p) => widget.counts[p] ?? 0;

  @override
  Widget build(BuildContext context) {
    final moreActive = TicketPick.more.contains(widget.selected);
    final moreTotal = TicketPick.more.fold<int>(0, (n, p) => n + _n(p));
    Widget pill(TicketPick p) => FilterPill(label: '${p.label} ${_n(p)}', selected: widget.selected == p, onTap: () => widget.onChanged(p), color: p.color, compact: true);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        SingleChildScrollView(
          scrollDirection: Axis.horizontal,
          padding: const EdgeInsets.symmetric(horizontal: Sp.side),
          child: Row(
            children: [
              for (final w in widget.leading) ...[w, const SizedBox(width: Sp.xs)],
              for (final p in TicketPick.main) ...[pill(p), const SizedBox(width: Sp.xs)],
              FilterPill(
                label: 'More $moreTotal',
                selected: moreActive,
                onTap: () => setState(() => _moreOpen = !_moreOpen),
                icon: (_moreOpen || moreActive) ? Icons.expand_less : Icons.expand_more,
                compact: true,
              ),
            ],
          ),
        ),
        if (_moreOpen || moreActive)
          SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            padding: const EdgeInsets.symmetric(horizontal: Sp.side),
            child: Row(children: [for (final p in TicketPick.more) ...[pill(p), const SizedBox(width: Sp.xs)]]),
          ),
      ],
    );
  }
}
