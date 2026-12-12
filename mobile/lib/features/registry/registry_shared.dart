import 'package:flutter/material.dart';

import '../../app/theme.dart';
import '../../core/backend.dart';
import '../../core/ist.dart';
import '../../data/registry_repository.dart';

/// Shared bits of the Project Registry screens (web `registry/shared.tsx` + `api/registry.ts` labels).
const regProviderLabel = {'gcp': 'Google Cloud & Firebase', 'github': 'GitHub', 'play': 'Google Play Console', 'asc': 'App Store Connect', 'rdap': 'RDAP (domains)'};
const regTypeLabel = {
  'gcpProject': 'Cloud project',
  'firebaseApp': 'App',
  'hostingSite': 'Hosting site',
  'database': 'Database',
  'repo': 'GitHub repo',
  'playApp': 'Play app',
  'iosApp': 'iOS app',
  'domain': 'Domain',
};

const _dataStatus = {
  'verified': ('Verified', Color(0xFF10B981)),
  'notConnected': ('Not Connected', Color(0xFF8A91A6)),
  'permissionDenied': ('Permission Denied', Color(0xFFF59E0B)),
  'syncFailed': ('Sync Failed', Color(0xFFEF4444)),
  'notAvailable': ('Not Available', Color(0xFF8A91A6)),
  'notPublished': ('Not Published', Color(0xFF0EA5E9)),
};
const _intStatus = {
  'notConnected': ('Not Connected', Color(0xFF8A91A6)),
  'connected': ('Connected', Color(0xFF10B981)),
  'permissionDenied': ('Permission Denied', Color(0xFFF59E0B)),
  'error': ('Error', Color(0xFFEF4444)),
};

/// Test mode has no live Secret Manager — the server refuses these three (`LIVE_ONLY`).
const regLiveOnlyNote = 'Not available in test mode — switch to live mode to connect, disconnect or set up the webhook.';

class RegBadge extends StatelessWidget {
  const RegBadge(this.text, this.color, {super.key});
  final String text;
  final Color color;

  @override
  Widget build(BuildContext context) => Container(
    padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
    decoration: BoxDecoration(color: color.withValues(alpha: .14), borderRadius: BorderRadius.circular(20)),
    child: Text(text, style: TextStyle(color: color, fontWeight: FontWeight.w700, fontSize: 11.5)),
  );
}

/// Data status — "Verified" only for data that came from the provider; never a guess.
class DataBadge extends StatelessWidget {
  const DataBadge(this.status, {super.key});
  final String? status;

  @override
  Widget build(BuildContext context) {
    final s = _dataStatus[status ?? 'notConnected'] ?? _dataStatus['notAvailable']!;
    return RegBadge(s.$1, s.$2);
  }
}

class IntegrationBadge extends StatelessWidget {
  const IntegrationBadge(this.status, {super.key});
  final String status;

  @override
  Widget build(BuildContext context) {
    final s = _intStatus[status] ?? _intStatus['notConnected']!;
    return RegBadge(s.$1, s.$2);
  }
}

/// Web / Android / iOS icons — dimmed when the project has no such app.
class PlatformIcons extends StatelessWidget {
  const PlatformIcons(this.p, {super.key});
  final Map<String, dynamic> p;

  @override
  Widget build(BuildContext context) {
    Widget i(bool on, IconData icon) => Padding(padding: const EdgeInsets.only(right: 6), child: Icon(icon, size: 16, color: on ? Wa.text(context) : Wa.muted(context).withValues(alpha: .35)));
    return Row(mainAxisSize: MainAxisSize.min, children: [i(p['web'] == true, Icons.language_rounded), i(p['android'] == true, Icons.android_rounded), i(p['ios'] == true, Icons.phone_iphone_rounded)]);
  }
}

class RegCard extends StatelessWidget {
  const RegCard({super.key, required this.child, this.onTap, this.tint});
  final Widget child;
  final VoidCallback? onTap;
  final Color? tint;

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.only(bottom: 10),
    child: Material(
      color: Color.alphaBlend((tint ?? Colors.transparent).withValues(alpha: .07), Wa.surface(context)),
      borderRadius: BorderRadius.circular(14),
      child: InkWell(
        borderRadius: BorderRadius.circular(14),
        onTap: onTap,
        child: Container(
          width: double.infinity,
          padding: const EdgeInsets.all(14),
          decoration: BoxDecoration(borderRadius: BorderRadius.circular(14), border: Border.all(color: Wa.border(context))),
          child: child,
        ),
      ),
    ),
  );
}

/// Label / value line.
class KV extends StatelessWidget {
  const KV(this.k, this.v, {super.key, this.missing = false});
  final String k;
  final String? v;
  final bool missing;

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.only(top: 3),
    child: Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        SizedBox(width: 108, child: Text(k, style: TextStyle(fontSize: 12, color: Wa.muted(context)))),
        Expanded(
          child: v == null || v!.isEmpty
              ? Text(missing ? 'Missing' : '—', style: TextStyle(fontSize: 12.5, fontWeight: missing ? FontWeight.w700 : FontWeight.w400, color: missing ? Colors.red : Wa.muted(context)))
              : Text(v!, style: const TextStyle(fontSize: 12.5)),
        ),
      ],
    ),
  );
}

