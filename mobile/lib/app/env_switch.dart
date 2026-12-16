import 'dart:async';
import 'dart:math' as math;

import 'package:flutter/material.dart';

import '../core/env.dart';
import '../data/chat_repository.dart';
import '../data/corporate_repository.dart';
import '../data/inbox_repository.dart';
import '../data/project_repository.dart';
import '../data/ticket_repository.dart';
import '../services/call_service.dart';
import '../services/session_service.dart';
import 'locator.dart';
import 'theme.dart';

/// Live ⇄ Test switch — web `EnvTransition.tsx` sarkha.
///  1. tap chya jagetun rang pasarto (Test = naranji, Live = hirva), "LIVE → TEST" dakhavto
///  2. padyamage app aatach restart: services navin database var, home navin
///  3. session tayar zala ki padda punha tap chya jagi aakunchato
///
/// Pratyek restart la vadhto — `main.dart` madhe `_Gate` cha key (juna state nako).
final envGeneration = ValueNotifier<int>(0);

const _testA = Color(0xFFF97316), _testB = Color(0xFFD97706);
const _liveA = Color(0xFF10B981), _liveB = Color(0xFF0D9488);

class EnvTransitionHost extends StatefulWidget {
  const EnvTransitionHost({super.key, required this.child});
  final Widget child;

  @override
  State<EnvTransitionHost> createState() => _EnvTransitionHostState();
}

class _EnvTransitionHostState extends State<EnvTransitionHost> with TickerProviderStateMixin {
  late final _cover = AnimationController(vsync: this, duration: const Duration(milliseconds: 650), reverseDuration: const Duration(milliseconds: 600));
  bool? _to;
  Offset? _origin;
  bool _busy = false;

  @override
  void initState() {
    super.initState();
    AppEnv.onSwitch = _run;
  }

  @override
  void dispose() {
    if (AppEnv.onSwitch == _run) AppEnv.onSwitch = null;
    _cover.dispose();
    super.dispose();
  }

  Future<void> _run(bool on, Offset? from) async {
    if (_busy) return;
    _busy = true;
    setState(() => (_to = on, _origin = from));
    try {
      await _cover.forward(from: 0);
      final shown = Stopwatch()..start();
      await AppEnv.save(on);
      await _restart();
      // Navin session (profile) yeiparyant padda — kamit kami vachayla vel, jast 5s.
      final session = locator<SessionService>();
      final deadline = DateTime.now().add(const Duration(seconds: 5));
      while (session.state == SessionState.loading && DateTime.now().isBefore(deadline)) {
        await Future<void>.delayed(const Duration(milliseconds: 100));
      }
      final rest = 900 - shown.elapsedMilliseconds;
      if (rest > 0) await Future<void>.delayed(Duration(milliseconds: rest));
      if (mounted) await _cover.reverse();
    } finally {
      _busy = false;
      if (mounted) setState(() => _to = null);
    }
  }

  /// Juna database dharun thevnare services band karun navin; push (FCM) tasach rahto.
  Future<void> _restart() async {
    locator<CallService>().stop();
    locator<InboxRepository>().stop();
    locator<SessionService>().dispose();
    await locator.resetLazySingleton<SessionService>();
    await locator.resetLazySingleton<ChatRepository>();
    await locator.resetLazySingleton<TicketRepository>();
    await locator.resetLazySingleton<InboxRepository>();
    await locator.resetLazySingleton<ProjectRepository>();
    await locator.resetLazySingleton<CorporateRepository>();
    await locator.resetLazySingleton<CallService>();
    navigatorKey.currentState?.popUntil((r) => r.isFirst);
    homeTab.value = tabHome;
    envGeneration.value++;
    // Navin home ek frame madhe ubha rahu de.
    await WidgetsBinding.instance.endOfFrame;
  }

  @override
  Widget build(BuildContext context) {
    final to = _to;
    return Stack(
      textDirection: TextDirection.ltr,
      children: [
        widget.child,
        if (to != null)
          Positioned.fill(
            child: AnimatedBuilder(
              animation: _cover,
              builder: (context, _) {
                final size = MediaQuery.sizeOf(context);
                final o = _origin ?? size.center(Offset.zero);
                final far = math.sqrt(math.pow(math.max(o.dx, size.width - o.dx), 2) + math.pow(math.max(o.dy, size.height - o.dy), 2)) + 8;
                final t = Curves.easeInOutCubic.transform(_cover.value);
                final content = const Interval(.45, 1, curve: Curves.easeOutCubic).transform(_cover.value);
                return AbsorbPointer(
                  child: ClipPath(
                    clipper: _Circle(o, far * t),
                    child: Material(type: MaterialType.transparency, child: _Cover(test: to, reveal: content)),
                  ),
                );
              },
            ),
          ),
      ],
    );
  }
}

class _Circle extends CustomClipper<Path> {
  _Circle(this.center, this.radius);
  final Offset center;
  final double radius;

  @override
  Path getClip(Size size) => Path()..addOval(Rect.fromCircle(center: center, radius: radius));

  @override
  bool shouldReclip(_Circle old) => old.center != center || old.radius != radius;
}

