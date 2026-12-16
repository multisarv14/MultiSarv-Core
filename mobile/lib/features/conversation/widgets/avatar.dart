import 'package:flutter/material.dart';

import '../../../app/locator.dart';
import '../../../app/theme.dart';
import '../../../data/chat_repository.dart';

/// Web `Avatar` sarkha — naav nusar gradient + initials. `hero` dila tar list → chat madhe udto.
class Avatar extends StatelessWidget {
  const Avatar({super.key, required this.name, required this.seed, this.radius = 20, this.hero = false});
  final String name;
  final String seed;
  final double radius;
  final bool hero;

  @override
  Widget build(BuildContext context) {
    final parts = name.trim().split(RegExp(r'\s+')).where((p) => p.isNotEmpty).toList();
    final initials = parts.isEmpty ? '?' : (parts.length == 1 ? parts[0][0] : '${parts[0][0]}${parts[1][0]}').toUpperCase();
    final circle = Container(
      width: radius * 2,
      height: radius * 2,
      alignment: Alignment.center,
      decoration: BoxDecoration(
        shape: BoxShape.circle,
        gradient: LinearGradient(begin: Alignment.topLeft, end: Alignment.bottomRight, colors: Wa.personGradient(seed)),
      ),
      child: Text(
        initials,
        style: TextStyle(color: Colors.white, fontWeight: FontWeight.w600, fontSize: radius * .68, letterSpacing: .3, decoration: TextDecoration.none),
      ),
    );
    return hero ? Hero(tag: 'avatar-$seed', child: circle) : circle;
  }
}

/// Group — photo asel tar photo, nahitar gradient var "lok" icon (web `GroupAvatar` sarkha).
class GroupAvatar extends StatefulWidget {
  const GroupAvatar({super.key, required this.seed, this.radius = 20, this.hero = false, this.photo});
  final String seed;
  final double radius;
  final bool hero;

  /// Storage path (`ChatSummary.photo`).
  final String? photo;

  @override
  State<GroupAvatar> createState() => _GroupAvatarState();
}

class _GroupAvatarState extends State<GroupAvatar> {
  // The URL future is created once per photo path (not on every rebuild), so rows do not flash blank
  // while the chat list is searched or scrolled.
  Future<String>? _url;

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void didUpdateWidget(GroupAvatar old) {
    super.didUpdateWidget(old);
    if (old.photo != widget.photo) _load();
  }

  void _load() {
    final p = widget.photo;
    _url = p == null || p.isEmpty ? null : locator<ChatRepository>().photoUrl(p);
  }

  @override
  Widget build(BuildContext context) {
    final seed = widget.seed, radius = widget.radius, hero = widget.hero;
    final fallback = Container(
      width: radius * 2,
      height: radius * 2,
      decoration: BoxDecoration(
        shape: BoxShape.circle,
        gradient: LinearGradient(begin: Alignment.topLeft, end: Alignment.bottomRight, colors: Wa.personGradient(seed)),
      ),
      child: Icon(Icons.groups_rounded, color: Colors.white, size: radius * 1.05),
    );
    final circle = _url == null
        ? fallback
        : FutureBuilder<String>(
            future: _url,
            builder: (_, snap) => snap.data == null || snap.data!.isEmpty
                ? fallback
                : ClipOval(
                    child: Image.network(
                      snap.data!,
                      width: radius * 2,
                      height: radius * 2,
                      fit: BoxFit.cover,
                      // Placeholder until the picture has really loaded (and when it fails): never a blank circle.
                      frameBuilder: (_, child, frame, sync) => sync || frame != null ? child : fallback,
                      loadingBuilder: (_, child, progress) => progress == null ? child : fallback,
                      errorBuilder: (_, _, _) => fallback,
                    ),
                  ),
          );
    return hero ? Hero(tag: 'avatar-$seed', child: circle) : circle;
  }
}
