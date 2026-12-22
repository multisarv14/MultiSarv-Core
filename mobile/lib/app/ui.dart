import 'package:flutter/material.dart';

import '../features/conversation/widgets/avatar.dart';
import '../features/notifications/notifications_view.dart';
import '../features/profile/profile_view.dart';
import '../services/session_service.dart';
import 'locator.dart';
import 'theme.dart';

/// Shared UI building blocks. UI only — every widget takes the existing callbacks from the screen.

/// Round account avatar (opens the Account screen). Used on the right of every main screen's search bar.
class AccountAvatar extends StatelessWidget {
  const AccountAvatar({super.key, this.radius = 16});
  final double radius;

  @override
  Widget build(BuildContext context) {
    final me = locator<SessionService>().me;
    final name = me.name.isEmpty ? me.email : me.name;
    return Semantics(
      button: true,
      label: 'Account',
      child: InkResponse(
        onTap: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => const ProfileView())),
        radius: Sp.touch / 2,
        child: SizedBox(
          width: Sp.touch,
          height: Sp.touch,
          child: Center(child: Avatar(name: name, seed: me.uid, radius: radius)),
        ),
      ),
    );
  }
}

/// Top bar of a main screen: one rounded search bar, the bell and the account avatar on the right.
/// Pass [onChanged] / [controller] for a real field, or [onTap] to make it a read-only button.
class SearchTopBar extends StatelessWidget implements PreferredSizeWidget {
  const SearchTopBar({super.key, required this.hint, this.controller, this.onChanged, this.onTap, this.bell = true, this.bottom, this.actions = const []});
  final String hint;
  final TextEditingController? controller;
  final ValueChanged<String>? onChanged;
  final VoidCallback? onTap;
  final bool bell;
  final PreferredSizeWidget? bottom;
  final List<Widget> actions;

  static const _bar = 64.0;

  @override
  Size get preferredSize => Size.fromHeight(_bar + (bottom?.preferredSize.height ?? 0));

  @override
  Widget build(BuildContext context) {
    final muted = Wa.muted(context);
    return Material(
      color: Wa.bg(context),
      child: SafeArea(
        bottom: false,
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            SizedBox(
              height: _bar,
              child: Padding(
                padding: const EdgeInsets.fromLTRB(Sp.side, 8, Sp.sm, 8),
                child: Container(
                  decoration: BoxDecoration(color: Wa.surface2(context), borderRadius: BorderRadius.circular(Rad.pill)),
                  padding: const EdgeInsets.only(left: Sp.lg, right: 4),
                  child: Row(
                    children: [
                      Icon(Icons.search_rounded, color: muted, size: 22),
                      const SizedBox(width: Sp.md),
                      Expanded(
                        child: onTap != null
                            ? InkWell(
                                onTap: onTap,
                                child: SizedBox(height: 48, child: Align(alignment: Alignment.centerLeft, child: Text(hint, style: Ty.body.copyWith(color: muted)))),
                              )
                            : TextField(
                                controller: controller,
                                onChanged: onChanged,
                                textInputAction: TextInputAction.search,
                                style: Ty.body.copyWith(color: Wa.text(context)),
                                decoration: InputDecoration(
                                  hintText: hint,
                                  filled: false,
                                  isDense: true,
                                  border: InputBorder.none,
                                  enabledBorder: InputBorder.none,
                                  focusedBorder: InputBorder.none,
                                  contentPadding: const EdgeInsets.symmetric(vertical: 14),
                                ),
                              ),
                      ),
                      ...actions,
                      if (bell) const NotificationBell(),
                      const AccountAvatar(),
                    ],
                  ),
                ),
              ),
            ),
            ?bottom,
          ],
        ),
      ),
    );
  }
}

/// Plain top bar for a second-level screen: back arrow, one title, optional actions. Light, no dark header.
AppBar subBar(BuildContext context, String title, {List<Widget>? actions, PreferredSizeWidget? bottom, Widget? titleWidget}) => AppBar(
  titleSpacing: 0,
  title: titleWidget ?? Text(title, style: Ty.screenTitle.copyWith(color: Wa.text(context))),
  actions: actions,
  bottom: bottom,
);

/// One list row: round avatar, title, up to 2 short lines, date (or any trailing widget) on the right.
class AppRow extends StatelessWidget {
  const AppRow({super.key, required this.leading, required this.title, this.titleLines = 1, this.lines = const [], this.trailing, this.trailingBottom, this.footer, this.onTap, this.onLongPress, this.bold = false, this.divider = true});

  /// Optional action area under the text lines (e.g. Make Live / Back to work).
  final Widget? footer;

  /// Round avatar / logo, 40dp (radius 20 / size 40).
  final Widget leading;
  final Widget title;

  /// Title lines (1 in most lists, 2 for ticket titles).
  final int titleLines;
  final List<Widget> lines;

  /// Top-right (usually the date).
  final Widget? trailing;

