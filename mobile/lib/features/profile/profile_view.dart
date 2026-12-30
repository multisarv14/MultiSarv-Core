import 'package:flutter/material.dart';

import '../../app/locator.dart';
import '../../app/theme.dart';
import '../../app/ui.dart';
import '../../core/app_version.dart';
import '../../core/backend.dart';
import '../../data/chat_repository.dart';
import '../../data/corporate_repository.dart';
import '../../data/ticket_repository.dart';
import '../../services/push_service.dart';
import '../../services/session_service.dart';
import '../conversation/widgets/avatar.dart';
import '../ceo/ceo_view.dart';
import '../corporate/corporate_home_view.dart';
import '../drive/drive_view.dart';
import '../registry/registry_home_view.dart';
import '../test/test_mode_view.dart';
import 'ticket_alerts_view.dart';
import '../../core/env.dart';

/// Profile — majhi mahiti, access, theme, test notification, password, log out.
class ProfileView extends StatefulWidget {
  const ProfileView({super.key});

  @override
  State<ProfileView> createState() => _ProfileViewState();
}

class _ProfileViewState extends State<ProfileView> {
  final _session = locator<SessionService>();
  final _push = locator<PushService>();
  String? _designation;
  bool _testing = false;

  Me get _me => _session.me;

  @override
  void initState() {
    super.initState();
    _loadRole();
  }

  /// Settings → Roles madhla role (designation) naav.
  Future<void> _loadRole() async {
    try {
      final db = AppEnv.db;
      final roleId = (await db.collection('admins').doc(_me.uid).get()).data()?['roleId'];
      if (roleId is! String || roleId.isEmpty) return;
      final name = (await db.collection('roles').doc(roleId).get()).data()?['name'];
      if (mounted && name is String) setState(() => _designation = name);
    } catch (_) {}
  }

