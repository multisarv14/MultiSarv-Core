import 'dart:math' as math;

import 'package:flutter/cupertino.dart' show CupertinoPageTransitionsBuilder;
import 'package:flutter/material.dart';
import 'package:flutter/services.dart' show SystemUiOverlayStyle;
import 'package:shared_preferences/shared_preferences.dart';

import 'motion.dart';

/// Web panel (`src/index.css`) che semantic tokens — light / dark donhi ithe.
/// Rang badalayche asel tar donhi kade (web + app) ekach vel badla.
class Wa {
  static const accent = Color(0xFF6366F1);
  static const accentFg = Colors.white;

  /// Logo gradient (`public/favicon.svg`).
  static const logoFrom = Color(0xFF6366F1);
  static const logoTo = Color(0xFF06B6D4);

  /// Web composer cha send button / reply bar (`#00a884`) — fakt composer madhe.
  static const green = Color(0xFF00A884);

  static bool _dark(BuildContext c) => Theme.of(c).brightness == Brightness.dark;
  static bool _onAccent(BuildContext c) => c.dependOnInheritedWidgetOfExactType<OnAccent>() != null;

  // Light mode: plain white page (Gmail-like). Cards / rows are separated by hairlines, not tinted grey.
  static Color bg(BuildContext c) => _dark(c) ? const Color(0xFF0B0D12) : Colors.white;
  static Color surface(BuildContext c) => _dark(c) ? const Color(0xFF12151D) : Colors.white;
  static Color surface2(BuildContext c) => _dark(c) ? const Color(0xFF191D28) : const Color(0xFFF1F3F9);
  static Color border(BuildContext c) => _dark(c) ? const Color(0xFF252A37) : const Color(0xFFE4E7EF);
  static Color text(BuildContext c) => _dark(c) ? const Color(0xFFE8EAF2) : const Color(0xFF0F1222);

  static Color chatBg(BuildContext c) => surface(c);
  static Color mine(BuildContext c) => accent;
  // Web: `bg-surface-2/60` + border.
  static Color theirs(BuildContext c) => surface2(c);
  // Web composer: patti nahi (wallpaper), pill `bg-surface`.
  static Color bar(BuildContext c) => surface2(c);
  static Color pill(BuildContext c) => surface(c);
  static Color muted(BuildContext c) => _onAccent(c) ? accentFg.withValues(alpha: .8) : (_dark(c) ? const Color(0xFF8A91A6) : const Color(0xFF646B80));
  static Color quote(BuildContext c) =>
      _onAccent(c) ? Colors.white.withValues(alpha: .15) : (_dark(c) ? Colors.white.withValues(alpha: .06) : Colors.black.withValues(alpha: .04));

  /// Web `Avatar` che gradient (`from-indigo-500 to-violet-500` …).
  static const _palette = [
    [Color(0xFF6366F1), Color(0xFF8B5CF6)],
    [Color(0xFF0EA5E9), Color(0xFF06B6D4)],
    [Color(0xFF10B981), Color(0xFF14B8A6)],
    [Color(0xFFF59E0B), Color(0xFFF97316)],
    [Color(0xFFF43F5E), Color(0xFFEC4899)],
    [Color(0xFFD946EF), Color(0xFFA855F7)],
  ];

  /// Web sarkhach hash (`h * 31 + code`, 32-bit) — eka user la donhi kade ekach rang.
  static List<Color> personGradient(String seed) {
    var h = 0;
    for (final u in seed.codeUnits) {
      h = (h * 31 + u).toSigned(32);
    }
    return _palette[h.abs() % _palette.length];
  }

  static Color person(String seed) => personGradient(seed).first;
}

/// Design tokens — spacing, radius and type scale in one place. Screens use these, not raw numbers.
class Sp {
  /// Left / right edge of every screen.
  static const side = 16.0;
  static const xs = 4.0;
  static const sm = 8.0;
  static const md = 12.0;
  static const lg = 16.0;
  static const xl = 24.0;

  /// Smallest touch target (44px).
  static const touch = 44.0;
  static const pageH = EdgeInsets.symmetric(horizontal: side);
}