  /// Below the date (badge, unread count).
  final Widget? trailingBottom;
  final VoidCallback? onTap;
  final VoidCallback? onLongPress;
  final bool bold;
  final bool divider;

  @override
  Widget build(BuildContext context) {
    return InkWell(
      onTap: onTap,
      onLongPress: onLongPress,
      child: Container(
        constraints: const BoxConstraints(minHeight: 56),
        padding: const EdgeInsets.symmetric(horizontal: Sp.side, vertical: Sp.sm),
        decoration: divider ? BoxDecoration(border: Border(bottom: BorderSide(color: Wa.border(context).withValues(alpha: .6)))) : null,
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            leading,
            const SizedBox(width: Sp.md),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  DefaultTextStyle.merge(
                    style: Ty.title.copyWith(color: Wa.text(context), fontWeight: bold ? FontWeight.w700 : FontWeight.w500),
                    maxLines: titleLines,
                    overflow: TextOverflow.ellipsis,
                    child: title,
                  ),
                  for (final l in lines.take(2))
                    Padding(
                      padding: const EdgeInsets.only(top: 2),
                      child: DefaultTextStyle.merge(style: Ty.caption.copyWith(color: Wa.muted(context)), maxLines: 1, overflow: TextOverflow.ellipsis, child: l),
                    ),
                  if (footer != null) footer!,
                ],
              ),
            ),
            if (trailing != null || trailingBottom != null) ...[
              const SizedBox(width: Sp.sm),
              // At 320 dp / large font a wide pill must not squeeze the title to nothing: cap the right side at 45% of the width.
              ConstrainedBox(
                constraints: BoxConstraints(maxWidth: MediaQuery.sizeOf(context).width * .45),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.end,
                  children: [
                    if (trailing != null) DefaultTextStyle.merge(style: Ty.small.copyWith(color: Wa.muted(context)), child: trailing!),
                    if (trailingBottom != null) Padding(padding: const EdgeInsets.only(top: 6), child: trailingBottom),
                  ],
                ),
              ),
            ],
          ],
        ),
      ),
    );
  }
}

/// The one floating action button style: extended, accent, 16px radius. Leaves room under the last row via [fabClearance].
class AppFab extends StatelessWidget {
  const AppFab({super.key, required this.label, required this.icon, required this.onPressed, this.heroTag});
  final String label;
  final IconData icon;
  final VoidCallback? onPressed;
  final Object? heroTag;

  @override
  Widget build(BuildContext context) => FloatingActionButton.extended(heroTag: heroTag, onPressed: onPressed, icon: Icon(icon), label: Text(label));
}

/// Bottom padding for scrollables so the floating button never covers the last row.
const fabClearance = 96.0;

/// Small uppercase section label (Settings, Access ...).
class SectionLabel extends StatelessWidget {
  const SectionLabel(this.text, {super.key, this.trailing});
  final String text;
  final Widget? trailing;

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.fromLTRB(Sp.side, Sp.xl, Sp.side, Sp.sm),
    child: Row(
      children: [
        Expanded(child: Text(text.toUpperCase(), style: Ty.label.copyWith(color: Wa.muted(context)))),
        ?trailing,
      ],
    ),
  );
}

/// Empty list / empty section.
class EmptyState extends StatelessWidget {
  const EmptyState({super.key, required this.icon, required this.title, this.body, this.action});
  final IconData icon;
  final String title;
  final String? body;
  final Widget? action;

  @override
  Widget build(BuildContext context) => Center(
    child: Padding(
      padding: const EdgeInsets.symmetric(horizontal: 32, vertical: 40),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Container(
            width: 64,
            height: 64,
            decoration: BoxDecoration(color: Wa.accent.withValues(alpha: .1), shape: BoxShape.circle),
            child: Icon(icon, size: 30, color: Wa.accent),
          ),
          const SizedBox(height: Sp.lg),
          Text(title, textAlign: TextAlign.center, style: Ty.title.copyWith(color: Wa.text(context))),
          if (body != null) ...[
            const SizedBox(height: 6),
            Text(body!, textAlign: TextAlign.center, style: Ty.body.copyWith(color: Wa.muted(context))),
          ],
          if (action != null) ...[const SizedBox(height: Sp.lg), action!],
        ],
      ),
    ),
  );
}

/// Loading state.
class LoadingState extends StatelessWidget {
  const LoadingState({super.key});

  @override
  Widget build(BuildContext context) => const Center(
    child: Padding(padding: EdgeInsets.all(32), child: CircularProgressIndicator(strokeWidth: 3)),
  );
}

/// Error state: short readable card with an optional retry / detail action.
class ErrorCard extends StatelessWidget {
  const ErrorCard({super.key, required this.title, this.message, this.onRetry, this.action});
  final String title;
  final String? message;
  final VoidCallback? onRetry;

  /// Extra action (for example "Show log").
  final Widget? action;