  void _toast(String m) => ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(m)));

  Future<void> _test() async {
    setState(() => _testing = true);
    try {
      final r = await _push.test();
      if (r.devices == 0) {
        _toast('No device registered — allow notifications first.');
      } else if (r.sent == 0) {
        _toast('Registered but delivery failed — try again in a minute.');
      } else {
        _toast('Sent to this phone — check the notification bar.');
      }
    } catch (e) {
      _toast(errorText(e));
    } finally {
      if (mounted) setState(() => _testing = false);
    }
  }

  Future<void> _resetPassword() async {
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Change password?'),
        content: Text("We'll email a password reset link to ${_me.email}."),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Cancel')),
          FilledButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('Send link')),
        ],
      ),
    );
    if (ok != true) return;
    try {
      await _session.resetPassword(_me.email);
      _toast('Reset link sent to ${_me.email}');
    } catch (e) {
      _toast(errorText(e));
    }
  }

  Future<void> _signOut() async {
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Log out?'),
        content: const Text("You'll stop receiving chat and ticket notifications on this phone."),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Cancel')),
          FilledButton(
            style: FilledButton.styleFrom(backgroundColor: Theme.of(ctx).colorScheme.error),
            onPressed: () => Navigator.pop(ctx, true),
            child: const Text('Log out'),
          ),
        ],
      ),
    );
    if (ok != true) return;
    await _push.stop();
    locator<ChatRepository>().clear();
    locator<TicketRepository>().clear();
    locator<CorporateRepository>().clear();
    await _session.signOut();
  }

  @override
  Widget build(BuildContext context) {
    final me = _me;
    final name = me.name.isEmpty ? me.email : me.name;
    final kinds = TicketKind.values.where((k) => me.can(k.module, 'view')).toList();
    return Scaffold(
      appBar: subBar(context, 'Account'),
      body: ListView(
        padding: const EdgeInsets.only(bottom: 32),
        children: [
          // Compact header: 56dp avatar on the left, name / email / role chips beside it.
          Padding(
            padding: const EdgeInsets.fromLTRB(Sp.side, Sp.sm, Sp.side, 0),
            child: Row(
              children: [
                Avatar(name: name, seed: me.uid, radius: 28),
                const SizedBox(width: Sp.md),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(name, maxLines: 1, overflow: TextOverflow.ellipsis, style: Ty.title.copyWith(fontSize: 16, fontWeight: FontWeight.w600, color: Wa.text(context))),
                      Text(me.email, maxLines: 1, overflow: TextOverflow.ellipsis, style: Ty.caption.copyWith(color: Wa.muted(context))),
                      const SizedBox(height: 6),
                      Wrap(
                        spacing: 6,
                        runSpacing: 4,
                        children: [
                          _Chip(me.master ? 'Master' : me.superAdmin ? 'Super Admin' : 'Admin', me.master ? const Color(0xFFF59E0B) : me.superAdmin ? const Color(0xFF8B5CF6) : Wa.accent),
                          if (_designation != null) _Chip(_designation!, const Color(0xFF0EA5E9)),
                        ],
                      ),
                    ],
                  ),
                ),
              ],
            ),
          ),
          // One Live / Test switch (super admin only) — the only place for it.
          if (me.superAdmin) ...[
            const SizedBox(height: Sp.lg),
            const Center(child: TestModeToggle()),
          ],
          const _Label('Access'),
          _Group(
            children: [
              if (me.superAdmin)
                const _Tile(icon: Icons.verified_user_rounded, title: 'Full access', subtitle: 'All projects and modules')
              else ...[
                for (final k in kinds)
                  _Tile(
                    icon: k == TicketKind.dev ? Icons.build_circle_outlined : Icons.support_agent_rounded,
                    title: k.label,
                    subtitle: me.modules[k.module]!.map((p) => p[0].toUpperCase() + p.substring(1)).join(', '),
                  ),
                if (kinds.isEmpty) const _Tile(icon: Icons.lock_outline_rounded, title: 'Tickets', subtitle: 'No access'),
                _Tile(
                  icon: Icons.folder_copy_outlined,
                  title: 'Projects',
                  subtitle: me.projects.isEmpty ? 'None assigned' : '${me.projects.length} project(s)',
                  onTap: () => homeTab.value = tabProjects,
                ),
              ],
              // Module Access "drive: view" (super admin always) — same rule as the web sidebar.
              if (me.can('drive', 'view'))
                _Tile(
                  icon: Icons.cloud_outlined,
                  title: 'SarvDrive',
                  subtitle: 'Company documents — folders, files, sharing',
                  onTap: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => const DriveView())),
                ),
              // Module Access "projectRegistry: view" (super admin always) — same rule as the web sidebar.
              if (me.can('projectRegistry', 'view'))
                _Tile(
                  icon: Icons.radar_rounded,
                  title: 'Project Registry',
                  subtitle: 'Cloud, code and store picture of every project',
                  onTap: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => const RegistryHomeView())),
                ),
            ],
          ),
          // Confidential — fakt super admin (server `corp*` callables pan tapastat).
          // DEV-000231: a plain admin given Sarvi access sees only the Sarvi row here.
          if (me.superAdmin || me.sarvi) ...[
            _Label(me.superAdmin ? 'Super Admin' : 'Sarvi'),
            _Group(
              children: [
                if (me.superAdmin) _Tile(
                  icon: Icons.business_center_rounded,
                  title: 'Founder Hub',
                  subtitle: 'Company, directors, shareholders, investors, compliance',
                  onTap: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => const CorporateHomeView())),
                ),
                if (me.sarvi) _Tile(
                  icon: Icons.smart_toy_outlined,
                  title: 'Sarvi',
                  subtitle: 'Your AI CEO — tell Sarvi what to change — preview, then deploy',
                  onTap: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => const CeoView())),
                ),
                // Test data access — only while Test mode is on (the switch is at the top).
                if (AppEnv.test)
                  _Tile(
                    icon: Icons.science_outlined,
                    title: 'Test data',
                    subtitle: 'Using the test database · tap for test data',
                    onTap: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => const TestDataView())),
                  ),
              ],
            ),
          ],
          const _Label('Settings'),
          _Group(
            children: [
              ValueListenableBuilder(
                valueListenable: themeController,
                builder: (context, mode, _) => _Tile(
                  icon: Icons.palette_outlined,
                  title: 'Theme',
                  trailing: SegmentedButton<ThemeMode>(
                    showSelectedIcon: false,
                    style: const ButtonStyle(visualDensity: VisualDensity.compact),
                    segments: const [
                      ButtonSegment(value: ThemeMode.light, icon: Icon(Icons.light_mode_outlined, size: 18)),
                      ButtonSegment(value: ThemeMode.system, icon: Icon(Icons.brightness_auto_outlined, size: 18)),
                      ButtonSegment(value: ThemeMode.dark, icon: Icon(Icons.dark_mode_outlined, size: 18)),
                    ],
                    selected: {mode},
                    onSelectionChanged: (s) => themeController.set(s.first),
                  ),
                ),
              ),
              _Tile(
                icon: Icons.notifications_active_outlined,
                title: 'Send test notification',
                subtitle: 'Only to this phone',
                trailing: _testing ? const SizedBox(width: 20, height: 20, child: CircularProgressIndicator(strokeWidth: 2)) : null,
                onTap: _testing ? null : _test,
              ),
              if (me.master)
                _Tile(
                  icon: Icons.notifications_none_rounded,
                  title: 'Ticket alerts',
                  subtitle: 'Choose which ticket events notify you',
                  onTap: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => const TicketAlertsView())),
                ),
              _Tile(icon: Icons.lock_reset_rounded, title: 'Change password', subtitle: 'Email me a reset link', onTap: _resetPassword),
            ],
          ),
          const SizedBox(height: Sp.xl),
          _Group(
            children: [_Tile(icon: Icons.logout_rounded, title: 'Log out', danger: true, onTap: _signOut)],
          ),
          // DEV-000265: which APK this is (the number goes up with every build).
          Padding(
            padding: const EdgeInsets.symmetric(vertical: Sp.lg),
            child: Text(appVersionLabel(), textAlign: TextAlign.center, style: Ty.caption.copyWith(color: Wa.muted(context))),
          ),
        ],
      ),
    );
  }
}