/// Padda: gradient, halnare patte (test), pulse icon, "LIVE → TEST", naav.
class _Cover extends StatefulWidget {
  const _Cover({required this.test, required this.reveal});
  final bool test;

  /// 0 → 1: majkur var yeto.
  final double reveal;

  @override
  State<_Cover> createState() => _CoverState();
}

class _CoverState extends State<_Cover> with SingleTickerProviderStateMixin {
  late final _loop = AnimationController(vsync: this, duration: const Duration(milliseconds: 1200))..repeat();

  @override
  void dispose() {
    _loop.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final test = widget.test;
    final r = widget.reveal;
    final to = test ? Icons.science_rounded : Icons.sensors_rounded;
    final from = test ? Icons.sensors_rounded : Icons.science_rounded;
    const white = TextStyle(color: Colors.white);
    return DecoratedBox(
      decoration: BoxDecoration(
        gradient: LinearGradient(begin: Alignment.topLeft, end: Alignment.bottomRight, colors: test ? const [_testA, _testB] : const [_liveA, _liveB]),
      ),
      child: Stack(
        fit: StackFit.expand,
        children: [
          if (test) AnimatedBuilder(animation: _loop, builder: (_, _) => CustomPaint(painter: _Stripes(_loop.value))),
          Center(
            child: Opacity(
              opacity: r,
              child: Transform.translate(
                offset: Offset(0, 14 * (1 - r)),
                child: Transform.scale(
                  scale: .96 + .04 * r,
                  child: Padding(
                    padding: const EdgeInsets.symmetric(horizontal: 28),
                    child: Column(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        AnimatedBuilder(
                          animation: _loop,
                          builder: (_, child) {
                            final p = Curves.easeOut.transform(_loop.value);
                            return Stack(
                              alignment: Alignment.center,
                              clipBehavior: Clip.none,
                              children: [
                                Transform.scale(
                                  scale: 1 + .9 * p,
                                  child: Container(
                                    width: 80,
                                    height: 80,
                                    decoration: BoxDecoration(color: Colors.white.withValues(alpha: .25 * (1 - p)), borderRadius: BorderRadius.circular(24)),
                                  ),
                                ),
                                child!,
                              ],
                            );
                          },
                          child: Container(
                            width: 80,
                            height: 80,
                            decoration: BoxDecoration(
                              color: Colors.white.withValues(alpha: .2),
                              borderRadius: BorderRadius.circular(24),
                              border: Border.all(color: Colors.white.withValues(alpha: .4)),
                            ),
                            child: Transform.rotate(angle: -.45 * (1 - r), child: Icon(to, size: 38, color: Colors.white)),
                          ),
                        ),
                        const SizedBox(height: 20),
                        Container(
                          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 5),
                          decoration: BoxDecoration(color: Colors.black.withValues(alpha: .15), borderRadius: BorderRadius.circular(99)),
                          child: Row(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              Opacity(
                                opacity: .7,
                                child: Row(children: [Icon(from, size: 14, color: Colors.white), const SizedBox(width: 4), Text(test ? 'LIVE' : 'TEST', style: white.copyWith(fontSize: 11, fontWeight: FontWeight.w700, letterSpacing: 1.2))]),
                              ),
                              AnimatedBuilder(
                                animation: _loop,
                                builder: (_, _) => Transform.translate(
                                  offset: Offset(-2 + 5 * math.sin(_loop.value * math.pi), 0),
                                  child: const Padding(padding: EdgeInsets.symmetric(horizontal: 6), child: Icon(Icons.arrow_forward_rounded, size: 14, color: Colors.white)),
                                ),
                              ),
                              Icon(to, size: 14, color: Colors.white),
                              const SizedBox(width: 4),
                              Text(test ? 'TEST' : 'LIVE', style: white.copyWith(fontSize: 11, fontWeight: FontWeight.w700, letterSpacing: 1.2)),
                            ],
                          ),
                        ),
                        const SizedBox(height: 14),
                        Text(test ? 'Test mode' : 'Live mode', style: white.copyWith(fontSize: 32, fontWeight: FontWeight.w800, letterSpacing: -.8)),
                        const SizedBox(height: 8),
                        Text(
                          test ? 'Separate test database. Live data, real e-mails and push stay untouched.' : 'Back on live data.',
                          textAlign: TextAlign.center,
                          style: Ty.body.merge(white).copyWith(color: Colors.white.withValues(alpha: .88)),
                        ),
                      ],
                    ),
                  ),
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }
}

/// Halke tirke patte (test "work zone"), halu sarakatat.
class _Stripes extends CustomPainter {
  _Stripes(this.t);
  final double t;

  @override
  void paint(Canvas canvas, Size size) {
    const gap = 28.0;
    final paint = Paint()
      ..color = Colors.white.withValues(alpha: .08)
      ..strokeWidth = gap / 2;
    final shift = t * gap * 2;
    for (var x = -size.height - gap * 2 + shift; x < size.width + gap; x += gap * 2) {
      canvas.drawLine(Offset(x, size.height), Offset(x + size.height, 0), paint);
    }
  }

  @override
  bool shouldRepaint(_Stripes old) => old.t != t;
}
