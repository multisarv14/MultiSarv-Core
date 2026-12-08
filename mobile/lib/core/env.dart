import 'dart:io';

import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_core/firebase_core.dart';
import 'package:flutter/services.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// Test mode — web `src/lib/env.ts` sarkha. Fakt super admin. ON asel tar Firestore `test`
/// database ani sagle core calls `testApi` madhun; live data la haat lagat nahi.
class AppEnv {
  AppEnv._();

  static const _key = 'coreEnv';
  static bool test = false;

  /// `main()` madhe runApp aadhi.
  static Future<void> load() async {
    test = (await SharedPreferences.getInstance()).getString(_key) == 'test';
  }

  /// Live ⇄ Test animation + app aatach restart (`EnvTransitionHost` main madhe lavto).
  /// `from` = tap chi jaga (screen var) — animation tithun pasarto.
  static Future<void> Function(bool on, Offset? from)? onSwitch;

  /// Switch. Host asel tar animation ani restart; nahi tar nivad save karun app band.
  static Future<void> switchTo(bool on, {Offset? from}) async {
    final host = onSwitch;
    if (host != null) return host(on, from);
    await save(on);
    if (Platform.isIOS) exit(0);
    await SystemNavigator.pop();
  }

  /// Nivad save — `db` / `callCore` lagech navin database vapartat.
  static Future<void> save(bool on) async {
    final p = await SharedPreferences.getInstance();
    if (on) {
      await p.setString(_key, 'test');
    } else {
      await p.remove(_key);
    }
    test = on;
  }

  static FirebaseFirestore get db => test ? FirebaseFirestore.instanceFor(app: Firebase.app(), databaseId: 'test') : FirebaseFirestore.instance;

  /// Test madhe Storage uploads `test/` khali.
  static String get storagePrefix => test ? 'test/' : '';
}
