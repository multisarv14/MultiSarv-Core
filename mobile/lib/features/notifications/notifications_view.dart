import 'package:flutter/material.dart';

import '../../app/locator.dart';
import '../../app/theme.dart';
import '../../app/ui.dart';
import '../../core/backend.dart';
import '../../core/ist.dart';
import '../../data/inbox_repository.dart';
import '../tickets/ticket_detail_view.dart';

/// App bar cha bell — web `CoreNotificationBell` sarkha: na-vachlelyancha akda, tap → list.
class NotificationBell extends StatelessWidget {
  const NotificationBell({super.key});

  @override
  Widget build(BuildContext context) {
    final inbox = locator<InboxRepository>();
    return ValueListenableBuilder<List<InboxItem>?>(
      valueListenable: inbox.items,
      builder: (context, _, _) {
        final n = inbox.unread;
        return IconButton(
          tooltip: 'Notifications',
          onPressed: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => const NotificationsView())),
          icon: Badge(
            isLabelVisible: n > 0,
            backgroundColor: Colors.redAccent,
            label: Text(n > 9 ? '9+' : '$n'),
            child: Icon(n > 0 ? Icons.notifications_rounded : Icons.notifications_none_rounded),
          ),
        );
      },
    );
  }
}

/// Notifications — tickets (create / status / assign / comment / mention) ani Super Admin notices.
class NotificationsView extends StatelessWidget {
  const NotificationsView({super.key});

  Future<void> _open(BuildContext context, InboxItem n) async {
    final inbox = locator<InboxRepository>();
    if (!n.isRead) inbox.markRead(n.id).catchError((Object _) {});
    final ticketId = n.ticketId;
    if (ticketId != null) {
      await Navigator.of(context).push(MaterialPageRoute(builder: (_) => TicketDetailView(id: ticketId)));
      return;
    }
    // Notice — purna text.
    await showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      builder: (ctx) => SafeArea(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            SheetHeader(n.title, subtitle: _meta(n).isEmpty ? null : _meta(n)),
            Flexible(
              child: SingleChildScrollView(
                padding: const EdgeInsets.fromLTRB(Sp.xl, Sp.xs, Sp.xl, Sp.xl),
                child: SelectableText(n.body, style: Ty.body.copyWith(color: Wa.text(ctx), fontSize: 15)),
              ),
            ),
          ],
        ),
      ),
    );
  }

  static String _meta(InboxItem n) {
    final at = n.at;
    final when = at == null ? '' : istDateTime(at);
    return [if (n.byName.isNotEmpty) n.byName, if (when.isNotEmpty) when].join(' · ');
  }

  @override
  Widget build(BuildContext context) {
    final inbox = locator<InboxRepository>();
    return Scaffold(
      appBar: subBar(
        context,
        'Notifications',
        actions: [
          ValueListenableBuilder<List<InboxItem>?>(
            valueListenable: inbox.items,
            builder: (context, _, _) => inbox.unread == 0
                ? const SizedBox.shrink()
                : TextButton.icon(
                    onPressed: () => inbox.markAllRead().catchError((Object e) {
                      if (context.mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(errorText(e))));
                    }),
                    icon: const Icon(Icons.done_all_rounded, size: 18),
                    label: const Text('Mark all read'),
                  ),
          ),
          const SizedBox(width: 4),
        ],
      ),
      body: ValueListenableBuilder<Object?>(
        valueListenable: inbox.error,
        builder: (context, err, _) => ValueListenableBuilder<List<InboxItem>?>(
          valueListenable: inbox.items,
          builder: (context, items, _) {
            if (items == null && err != null) return Center(child: ErrorCard(title: "Couldn't load notifications", message: errorText(err)));
            if (items == null) return const LoadingState();
            if (items.isEmpty) return const EmptyState(icon: Icons.notifications_none_rounded, title: "You're all caught up.");
            return ListView.builder(
              itemCount: items.length,
              itemBuilder: (context, i) {
                final n = items[i];
                final lines = n.body.split('\n').where((l) => l.trim().isNotEmpty).take(2).toList();
                final at = n.at;
                return AppRow(
                  onTap: () => _open(context, n),
                  bold: !n.isRead,
                  leading: CircleAvatar(
                    radius: 20,
                    backgroundColor: Wa.accent.withValues(alpha: .12),
                    foregroundColor: Wa.accent,
                    child: Icon(n.ticketId != null ? Icons.confirmation_number_outlined : Icons.campaign_outlined, size: 20),
                  ),
                  title: Text(n.title),
                  lines: [
                    for (final l in lines) Text(l),
                    if (lines.isEmpty && n.byName.isNotEmpty) Text(n.byName),
                  ],
                  trailing: at == null ? null : Text(istClockOrDay(at)),
                  trailingBottom: n.isRead ? null : const Icon(Icons.circle, size: 9, color: Wa.accent),
                );
              },
            );
          },
        ),
      ),
    );
  }
}
