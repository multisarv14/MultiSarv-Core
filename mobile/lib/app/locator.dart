import 'package:flutter/widgets.dart';
import 'package:get_it/get_it.dart';

import '../data/chat_repository.dart';
import '../data/corporate_repository.dart';
import '../data/drive_repository.dart';
import '../data/inbox_repository.dart';
import '../data/project_repository.dart';
import '../data/ticket_repository.dart';
import '../services/call_service.dart';
import '../services/push_service.dart';
import '../services/session_service.dart';

final locator = GetIt.instance;

/// Push tap / kuthunahi navigation sathi.
final navigatorKey = GlobalKey<NavigatorState>();

/// Home tab — see the tab* indexes below (a push tap changes it).
final homeTab = ValueNotifier<int>(0);

/// Home summary card tap: the Dev tickets list shows only this status (`TicketStatus.name`), then clears it. null = nothing asked.
final devStatusRequest = ValueNotifier<String?>(null);

/// Bottom-bar tab indexes (same names / order as the web menu: Home, Sarvi, Projects, Tickets, then Chats).
/// The Sarvi button sits between Home and Projects and is not a tab. Account opens from the avatar.
const tabHome = 0, tabChats = 1, tabTickets = 2, tabProjects = 3;

void setupLocator() {
  locator
    ..registerLazySingleton(SessionService.new)
    ..registerLazySingleton(ChatRepository.new)
    ..registerLazySingleton(TicketRepository.new)
    ..registerLazySingleton(InboxRepository.new)
    ..registerLazySingleton(ProjectRepository.new, dispose: (r) => r.stop())
    ..registerLazySingleton(CorporateRepository.new)
    ..registerLazySingleton(DriveRepository.new)
    ..registerLazySingleton(PushService.new)
    ..registerLazySingleton(CallService.new);
}
