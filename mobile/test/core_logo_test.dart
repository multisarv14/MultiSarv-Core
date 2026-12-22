import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:multisarv_core/app/theme.dart';

// DEV-000222: the Core logo turns on Login / Home only, and stays still when animations are off.
void main() {
  testWidgets('animated Core logo repaints over time', (t) async {
    await t.pumpWidget(const MaterialApp(home: Center(child: Logo(size: 48, animated: true))));
    expect(t.hasRunningAnimations, isTrue);
    await t.pump(const Duration(seconds: 1));
    expect(t.takeException(), isNull);
  });

  testWidgets('static Core logo has no running animation', (t) async {
    await t.pumpWidget(const MaterialApp(home: Center(child: Logo(size: 48))));
    expect(t.hasRunningAnimations, isFalse);
  });

  testWidgets('animations disabled → animated Core logo stays still', (t) async {
    await t.pumpWidget(
      const MaterialApp(
        home: MediaQuery(data: MediaQueryData(disableAnimations: true), child: Center(child: Logo(size: 48, animated: true))),
      ),
    );
    expect(t.hasRunningAnimations, isFalse);
  });

  testWidgets('Home-style header does not overflow at 320 dp and 2x font', (t) async {
    t.view.physicalSize = const Size(320, 640);
    t.view.devicePixelRatio = 1;
    addTearDown(t.view.reset);
    await t.pumpWidget(
      MaterialApp(
        home: MediaQuery(
          data: const MediaQueryData(size: Size(320, 640), textScaler: TextScaler.linear(2)),
          child: Scaffold(
            body: Padding(
              padding: const EdgeInsets.all(16),
              child: Row(
                children: [
                  const Logo(size: 48, animated: true),
                  const SizedBox(width: 12),
                  Expanded(child: Text('A very long company name for MultiSarv Core', maxLines: 2, overflow: TextOverflow.ellipsis, style: Ty.hero)),
                ],
              ),
            ),
          ),
        ),
      ),
    );
    await t.pump(const Duration(seconds: 1));
    expect(t.takeException(), isNull);
  });
}
