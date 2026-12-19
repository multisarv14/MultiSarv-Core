import 'package:flutter/material.dart';

import 'theme.dart';
import 'ui.dart';

/// One choice inside a [FilterEntry.choice] row.
class FilterOption {
  const FilterOption(this.label, {required this.selected, required this.onTap, this.color});
  final String label;
  final bool selected;
  final VoidCallback onTap;
  final Color? color;
}

/// One row of the Filter sheet. Build them with the three named constructors.
class FilterEntry {
  /// A yes / no switch ("Assigned to me", "Archived").
  const FilterEntry.toggle({required this.title, required bool this.on, required ValueChanged<bool> this.onToggle, this.icon})
    : options = null,
      value = null,
      onOpen = null;

  /// One choice out of a few, shown as pills inside the sheet.
  const FilterEntry.choice({required this.title, required List<FilterOption> this.options})
    : on = null,
      onToggle = null,
      value = null,
      onOpen = null,
      icon = null;

  /// A row that opens its own picker (long lists, dates). The Filter sheet closes first. `value` is the current choice (null = none).
  const FilterEntry.pick({required this.title, this.value, required VoidCallback this.onOpen, this.icon})
    : on = null,
      onToggle = null,
      options = null;

  final String title;
  final IconData? icon;
  final bool? on;
  final ValueChanged<bool>? onToggle;
  final List<FilterOption>? options;
  final String? value;
  final VoidCallback? onOpen;
}

/// The single "Filter" button of a list screen. It sits at the far right of the toolbar, shows how many filters are on,
/// and opens a sheet with every filter and a "Clear" action. `entries` and `active` are read again after every tap.
class FilterButton extends StatelessWidget {
  const FilterButton({super.key, required this.entries, required this.active, required this.onClear});
  final List<FilterEntry> Function() entries;
  final int Function() active;
  final VoidCallback onClear;

  Future<void> _open(BuildContext context) async {
    FilterEntry? next;
    await showModalBottomSheet<void>(
      context: context,
      showDragHandle: true,
      isScrollControlled: true,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setSheet) {
          void run(VoidCallback f) {
            f();
            setSheet(() {});
          }

          return SafeArea(
            child: ConstrainedBox(
              constraints: BoxConstraints(maxHeight: MediaQuery.sizeOf(ctx).height * .8),
              child: ListView(
                shrinkWrap: true,
                children: [
                  Padding(
                    padding: const EdgeInsets.fromLTRB(Sp.xl, 0, Sp.sm, Sp.sm),
                    child: Row(
                      children: [
                        Expanded(child: Text('Filter', style: Ty.screenTitle.copyWith(color: Wa.text(ctx)))),
                        TextButton(onPressed: active() == 0 ? null : () => run(onClear), child: const Text('Clear')),
                      ],
                    ),
                  ),
                  for (final e in entries())
                    if (e.on != null)
                      SwitchListTile(
                        secondary: e.icon == null ? null : Icon(e.icon, color: Wa.muted(ctx)),
                        title: Text(e.title),
                        value: e.on!,
                        onChanged: (v) => run(() => e.onToggle!(v)),
                      )
                    else if (e.options != null)
                      Padding(
                        padding: const EdgeInsets.fromLTRB(Sp.xl, Sp.sm, Sp.xl, Sp.xs),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(e.title, style: Ty.caption.copyWith(color: Wa.muted(ctx), fontWeight: FontWeight.w700)),
                            Wrap(
                              spacing: Sp.sm,
                              children: [for (final o in e.options!) FilterPill(label: o.label, selected: o.selected, color: o.color, onTap: () => run(o.onTap))],
                            ),
                          ],
                        ),
                      )
                    else
                      ListTile(
                        leading: e.icon == null ? null : Icon(e.icon, color: Wa.muted(ctx)),
                        title: Text(e.title),
                        subtitle: e.value == null ? null : Text(e.value!, style: const TextStyle(color: Wa.accent)),
                        trailing: const Icon(Icons.chevron_right_rounded),
                        onTap: () {
                          next = e;
                          Navigator.pop(ctx);
                        },
                      ),
                  const SizedBox(height: Sp.md),
                ],
              ),
            ),
          );
        },
      ),
    );
    next?.onOpen?.call();
  }

  @override
  Widget build(BuildContext context) {
    final n = active();
    return OutlinedButton.icon(
      onPressed: () => _open(context),
      icon: const Icon(Icons.tune_rounded, size: 18),
      label: Text(n > 0 ? 'Filter  $n' : 'Filter'),
      style: OutlinedButton.styleFrom(
        minimumSize: const Size(0, Sp.touch),
        foregroundColor: n > 0 ? Wa.accent : Wa.muted(context),
        side: BorderSide(color: n > 0 ? Wa.accent : Wa.border(context)),
      ),
    );
  }
}

/// Toolbar row under the search bar: a short summary on the left, the Filter button at the far right.
class FilterBar extends StatelessWidget {
  const FilterBar({super.key, required this.summary, required this.button});
  final String summary;
  final FilterButton button;

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.fromLTRB(Sp.side, 4, Sp.side, 4),
    child: Row(
      children: [
        Expanded(child: Text(summary, maxLines: 1, overflow: TextOverflow.ellipsis, style: Ty.small.copyWith(color: Wa.muted(context), fontWeight: FontWeight.w600))),
        button,
      ],
    ),
  );
}