class RegSectionLabel extends StatelessWidget {
  const RegSectionLabel(this.text, {super.key});
  final String text;

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.fromLTRB(4, 14, 0, 8),
    child: Text(text.toUpperCase(), style: TextStyle(fontSize: 12, fontWeight: FontWeight.w700, letterSpacing: .6, color: Wa.muted(context))),
  );
}

/// Dropdown filter (key follows the value so it follows resets).
class RegFilter extends StatelessWidget {
  const RegFilter({super.key, required this.label, required this.value, required this.options, required this.onChanged});
  final String label;
  final String value;

  /// value → label.
  final Map<String, String> options;
  final ValueChanged<String> onChanged;

  @override
  Widget build(BuildContext context) => DropdownButtonFormField<String>(
    key: ValueKey('$label:$value'),
    initialValue: options.containsKey(value) ? value : options.keys.first,
    isExpanded: true,
    decoration: InputDecoration(labelText: label, isDense: true, border: const OutlineInputBorder()),
    items: [for (final e in options.entries) DropdownMenuItem(value: e.key, child: Text(e.value, overflow: TextOverflow.ellipsis))],
    onChanged: (v) => onChanged(v ?? ''),
  );
}

class RegSearch extends StatelessWidget {
  const RegSearch({super.key, required this.hint, required this.onChanged});
  final String hint;
  final ValueChanged<String> onChanged;

  @override
  Widget build(BuildContext context) => TextField(
    onChanged: onChanged,
    decoration: InputDecoration(hintText: hint, prefixIcon: const Icon(Icons.search_rounded), isDense: true, border: const OutlineInputBorder()),
  );
}

/// Loads once (pull to refresh / Retry reload) and builds the page. The page gets `reload`.
class RegLoader<T> extends StatefulWidget {
  const RegLoader({super.key, required this.load, required this.builder});
  final Future<T> Function() load;
  final Widget Function(BuildContext context, T data, Future<void> Function() reload) builder;

  @override
  State<RegLoader<T>> createState() => _RegLoaderState<T>();
}

class _RegLoaderState<T> extends State<RegLoader<T>> {
  T? _data;
  String? _error;

  @override
  void initState() {
    super.initState();
    _reload();
  }

  Future<void> _reload() async {
    try {
      final d = await widget.load();
      if (mounted) {
        setState(() {
          _data = d;
          _error = null;
        });
      }
    } catch (e) {
      if (mounted) setState(() => _error = errorText(e));
    }
  }

  @override
  Widget build(BuildContext context) {
    final data = _data;
    if (data != null) return RefreshIndicator(onRefresh: _reload, child: widget.builder(context, data, _reload));
    if (_error != null) {
      return Center(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Text(_error!, textAlign: TextAlign.center, style: TextStyle(color: Wa.muted(context))),
              const SizedBox(height: 12),
              OutlinedButton(
                onPressed: () {
                  setState(() => _error = null);
                  _reload();
                },
                child: const Text('Retry'),
              ),
            ],
          ),
        ),
      );
    }
    return const Center(child: CircularProgressIndicator());
  }
}

/// Short text for one resource (web Project360 `detail`) — only fields the provider returned.
String resourceDetail(Map<String, dynamic> r) {
  final m = asMap(r['metadata']);
  String? commit(Object? c) => asMap(c)['date'] == null ? null : 'commit ${istAgo(asMap(c)['date'])}';
  final parts = <String?>[];
  switch (r['type']) {
    case 'gcpProject':
      parts.addAll([str(m['projectId']), m['billingEnabled'] == true ? 'billing on' : (m['billingEnabled'] == false ? 'billing off' : null), m['functions'] is List ? '${(m['functions'] as List).length} functions' : null]);
    case 'firebaseApp':
      parts.addAll([str(m['platform']), str(m['packageName']) ?? str(m['bundleId']) ?? str(m['appId'])]);
    case 'hostingSite':
      parts.addAll([str(m['defaultUrl']), asMap(m['lastRelease'])['time'] == null ? null : 'released ${istAgo(asMap(m['lastRelease'])['time'])}']);
    case 'database':
      parts.addAll([str(m['kind']), str(m['location']), str(m['edition']) ?? str(m['tier'])]);
    case 'repo':
      final run = asMap(m['lastRun']);
      parts.addAll([str(m['visibility']), str(m['defaultBranch']), commit(m['lastCommit']), m['openPrs'] is num ? '${m['openPrs']} open PRs' : null, run.isEmpty ? null : 'CI ${run['conclusion'] ?? run['status']}']);
    case 'playApp':
      parts.add(m['live'] == true ? 'Live ${m['liveVersion'] ?? ''}'.trim() : 'Not live');
    case 'iosApp':
      parts.addAll([str(m['bundleId']), str(m['stage']), str(m['version'])]);
    case 'domain':
      parts.add(str(m['status']));
  }
  return parts.whereType<String>().join(' · ');
}

void regToast(BuildContext context, String m) => ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(m)));