class _Chip extends StatelessWidget {
  const _Chip(this.label, this.color);
  final String label;
  final Color color;

  @override
  Widget build(BuildContext context) => Container(
    padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
    decoration: BoxDecoration(color: color.withValues(alpha: .13), borderRadius: BorderRadius.circular(20)),
    child: Text(
      label,
      style: Ty.small.copyWith(color: color, fontWeight: FontWeight.w700),
    ),
  );
}

class _Label extends StatelessWidget {
  const _Label(this.text);
  final String text;

  @override
  Widget build(BuildContext context) => SectionLabel(text);
}

/// Flat list group — rows separated by hairlines, no boxed card.
class _Group extends StatelessWidget {
  const _Group({required this.children});
  final List<Widget> children;

  @override
  Widget build(BuildContext context) => Column(
    children: [
      for (var i = 0; i < children.length; i++) ...[if (i > 0) Divider(height: 1, indent: 72, color: Wa.border(context).withValues(alpha: .6)), children[i]],
    ],
  );
}

class _Tile extends StatelessWidget {
  const _Tile({required this.icon, required this.title, this.subtitle, this.trailing, this.onTap, this.danger = false});
  final IconData icon;
  final String title;
  final String? subtitle;
  final Widget? trailing;
  final VoidCallback? onTap;
  final bool danger;

  @override
  Widget build(BuildContext context) {
    final c = danger ? Theme.of(context).colorScheme.error : Wa.text(context);
    return ListTile(
      onTap: onTap,
      leading: Icon(icon, color: danger ? c : Wa.accent),
      title: Text(title, style: Ty.title.copyWith(color: c, fontWeight: FontWeight.w500)),
      subtitle: subtitle == null ? null : Text(subtitle!, style: Ty.caption.copyWith(color: Wa.muted(context))),
      trailing: trailing ?? (onTap != null && !danger ? Icon(Icons.chevron_right_rounded, color: Wa.muted(context)) : null),
    );
  }
}
