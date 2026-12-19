import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/material.dart';
import 'package:stacked/stacked.dart';

import 'app/env_switch.dart';
import 'app/locator.dart';
import 'app/motion.dart';
import 'app/theme.dart';
import 'features/home/home_view.dart';
import 'features/test/test_mode_view.dart';
import 'features/login/login_view.dart';
import 'firebase_options.dart';
import 'services/push_service.dart';
import 'services/session_service.dart';
import 'core/env.dart';

/// MultiSarv Core — Internal Chat ani Tickets (web panel chi phone app).
Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  await Firebase.initializeApp(options: DefaultFirebaseOptions.currentPlatform);
  // App band astana chat push → ✓✓ delivered.
  FirebaseMessaging.onBackgroundMessage(firebaseBackgroundPush);
  await AppEnv.load();
  setupLocator();
  await themeController.load();
  runApp(const MultisarvApp());
}

class MultisarvApp extends StatelessWidget {
  const MultisarvApp({super.key});

  @override
  Widget build(BuildContext context) {
    return ValueListenableBuilder(
      valueListenable: themeController,
      builder: (context, mode, _) => MaterialApp(
        title: 'MultiSarv Core',
        debugShowCheckedModeBanner: false,
        navigatorKey: navigatorKey,
        themeMode: mode,
        theme: buildTheme(Brightness.light),
        darkTheme: buildTheme(Brightness.dark),
        // Live ⇄ Test switch nantar navin gate (juna session / state nako).
        home: ValueListenableBuilder(valueListenable: envGeneration, builder: (_, g, _) => _Gate(key: ValueKey(g))),
        // Test mode: varti nehami naranji patti. Switch cha animation sagalyanvar.
        builder: (context, child) => EnvTransitionHost(
          child: ValueListenableBuilder(valueListenable: envGeneration, builder: (_, _, _) => AppEnv.test ? TestModeFrame(child: child!) : child!),
        ),
      ),
    );
  }
}

/// Login asel tar home (chats / tickets), nahi tar login.
class _Gate extends StatelessWidget {
  const _Gate({super.key});

  @override
  Widget build(BuildContext context) {
    return ViewModelBuilder<_GateModel>.reactive(
      viewModelBuilder: _GateModel.new,
      builder: (context, vm, _) => AnimatedSwitcher(
        duration: const Duration(milliseconds: 400),
        switchInCurve: easeOutSoft,
        child: switch (vm.state) {
          SessionState.loading => const _Splash(),
          SessionState.signedOut => const LoginView(),
          SessionState.offline => _Offline(onRetry: vm.retry),
          // Navin user = navin home (juna state nako).
          SessionState.signedIn => HomeView(key: ValueKey(vm.uid)),
          SessionState.testEmpty => const TestEmptyView(),
        },
      ),
    );
  }
}

/// App opening / checking the session — both animated logos: Core ring + Sarvi star.
class _Splash extends StatelessWidget {
  const _Splash();

  @override
  Widget build(BuildContext context) => const Scaffold(
    body: Center(
      child: Row(mainAxisSize: MainAxisSize.min, children: [Logo(size: 72), SizedBox(width: Sp.xl), SarviLogo(size: 72)]),
    ),
  );
}

/// Login ahe pan pahilyanda profile anta ala nahi (net nahi) — logout na karta Retry.
class _Offline extends StatelessWidget {
  const _Offline({required this.onRetry});
  final VoidCallback onRetry;

  @override
  Widget build(BuildContext context) => Scaffold(
    body: SafeArea(
      child: Center(
        child: Padding(
          padding: const EdgeInsets.all(Sp.xl),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              const Logo(size: 56),
              const SizedBox(height: Sp.xl),
              Text("Can't reach MultiSarv Core", style: Ty.screenTitle.copyWith(color: Wa.text(context))),
              const SizedBox(height: Sp.sm),
              Text('Check your internet connection and try again.', textAlign: TextAlign.center, style: Ty.body.copyWith(color: Wa.muted(context))),
              const SizedBox(height: Sp.xl),
              FilledButton.icon(onPressed: onRetry, icon: const Icon(Icons.refresh_rounded), label: const Text('Retry')),
            ],
          ),
        ),
      ),
    ),
  );
}

class _GateModel extends ReactiveViewModel {
  final _session = locator<SessionService>();

  SessionState get state => _session.state;
  String get uid => _session.me.uid;

  void retry() => _session.retry();

  @override
  List<ListenableServiceMixin> get listenableServices => [_session];
}
