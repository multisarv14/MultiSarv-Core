import 'package:flutter/material.dart';
import '../../app/theme.dart';
import '../../data/ticket_repository.dart';

/// Open / Working / Waiting for you / Review / Live / More buttons shared by the Tickets and Sarvi screens (same names and colours as the web).
/// More (down arrow + count) opens a second row of the same buttons: Closed, Discarded and Hold.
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
    final moreShown = _moreOpen || moreActive;
    final moreTotal = TicketPick.more.fold<int>(0, (n, p) => n + _n(p));
    Widget pick(TicketPick p) => _PickButton(label: '${p.label} ${_n(p)}', color: p.color, selected: widget.selected == p, onTap: () => widget.onChanged(p));
    return Padding(
      padding: const EdgeInsets.only(bottom: Sp.xs),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          // Project filter (Tickets) on its own line, so the four buttons below always fit the width.
          if (widget.leading.isNotEmpty)
            Padding(
              padding: const EdgeInsets.only(left: Sp.side, right: Sp.side, bottom: Sp.xs),
              child: Row(children: [for (final w in widget.leading) Flexible(child: w)]),
            ),
          // DEV-000222: the buttons share the width equally (never cut off at the right edge); a long label or a large font
          // shrinks to fit instead of clipping. DEV-000252: two even rows of three.
          for (var row = 0; row < 2; row++)
            Padding(
              padding: EdgeInsets.only(top: row == 0 ? 0 : Sp.xs, left: Sp.side, right: Sp.side),
              child: Row(
                children: [
                  for (var i = row * 3; i < row * 3 + 3; i++) ...[
                    if (i % 3 > 0) const SizedBox(width: Sp.xs),
                    Expanded(
                      child: i < TicketPick.main.length
                          ? pick(TicketPick.main[i])
                          : _PickButton(
                              label: 'More $moreTotal',
                              color: TicketPick.moreColor,
                              selected: moreActive,
                              trailing: moreShown ? Icons.keyboard_arrow_up_rounded : Icons.keyboard_arrow_down_rounded,
                              onTap: () {
                                if (moreActive) {
                                  setState(() => _moreOpen = !_moreOpen);
                                  return;
                                }
                                // More must list its own tickets: switch to the first More button that has tickets (else Closed).
                                setState(() => _moreOpen = true);
                                widget.onChanged(TicketPick.more.firstWhere((p) => _n(p) > 0, orElse: () => TicketPick.closed));
                              },
                            ),
                    ),
                  ],
                ],
              ),
            ),
          if (moreShown)
            Padding(
              padding: const EdgeInsets.only(top: Sp.xs, left: Sp.side, right: Sp.side),
              child: Row(
                children: [
                  for (var i = 0; i < TicketPick.more.length; i++) ...[
                    if (i > 0) const SizedBox(width: Sp.xs),
                    Expanded(child: pick(TicketPick.more[i])),
                  ],
                ],
              ),
            ),
        ],
      ),
    );
  }
}

/// A real button: rounded, bordered, readable. Selected = solid own colour + white text; others = light neutral + dark text.
class _PickButton extends StatelessWidget {
  const _PickButton({required this.label, required this.color, required this.selected, required this.onTap, this.trailing});

  final String label;
  final Color color;
  final bool selected;
  final VoidCallback onTap;
  final IconData? trailing;

  @override
  Widget build(BuildContext context) {
    final fg = selected ? Colors.white : Theme.of(context).colorScheme.onSurface;
    return Material(
      color: selected ? color : Wa.surface2(context),
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(Rad.md), side: BorderSide(color: color, width: 1.2)),
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(Rad.md),
        child: ConstrainedBox(
          constraints: const BoxConstraints(minHeight: 34),
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 6),
            child: Center(
              child: FittedBox(
                fit: BoxFit.scaleDown,
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Text(label, maxLines: 1, style: Ty.caption.copyWith(fontWeight: FontWeight.w700, color: fg)),
                    if (trailing != null) ...[const SizedBox(width: 2), Icon(trailing, size: 18, color: fg)],
                  ],
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}