class Rad {
  static const sm = 8.0;
  static const md = 12.0;
  static const lg = 16.0;
  static const sheet = 24.0;
  static const pill = 28.0;
}

/// Type scale. Colour comes from `Wa.text` / `Wa.muted` at the call site.
class Ty {
  // Sizes are sp and follow the system font size (no text scale clamp anywhere).
  /// Screen title 18sp.
  static const screenTitle = TextStyle(fontSize: 18, fontWeight: FontWeight.w600, letterSpacing: -.2);

  /// Home company name 20sp.
  static const hero = TextStyle(fontSize: 20, fontWeight: FontWeight.w700, letterSpacing: -.3);

  /// List title 14sp medium.
  static const title = TextStyle(fontSize: 14, fontWeight: FontWeight.w500, height: 1.3);

  /// Body 14sp.
  static const body = TextStyle(fontSize: 14, height: 1.4);

  /// Secondary text 12sp.
  static const caption = TextStyle(fontSize: 12, height: 1.35);

  /// Date / pill 11sp.
  static const small = TextStyle(fontSize: 11, height: 1.3);
  static const label = TextStyle(fontSize: 11, fontWeight: FontWeight.w700, letterSpacing: .5);

  /// Buttons, chips, tabs 13sp.
  static const control = TextStyle(fontSize: 13, fontWeight: FontWeight.w600);
}

/// Accent (mine) bubble chya aat — `Wa.muted` / `Wa.quote` pandhre hotat.
class OnAccent extends InheritedWidget {
  const OnAccent({super.key, required super.child});

  @override
  bool updateShouldNotify(OnAccent oldWidget) => false;
}

/// Light / dark / system — web sarkha `ms-theme` key (nasel tar system).
class ThemeController extends ValueNotifier<ThemeMode> {
  ThemeController() : super(ThemeMode.system);

  static const _key = 'ms-theme';

  Future<void> load() async {
    final v = (await SharedPreferences.getInstance()).getString(_key);
    value = v == 'dark' ? ThemeMode.dark : (v == 'light' ? ThemeMode.light : ThemeMode.system);
  }

  void set(ThemeMode mode) {
    value = mode;
    SharedPreferences.getInstance().then((p) => mode == ThemeMode.system ? p.remove(_key) : p.setString(_key, mode == ThemeMode.dark ? 'dark' : 'light'));
  }

  void toggle(BuildContext context) {
    final dark = Theme.of(context).brightness == Brightness.dark;
    value = dark ? ThemeMode.light : ThemeMode.dark;
    SharedPreferences.getInstance().then((p) => p.setString(_key, dark ? 'light' : 'dark'));
  }
}

final themeController = ThemeController();

/// Web header sarkha sun / moon button.
class ThemeToggle extends StatelessWidget {
  const ThemeToggle({super.key});

  @override
  Widget build(BuildContext context) {
    final dark = Theme.of(context).brightness == Brightness.dark;
    return IconButton(
      tooltip: 'Theme',
      icon: Icon(dark ? Icons.light_mode_outlined : Icons.dark_mode_outlined),
      onPressed: () => themeController.toggle(context),
    );
  }
}

/// Brand colours of the two logos (DEV-000212). Same as `public/favicon.svg` and web `BrandLogos.tsx`.
const _brandOrange = Color(0xFFFA8C04);
const _brandBlue = Color(0xFF0078F7);
const _brandYellow = Color(0xFFECB30F);
const _brandCyan = Color(0xFF07BFF1);
const _brandDeep = Color(0xFF0049F1);

/// MultiSarv Core logo — 4-colour ring. Static by default (lists, Projects, small sizes). With [animated]
/// (Login and Home only, DEV-000222) the ring turns once every 6 s and the centre dot pulses; it stays still
/// when the phone asks for no animation. Same drawing as `public/favicon.svg`.
class Logo extends StatefulWidget {
  const Logo({super.key, this.size = 36, this.animated = false});
  final double size;
  final bool animated;

  @override
  State<Logo> createState() => _LogoState();
}