  @override
  Widget build(BuildContext context) {
    final err = Theme.of(context).colorScheme.error;
    return Container(
      margin: const EdgeInsets.symmetric(horizontal: Sp.side, vertical: Sp.sm),
      padding: const EdgeInsets.all(Sp.lg),
      decoration: BoxDecoration(
        color: err.withValues(alpha: .08),
        borderRadius: BorderRadius.circular(Rad.lg),
        border: Border.all(color: err.withValues(alpha: .25)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Icon(Icons.error_outline_rounded, size: 20, color: err),
              const SizedBox(width: Sp.sm),
              Expanded(child: Text(title, style: Ty.title.copyWith(color: Wa.text(context)))),
            ],
          ),
          if (message != null && message!.isNotEmpty) ...[
            const SizedBox(height: 6),
            Text(message!, style: Ty.body.copyWith(color: Wa.muted(context))),
          ],
          if (onRetry != null || action != null) ...[
            const SizedBox(height: Sp.sm),
            Row(children: [if (onRetry != null) TextButton(onPressed: onRetry, child: const Text('Retry')), ?action]),
          ],
        ],
      ),
    );
  }
}

/// Header of every bottom sheet: title (and optional subtitle), same padding everywhere.
class SheetHeader extends StatelessWidget {
  const SheetHeader(this.title, {super.key, this.subtitle});
  final String title;
  final String? subtitle;

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.fromLTRB(Sp.xl, 0, Sp.xl, Sp.md),
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(title, style: Ty.screenTitle.copyWith(color: Wa.text(context))),
        if (subtitle != null) ...[
          const SizedBox(height: 2),
          Text(subtitle!, style: Ty.caption.copyWith(color: Wa.muted(context))),
        ],
      ],
    ),
  );
}

/// Row inside a bottom sheet / menu (44px+ target, icon on the left).
class SheetOption extends StatelessWidget {
  const SheetOption({super.key, this.icon, this.leading, required this.label, required this.onTap, this.subtitle, this.danger = false, this.selected = false})
    : assert(icon != null || leading != null);
  final IconData? icon;

  /// Custom left widget (e.g. a project logo); replaces [icon].
  final Widget? leading;
  final String label;
  final String? subtitle;
  final VoidCallback? onTap;
  final bool danger;
  final bool selected;

  @override
  Widget build(BuildContext context) {
    final c = danger ? Theme.of(context).colorScheme.error : Wa.text(context);
    return ListTile(
      onTap: onTap,
      leading: leading ?? Icon(icon, color: danger ? c : (selected ? Wa.accent : Wa.muted(context))),
      title: Text(label, style: Ty.title.copyWith(color: c, fontWeight: FontWeight.w500)),
      subtitle: subtitle == null ? null : Text(subtitle!, style: Ty.caption.copyWith(color: Wa.muted(context))),
      trailing: selected ? const Icon(Icons.check_rounded, color: Wa.accent) : null,
    );
  }
}

/// Small coloured status / tag pill used on lists and detail pages.
class Tag extends StatelessWidget {
  const Tag(this.text, this.color, {super.key});
  final String text;
  final Color color;

  @override
  Widget build(BuildContext context) => Container(
    padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 3),
    decoration: BoxDecoration(color: color.withValues(alpha: .14), borderRadius: BorderRadius.circular(Rad.pill)),
    child: Text(text, style: Ty.small.copyWith(color: color, fontWeight: FontWeight.w700)),
  );
}

/// Filter chip row item: 44px touch height, same look in every list.
class FilterPill extends StatelessWidget {
  const FilterPill({super.key, required this.label, required this.selected, required this.onTap, this.icon, this.color, this.compact = false});

  /// Smaller pill (about 30px high) so more of the list fits on screen.
  final bool compact;
  final String label;
  final bool selected;
  final VoidCallback onTap;
  final IconData? icon;
  final Color? color;

  @override
  Widget build(BuildContext context) {
    final c = color ?? Wa.accent;
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(Rad.pill),
      child: ConstrainedBox(
        constraints: BoxConstraints(minHeight: compact ? 32 : Sp.touch),
        child: Center(
          child: AnimatedContainer(
            duration: const Duration(milliseconds: 180),
            padding: EdgeInsets.symmetric(horizontal: compact ? 10 : 14, vertical: compact ? 4 : 8),
            decoration: BoxDecoration(
              color: selected ? c.withValues(alpha: .14) : Colors.transparent,
              borderRadius: BorderRadius.circular(Rad.pill),
              border: Border.all(color: selected ? c : Wa.border(context)),
            ),
            child: Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                if (icon != null) ...[Icon(icon, size: 16, color: selected ? c : Wa.muted(context)), const SizedBox(width: 6)],
                Text(label, style: Ty.caption.copyWith(fontWeight: FontWeight.w600, color: selected ? c : Wa.muted(context))),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
