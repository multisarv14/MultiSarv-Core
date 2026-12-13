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
import '../profile/profile_view.dart';
import '../projects/projects_view.dart';
import '../tickets/ticket_detail_view.dart';
import '../tickets/tickets_view.dart';

/// After login — bottom tabs: Home, (Sarvi), Projects, Tickets (Dev / Client), Chats, Profile.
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

  // Same names and order as the web menu: Home, Sarvi, Projects, Tickets. Chats and Profile come last.
  static const _tabs = [
    (Icons.home_outlined, Icons.home_rounded, 'Home'),
    (Icons.folder_copy_outlined, Icons.folder_copy_rounded, 'Projects'),
    (Icons.confirmation_number_outlined, Icons.confirmation_number_rounded, 'Tickets'),
    (Icons.chat_bubble_outline_rounded, Icons.chat_bubble_rounded, 'Chats'),
    (Icons.person_outline_rounded, Icons.person_rounded, 'Profile'),
  ];

  /// Sarvi button sits right after Home — super admin only, same as the Sarvi entry in Profile.
  /// One tap = a new, empty Sarvi chat.
  static const _sarviSlot = 1;

  void _openSarvi() => Navigator.of(context).push(MaterialPageRoute(builder: (_) => const CeoView()));

  @override
  Widget build(BuildContext context) {
    final sarvi = locator<SessionService>().me.superAdmin;
    return ValueListenableBuilder<int>(
      valueListenable: homeTab,
      builder: (context, tab, _) => Scaffold(
        // Sagle tabs jivant (chat stream, tickets list scroll) — WhatsApp sarkha.
        body: IndexedStack(index: tab, children: const [DashboardView(), ProjectsView(), TicketsView(), ChatsView(), ProfileView()]),
        bottomNavigationBar: NavigationBar(
          selectedIndex: sarvi && tab >= _sarviSlot ? tab + 1 : tab,
          backgroundColor: Wa.surface(context),
          indicatorColor: Wa.accent.withValues(alpha: .14),
          height: 66,
          labelBehavior: NavigationDestinationLabelBehavior.alwaysShow,
          onDestinationSelected: (i) {
            if (sarvi && i == _sarviSlot) return _openSarvi();
            homeTab.value = sarvi && i > _sarviSlot ? i - 1 : i;
          },
          destinations: [
            for (var n = 0; n < _tabs.length; n++) ...[
              if (sarvi && n == _sarviSlot) const _SarviDestination(),
              NavigationDestination(
                icon: Icon(_tabs[n].$1),
                selectedIcon: Icon(_tabs[n].$2, color: Wa.accent),
                label: _tabs[n].$3,
              ),
            ],
          ],
        ),
      ),
    );
  }
}

/// Big filled Sarvi button for the bottom bar (opens a new chat; never "selected").
class _SarviDestination extends StatelessWidget {
  const _SarviDestination();

  @override
  Widget build(BuildContext context) => NavigationDestination(
    tooltip: 'New Sarvi chat',
    icon: Container(
      width: 44,
      height: 34,
      decoration: BoxDecoration(
        gradient: const LinearGradient(colors: [Wa.logoFrom, Wa.logoTo]),
        borderRadius: BorderRadius.circular(17),
        boxShadow: [BoxShadow(color: Wa.accent.withValues(alpha: .35), blurRadius: 8, offset: const Offset(0, 2))],
      ),
      child: const Icon(Icons.auto_awesome_rounded, color: Colors.white, size: 20),
    ),
    label: 'Sarvi',
  );
}