class _LogoState extends State<Logo> with SingleTickerProviderStateMixin {
  AnimationController? _c;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    _sync();
  }

  @override
  void didUpdateWidget(Logo old) {
    super.didUpdateWidget(old);
    _sync();
  }

  void _sync() {
    final on = widget.animated && !MediaQuery.of(context).disableAnimations;
    if (on && _c == null) {
      _c = AnimationController(vsync: this, duration: const Duration(seconds: 6))..repeat();
    } else if (!on && _c != null) {
      _c!.dispose();
      _c = null;
    }
  }

  @override
  void dispose() {
    _c?.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final c = _c;
    final size = Size.square(widget.size);
    if (c == null) return CustomPaint(size: size, painter: _CoreLogoPainter(0));
    return AnimatedBuilder(animation: c, builder: (_, _) => CustomPaint(size: size, painter: _CoreLogoPainter(c.value)));
  }
}

class _CoreLogoPainter extends CustomPainter {
  _CoreLogoPainter(this.turn);

  /// 0..1 over one 6 s loop: the ring makes one full turn, the centre dot pulses twice (every 3 s).
  final double turn;

  @override
  void paint(Canvas canvas, Size size) {
    // 90x90 box, centre (45, 45): white disc r45, ring r28 stroke 9, hub r9.
    canvas.scale(size.width / 90);
    const c = Offset(45, 45);
    canvas.drawCircle(c, 45, Paint()..color = Colors.white);
    final ring = Rect.fromCircle(center: c, radius: 28);
    const quarter = 1.5707963267948966;
    const colors = [_brandOrange, _brandBlue, _brandYellow, _brandCyan];
    for (var i = 0; i < 4; i++) {
      canvas.drawArc(
        ring,
        -quarter + i * quarter + turn * 2 * math.pi,
        quarter,
        false,
        Paint()
          ..color = colors[i]
          ..style = PaintingStyle.stroke
          ..strokeWidth = 9,
      );
    }
    final pulse = 1 + 0.15 * (1 - math.cos(turn * 4 * math.pi));
    canvas.drawCircle(c, 9 * pulse, Paint()..color = _brandDeep);
  }

  @override
  bool shouldRepaint(_CoreLogoPainter old) => old.turn != turn;
}

/// Sarvi logo — 4-petal star turning once in 8 s. Static when [size] is small (< 24) or the phone asks for no animation.
class SarviLogo extends StatefulWidget {
  const SarviLogo({super.key, this.size = 24});
  final double size;

  @override
  State<SarviLogo> createState() => _SarviLogoState();
}

class _SarviLogoState extends State<SarviLogo> with SingleTickerProviderStateMixin {
  AnimationController? _c;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    _sync();
  }

  @override
  void didUpdateWidget(SarviLogo old) {
    super.didUpdateWidget(old);
    _sync();
  }

  void _sync() {
    final on = widget.size >= 24 && !MediaQuery.of(context).disableAnimations;
    if (on && _c == null) {
      _c = AnimationController(vsync: this, duration: const Duration(seconds: 8))..repeat();
    } else if (!on && _c != null) {
      _c!.dispose();
      _c = null;
    }
  }

  @override
  void dispose() {
    _c?.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final c = _c;
    final size = Size.square(widget.size);
    if (c == null) return CustomPaint(size: size, painter: _SarviLogoPainter(0));
    return AnimatedBuilder(animation: c, builder: (_, _) => CustomPaint(size: size, painter: _SarviLogoPainter(c.value)));
  }
}

class _SarviLogoPainter extends CustomPainter {
  _SarviLogoPainter(this.turn);
  final double turn;

  @override
  void paint(Canvas canvas, Size size) {
    canvas.scale(size.width / 90);
    const c = Offset(45, 45);
    canvas.drawCircle(c, 45, Paint()..color = Colors.white);
    canvas.save();
    canvas.translate(45, 45);
    canvas.rotate(turn * 6.283185307179586);
    canvas.translate(-45, -45);
    // One petal: tip (x, y), control point 1 on the way to the hub, control point 2 on the way back.
    void petal(double x, double y, double ax, double ay, double bx, double by, Color col) => canvas.drawPath(
      Path()
        ..moveTo(x, y)
        ..quadraticBezierTo(ax, ay, 45, 45)
        ..quadraticBezierTo(bx, by, x, y)
        ..close(),
      Paint()..color = col,
    );
    petal(45, 13, 54, 36, 36, 36, _brandOrange);
    petal(77, 45, 54, 54, 54, 36, _brandBlue);
    petal(45, 77, 36, 54, 54, 54, _brandYellow);
    petal(13, 45, 36, 36, 36, 54, _brandCyan);
    canvas.restore();
    canvas.drawCircle(c, 5, Paint()..color = _brandDeep);
  }

