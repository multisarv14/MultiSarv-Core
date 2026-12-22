import 'package:flutter/material.dart';

import '../../app/locator.dart';
import '../../app/theme.dart';
import '../../data/inbox_repository.dart';
import '../../services/call_service.dart';
import '../../services/push_service.dart';
import '../../services/session_service.dart';
import '../ceo/ceo_view.dart';
import '../chats/chats_view.dart';
import '../dashboard/dashboard_view.dart';
import '../projects/projects_view.dart';
import '../tickets/ticket_detail_view.dart';
import '../tickets/tickets_view.dart';

/// After login — bottom tabs: Home, Chats, (Sarvi), Tickets (Dev / Client), Projects. Account opens from the avatar.
class HomeView extends StatefulWidget {
  const HomeView({super.key});

  @override
  State<HomeView> createState() => _HomeViewState();
}

class _HomeViewState extends State<HomeView> {
  @override
  void initState() {
    super.initState();
    homeTab.value = tabHome;
    // Calls — incoming aika (native ring), app band astana uchallela call joda.
    locator<CallService>().start(locator<SessionService>().me.uid);
    // Bell (ticket / notice inbox) — sagle tabs ekach listener vachtat.
    locator<InboxRepository>().start(locator<SessionService>().me.uid);
    // Push tap (ticket assign) — Tickets tab + to ticket. Chats `init` push start karnya aadhi set.
    locator<PushService>().onOpenTicket = (id) {
      homeTab.value = tabTickets;
      navigatorKey.currentState
        ?..popUntil((r) => r.isFirst)
        ..push(MaterialPageRoute(builder: (_) => TicketDetailView(id: id)));
    };
  }

  @override
  void dispose() {
    locator<CallService>().stop();
    locator<InboxRepository>().stop();
    super.dispose();
  }

  // Order: Home, Chats, (Sarvi), Tickets, Projects. Indexes match tabHome/tabChats/tabTickets/tabProjects in locator.dart.
  static const _tabs = [
    (Icons.home_outlined, Icons.home_rounded, 'Home'),
    (Icons.chat_bubble_outline_rounded, Icons.chat_bubble_rounded, 'Chats'),
    (Icons.confirmation_number_outlined, Icons.confirmation_number_rounded, 'Tickets'),
    (Icons.folder_copy_outlined, Icons.folder_copy_rounded, 'Projects'),
  ];

  /// Sarvi button sits in the centre, after Home and Chats — super admin only.
  /// One tap = a new, empty Sarvi chat.
  static const _sarviSlot = 2;

  void _openSarvi() => Navigator.of(context).push(MaterialPageRoute(builder: (_) => const CeoView()));

  @override
  Widget build(BuildContext context) {
    final sarvi = locator<SessionService>().me.superAdmin;
    return ValueListenableBuilder<int>(
      valueListenable: homeTab,
      // System back on Chats / Tickets / Projects goes to Home first. Only Home itself lets the app close.
      builder: (context, tab, _) => PopScope(
        canPop: tab == tabHome,
        onPopInvokedWithResult: (didPop, _) {
          if (!didPop) homeTab.value = tabHome;
        },
        child: Scaffold(
        // Sagle tabs jivant (chat stream, tickets list scroll) — WhatsApp sarkha.
        body: IndexedStack(index: tab, children: const [DashboardView(), ChatsView(), TicketsView(), ProjectsView()]),
        bottomNavigationBar: NavigationBar(
          selectedIndex: sarvi && tab >= _sarviSlot ? tab + 1 : tab,
          labelBehavior: NavigationDestinationLabelBehavior.alwaysShow,
          onDestinationSelected: (i) {
            if (sarvi && i == _sarviSlot) return _openSarvi();
            homeTab.value = sarvi && i > _sarviSlot ? i - 1 : i;
          },
          destinations: [
            for (var n = 0; n < _tabs.length; n++) ...[
              if (sarvi && n == _sarviSlot) _SarviDestination(onTap: _openSarvi),
              NavigationDestination(
                icon: Icon(_tabs[n].$1),
                selectedIcon: Icon(_tabs[n].$2, color: Wa.accent),
                label: _tabs[n].$3,
              ),
            ],
          ],
        ),
        ),
      ),
    );
  }
}

/// Sarvi button for the bottom bar: the turning star only, no text label (DEV-000222), 48 dp (1.5 x the old 32).
/// Opens a new chat; never "selected". Screen readers read "Sarvi"; the touch area is the full tab (>= 44 dp).
class _SarviDestination extends StatelessWidget {
  const _SarviDestination({required this.onTap});
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) => Semantics(
    button: true,
    label: 'Sarvi',
    excludeSemantics: true,
    child: Tooltip(
      message: 'New Sarvi chat',
      child: InkResponse(
        onTap: onTap,
        containedInkWell: true,
        highlightShape: BoxShape.rectangle,
        child: const SizedBox(
          height: double.infinity,
          width: double.infinity,
          child: Center(child: SarviLogo(size: 48)),
        ),
      ),
    ),
  );
}
