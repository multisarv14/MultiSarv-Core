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

  /// Nivad save karun app band (repositories juna database dharun thevtat — punha ughadla ki navin).
  static Future<void> switchTo(bool on) async {
    final p = await SharedPreferences.getInstance();
    if (on) {
      await p.setString(_key, 'test');
    } else {
      await p.remove(_key);
    }
    if (Platform.isIOS) exit(0);
    await SystemNavigator.pop();
  }

  static FirebaseFirestore get db => test ? FirebaseFirestore.instanceFor(app: Firebase.app(), databaseId: 'test') : FirebaseFirestore.instance;

  /// Test madhe Storage uploads `test/` khali.
  static String get storagePrefix => test ? 'test/' : '';
}
