import 'dart:async';

import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:stacked/stacked.dart';

import '../core/backend.dart';
import '../core/env.dart';

/// DEV-000231: the only account that can be Master (functions `MASTER_EMAIL`, web `session.tsx`).
const masterEmail = 'r@multisarv.com';

/// Logged-in Core User (`admins/{uid}`) — web panel sarkha email + password.
class Me {
  const Me({required this.uid, required this.name, required this.email, required this.superAdmin, this.master = false, this.sarviAccess = false, this.projectAccess, this.modules = const {}, this.projects = const []});

  /// DEV-000231: per-user Sarvi access, given only by Master.
  final bool sarviAccess;

  /// May open Sarvi and give it work. Approving Sarvi's work stays Master only.
  bool get sarvi => master || sarviAccess;
  final String uid;
  final String name;
  final String email;

  /// Super admin level or above (Master counts as a super admin).
  final bool superAdmin;

  /// Master: the only role that sees every project and manages Project Access.
  final bool master;

  /// Project Access (set by Master in the web panel). null = not migrated yet → keeps what the user could reach before.
  final List<String>? projectAccess;

  /// Same rule as the server `projectAllowed` and the web `canProject`: Master any project; everyone else only
  /// Project Access (super admins too). Without it (not migrated) the old rules apply, so nobody is locked out.
  bool canProject(String id) {
    if (master) return true;
    final pa = projectAccess;
    if (pa != null) return pa.contains(id);
    return superAdmin || id == 'multisarv' || projects.contains(id);
  }

  /// Module Access (`clientTickets` / `devTickets` → view, raise, edit, assign, status).
  final Map<String, List<String>> modules;

  /// Access asleli projects (Dev Tickets raise sathi).
  final List<String> projects;

  /// Server `hasModule` sarkha — super admin la sagle.
  bool can(String module, String perm) => superAdmin || (modules[module]?.contains(perm) ?? false);
}

/// `offline` — login ahe pan profile server / cache madhun milala nahi (net nahi): Retry.
/// `testEmpty` — test mode madhe test database la ajun profile nahi (pahila sync).
enum SessionState { loading, signedOut, signedIn, offline, testEmpty }

class SessionService with ListenableServiceMixin {
  SessionService() {
    listenToReactiveValues([_state]);
    _sub = _auth.authStateChanges().listen(_onUser);
  }

  final _auth = FirebaseAuth.instance;
  late final StreamSubscription<User?> _sub;
  final _state = ReactiveValue<SessionState>(SessionState.loading);
  Me? _me;

  /// Login nakarla gela (disabled / Core User nahi) tar karan.
  String? blockedReason;

  SessionState get state => _state.value;
  Me get me => _me!;

  Future<void> _onUser(User? user) async {
    if (user == null) {
      _me = null;
      _state.value = SessionState.signedOut;
      return;
    }
    _state.value = SessionState.loading;
    try {
      final doc = await _profile(user.uid);
      if (doc == null) {
        // Net nahi ani cache pan nahi — logout nako (login tikun ahe), Retry dakhva.
        _state.value = SessionState.offline;
        return;
      }
      if (AppEnv.test) {
        // Test mode fakt super admin — itaranna live la parat.
        final claims = (await user.getIdTokenResult()).claims;
        if (claims?['superAdmin'] != true) return AppEnv.switchTo(false);
        if (!doc.exists) {
          _state.value = SessionState.testEmpty;
          return;
        }
      }
      final x = doc.data();
      if (x == null || x['active'] != true) {
        blockedReason = x == null ? 'This account is not a MultiSarv Core user.' : 'Your account is disabled. Contact the super admin.';
        await _auth.signOut();
        return;
      }
      final modules = <String, List<String>>{
        for (final e in ((x['modules'] as Map?) ?? const {}).entries)
          if (e.value is List) '${e.key}': (e.value as List).map((p) => '$p').toList(),
      };
      // A `master` role on any other account counts as super admin.
      final isMaster = x['role'] == 'master' && '${x['email'] ?? ''}'.toLowerCase() == masterEmail;
      _me = Me(
        uid: user.uid,
        name: '${x['name'] ?? ''}',
        email: '${x['email'] ?? user.email ?? ''}',
        superAdmin: x['role'] == 'superAdmin' || x['role'] == 'master',
        master: isMaster,
        sarviAccess: x['sarviAccess'] == true,
        projectAccess: x['projectAccess'] is List ? (x['projectAccess'] as List).map((p) => '$p').toList() : null,
        modules: modules,
        projects: [
          for (final e in ((x['projects'] as Map?) ?? const {}).entries)
            if (e.value is List && (e.value as List).isNotEmpty) '${e.key}',
        ],
      );
      blockedReason = null;
      _state.value = SessionState.signedIn;
      // Web `session.tsx` sarkha: role badalla (super admin kela / kadhla) pan token madhe juna
      // `superAdmin` claim — Firestore rules (tickets) nakartat. Token ekda taja.
      unawaited(_syncClaim(user, x['role'] == 'superAdmin' || x['role'] == 'master', x['role'] == 'master'));
    } catch (e) {
      blockedReason = errorText(e);
      await _auth.signOut();
    }
  }

  /// Rules: admin la swatahcha doc vachta yeto. Slow / band net var splash atku naye mhanun
  /// timeout; mag cache (aadhi login kelele phone offline pan ughadtat). Donhi nahi → null.
  /// `permission-denied` sarkhe khare errors pudhe jatat (tithe logout yogya).
  Future<DocumentSnapshot<Map<String, dynamic>>?> _profile(String uid) async {
    final ref = AppEnv.db.collection('admins').doc(uid);
    try {
      return await ref.get().timeout(const Duration(seconds: 12));
    } on FirebaseException catch (e) {
      if (e.code != 'unavailable' && e.code != 'deadline-exceeded') rethrow;
    } on TimeoutException {
      // khali cache
    }
    try {
      final cached = await ref.get(const GetOptions(source: Source.cache));
      return cached.exists ? cached : null;
    } catch (_) {
      return null;
    }
  }

  /// Offline screen cha Retry.
  Future<void> retry() => _onUser(_auth.currentUser);

  Future<void> _syncClaim(User user, bool superAdmin, bool master) async {
    try {
      final r = await user.getIdTokenResult();
      if ((r.claims?['superAdmin'] == true) != superAdmin || (r.claims?['master'] == true) != master) await user.getIdToken(true);
    } catch (_) {}
  }

  Future<void> signIn(String email, String password) async {
    blockedReason = null;
    await _auth.signInWithEmailAndPassword(email: email.trim().toLowerCase(), password: password);
  }

  Future<void> resetPassword(String email) => _auth.sendPasswordResetEmail(email: email.trim().toLowerCase());

  Future<void> signOut() => _auth.signOut();

  void dispose() => _sub.cancel();
}
