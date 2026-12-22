import 'package:flutter/material.dart';

import 'theme.dart';
import 'ui.dart';

/// ONE "Filter" button for a list screen (DEV-000166), at the far right of the toolbar. It shows how many filters are
/// active ("Filter · 2"); the panel it opens ([showFilterPanel]) holds every filter and a Clear button.
class FilterButton extends StatelessWidget {
  const FilterButton({super.key, required this.count, required this.onTap});
  final int count;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) => Align(
    alignment: Alignment.centerRight,
    child: FilterPill(label: count > 0 ? 'Filter · $count' : 'Filter', selected: count > 0, onTap: onTap, icon: Icons.tune_rounded, compact: true),
  );
}

/// Solid bottom panel with all filters. [children] is called again after every change ([rebuild]), so the count and the
/// controls stay current while the panel is open. Clear calls [onClear] and rebuilds.
Future<void> showFilterPanel(
  BuildContext context, {
  required int Function() count,
  required VoidCallback onClear,
  required List<Widget> Function(BuildContext context, VoidCallback rebuild) children,
}) {
  return showModalBottomSheet<void>(
    context: context,
    isScrollControlled: true,
    showDragHandle: true,
    backgroundColor: Wa.surface(context),
    elevation: 16,
    barrierColor: Colors.black54,
    builder: (ctx) => StatefulBuilder(
      builder: (ctx, setSheet) {
        void rebuild() => setSheet(() {});
        final n = count();
        return SafeArea(
          child: ConstrainedBox(
            constraints: BoxConstraints(maxHeight: MediaQuery.of(ctx).size.height * 0.8),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Padding(
                  padding: const EdgeInsets.fromLTRB(Sp.xl, 0, Sp.md, Sp.sm),
                  child: Row(
                    children: [
                      Expanded(child: Text(n > 0 ? 'Filter · $n' : 'Filter', style: Ty.screenTitle.copyWith(color: Wa.text(ctx)))),
                      TextButton(
                        onPressed: n == 0
                            ? null
                            : () {
                                onClear();
                                rebuild();
                              },
                        child: const Text('Clear'),
                      ),
                    ],
                  ),
                ),
                Flexible(
                  child: ListView(
                    shrinkWrap: true,
                    padding: const EdgeInsets.fromLTRB(Sp.side, 0, Sp.side, Sp.xl),
                    children: [
                      for (final w in children(ctx, rebuild)) Padding(padding: const EdgeInsets.only(bottom: Sp.sm), child: w),
                    ],
                  ),
                ),
              ],
            ),
          ),
        );
      },
    ),
  );
}