  @override
  bool shouldRepaint(_SarviLogoPainter old) => old.turn != turn;
}

ThemeData buildTheme(Brightness b) {
  final dark = b == Brightness.dark;
  final bg = dark ? const Color(0xFF0B0D12) : Colors.white;
  final surface = dark ? const Color(0xFF12151D) : Colors.white;
  final surface2 = dark ? const Color(0xFF191D28) : const Color(0xFFF1F3F9);
  final border = dark ? const Color(0xFF252A37) : const Color(0xFFE4E7EF);
  final text = dark ? const Color(0xFFE8EAF2) : const Color(0xFF0F1222);
  final muted = dark ? const Color(0xFF8A91A6) : const Color(0xFF646B80);

  final scheme = ColorScheme.fromSeed(seedColor: Wa.accent, brightness: b).copyWith(
    primary: Wa.accent,
    onPrimary: Wa.accentFg,
    surface: surface,
    onSurface: text,
    onSurfaceVariant: muted,
    surfaceContainerLowest: bg,
    surfaceContainerLow: surface,
    surfaceContainer: surface,
    surfaceContainerHigh: surface,
    surfaceContainerHighest: surface2,
    outline: border,
    outlineVariant: border,
  );
  return ThemeData(
    useMaterial3: true,
    colorScheme: scheme,
    // Type scale for built-in widgets (list tiles, dialogs, inputs) — same sizes as `Ty`.
    textTheme: const TextTheme(
      titleLarge: TextStyle(fontSize: 18, fontWeight: FontWeight.w600),
      titleMedium: TextStyle(fontSize: 14, fontWeight: FontWeight.w500),
      titleSmall: TextStyle(fontSize: 13, fontWeight: FontWeight.w500),
      bodyLarge: TextStyle(fontSize: 14),
      bodyMedium: TextStyle(fontSize: 14),
      bodySmall: TextStyle(fontSize: 12),
      labelLarge: TextStyle(fontSize: 13, fontWeight: FontWeight.w600),
      labelMedium: TextStyle(fontSize: 12),
      labelSmall: TextStyle(fontSize: 11),
    ).apply(bodyColor: text, displayColor: text),
    scaffoldBackgroundColor: bg,
    canvasColor: surface,
    dividerColor: border,
    dividerTheme: DividerThemeData(color: border, space: 1, thickness: 1),
    appBarTheme: AppBarTheme(
      backgroundColor: bg,
      foregroundColor: text,
      surfaceTintColor: Colors.transparent,
      elevation: 0,
      scrolledUnderElevation: 0,
      centerTitle: false,
      titleTextStyle: Ty.screenTitle.copyWith(color: text),
      systemOverlayStyle: dark ? SystemUiOverlayStyle.light : SystemUiOverlayStyle.dark,
    ),
    popupMenuTheme: PopupMenuThemeData(
      color: surface,
      surfaceTintColor: Colors.transparent,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(12),
        side: BorderSide(color: border),
      ),
    ),
    dialogTheme: DialogThemeData(
      backgroundColor: surface,
      surfaceTintColor: Colors.transparent,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(20)),
    ),
    snackBarTheme: SnackBarThemeData(
      behavior: SnackBarBehavior.floating,
      backgroundColor: dark ? const Color(0xFFE8EAF2) : const Color(0xFF0F1222),
      contentTextStyle: TextStyle(color: dark ? const Color(0xFF0F1222) : Colors.white, fontSize: 14),
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
    ),
    pageTransitionsTheme: const PageTransitionsTheme(
      builders: {TargetPlatform.android: SoftPageTransitions(), TargetPlatform.iOS: CupertinoPageTransitionsBuilder()},
    ),
    splashFactory: InkSparkle.splashFactory,
    bottomSheetTheme: BottomSheetThemeData(
      backgroundColor: surface,
      surfaceTintColor: Colors.transparent,
      showDragHandle: true,
      dragHandleColor: border,
      shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(24))),
    ),
    inputDecorationTheme: InputDecorationTheme(
      filled: true,
      // One input style: soft grey fill, 12px radius, hairline border, accent on focus.
      fillColor: surface2,
      hintStyle: TextStyle(color: muted.withValues(alpha: .85)),
      prefixIconColor: WidgetStateColor.resolveWith((st) => st.contains(WidgetState.focused) ? Wa.accent : muted),
      suffixIconColor: muted,
      // Fields that need no border set `InputBorder.none` on enabledBorder / focusedBorder.
      border: OutlineInputBorder(borderRadius: BorderRadius.circular(Rad.md), borderSide: BorderSide(color: border)),
      enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(Rad.md), borderSide: BorderSide(color: border)),
      focusedBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(Rad.md), borderSide: const BorderSide(color: Wa.accent, width: 1.5)),
      errorBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(Rad.md), borderSide: BorderSide(color: scheme.error)),
      focusedErrorBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(Rad.md), borderSide: BorderSide(color: scheme.error, width: 1.5)),
      contentPadding: const EdgeInsets.symmetric(horizontal: Sp.lg, vertical: 14),
    ),
    // One button style: 48px high, 12px radius (never under 44px).
    filledButtonTheme: FilledButtonThemeData(
      style: FilledButton.styleFrom(
        backgroundColor: Wa.accent,
        foregroundColor: Wa.accentFg,
        minimumSize: const Size(64, 48),
        padding: const EdgeInsets.symmetric(horizontal: 20),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(Rad.md)),
        textStyle: Ty.control,
      ),
    ),
    outlinedButtonTheme: OutlinedButtonThemeData(
      style: OutlinedButton.styleFrom(
        foregroundColor: text,
        side: BorderSide(color: border),
        minimumSize: const Size(64, 48),
        padding: const EdgeInsets.symmetric(horizontal: 20),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(Rad.md)),
        textStyle: Ty.control,
      ),
    ),
    textButtonTheme: TextButtonThemeData(
      style: TextButton.styleFrom(
        foregroundColor: Wa.accent,
        minimumSize: const Size(48, Sp.touch),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(Rad.md)),
        textStyle: Ty.control,
      ),
    ),
    iconButtonTheme: IconButtonThemeData(style: IconButton.styleFrom(minimumSize: const Size(Sp.touch, Sp.touch))),
    // One floating action button style (Raise ticket, New chat, New group, Upload).
    floatingActionButtonTheme: FloatingActionButtonThemeData(
      backgroundColor: Wa.accent,
      foregroundColor: Wa.accentFg,
      elevation: 3,
      highlightElevation: 4,
      extendedTextStyle: Ty.control,
      // 48dp high, everywhere.
      extendedSizeConstraints: const BoxConstraints.tightFor(height: 48),
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(Rad.lg)),
    ),
    navigationBarTheme: NavigationBarThemeData(
      backgroundColor: bg,
      surfaceTintColor: Colors.transparent,
      elevation: 0,
      height: 64,
      indicatorColor: Wa.accent.withValues(alpha: .14),
      labelTextStyle: WidgetStateProperty.resolveWith(
        (st) => TextStyle(
          fontSize: 11,
          fontWeight: st.contains(WidgetState.selected) ? FontWeight.w700 : FontWeight.w500,
          color: st.contains(WidgetState.selected) ? text : muted,
        ),
      ),
    ),
    tabBarTheme: TabBarThemeData(
      labelColor: Wa.accent,
      unselectedLabelColor: muted,
      indicatorColor: Wa.accent,
      dividerColor: border,
      labelStyle: Ty.control.copyWith(fontWeight: FontWeight.w700),
      unselectedLabelStyle: Ty.control,
    ),
    listTileTheme: const ListTileThemeData(minTileHeight: 56, contentPadding: EdgeInsets.symmetric(horizontal: Sp.side)),
    progressIndicatorTheme: const ProgressIndicatorThemeData(color: Wa.accent),
  );
}
