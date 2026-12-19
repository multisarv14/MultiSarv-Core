import 'package:flutter/material.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../../app/theme.dart';
import '../../data/ceo_repository.dart';

/// Models and effort levels Sarvi can pass to the run. Same allow-list as the web box
/// and the Functions check (core/functions/src/ceo.ts). null = Default (the runner's own).
const ceoModels = <({String id, String label})>[
  (id: 'sonnet', label: 'Sonnet'),
  (id: 'opus', label: 'Opus'),
  (id: 'fable', label: 'Fable'),
];
const ceoEfforts = <({String id, String label})>[
  (id: 'low', label: 'Low'),
  (id: 'medium', label: 'Medium'),
  (id: 'high', label: 'High'),
];

/// Used only while no chat has reported a version yet (the runner's real id wins). Keep in sync with `CEO_MODEL_FALLBACK` in src/api/ceo.ts.
const ceoModelFallback = {'sonnet': 'Sonnet 5.5', 'opus': 'Opus 5.5', 'fable': 'Fable 5.2'};

/// "claude-sonnet-5-5" -> "Sonnet 5.5" (display only).
String prettyModel(String id) {
  final m = RegExp(r'^claude-([a-z]+)-(\d+)(?:-(\d+))?').firstMatch(id);
  if (m == null) return id;
  final name = m.group(1)!;
  return '${name[0].toUpperCase()}${name.substring(1)} ${m.group(2)}${m.group(3) != null ? '.${m.group(3)}' : ''}';
}

/// Version each model really runs: the newest chat that reported a model id decides it ("sonnet" -> "Sonnet 5.5").
/// A model no chat has used yet keeps its plain name; no version is guessed. `tasks` must be newest first.
Map<String, String> modelVersionsOf(Iterable<CeoTask> tasks) => {
  for (final m in ceoModels)
    m.id: switch (tasks.map((t) => t.modelUsed).whereType<String>().where((u) => u.toLowerCase().startsWith('claude-${m.id}-')).firstOrNull) {
      final used? => prettyModel(used),
      null => ceoModelFallback[m.id] ?? m.label,
    },
};

/// Shared by every PickChips: the Sarvi screen refreshes it whenever the task list changes.
final ceoModelNames = ValueNotifier<Map<String, String>>(const {});

/// The picked model and effort, kept on the phone between launches.
class CeoPick extends ChangeNotifier {
  CeoPick() {
    _load();
  }
  String? model;
  String? effort;

  Future<void> _load() async {
    final p = await SharedPreferences.getInstance();
    final m = p.getString('sarvi.model');
    final e = p.getString('sarvi.effort');
    model = ceoModels.any((x) => x.id == m) ? m : null;
    effort = ceoEfforts.any((x) => x.id == e) ? e : null;
    notifyListeners();
  }

  Future<void> set({String? model, String? effort, bool clearModel = false, bool clearEffort = false}) async {
    if (model != null || clearModel) this.model = model;
    if (effort != null || clearEffort) this.effort = effort;
    notifyListeners();
    final p = await SharedPreferences.getInstance();
    this.model == null ? await p.remove('sarvi.model') : await p.setString('sarvi.model', this.model!);
    this.effort == null ? await p.remove('sarvi.effort') : await p.setString('sarvi.effort', this.effort!);
  }
}

/// Two small chips (model, effort). Each opens a menu; "Default" clears the choice.
class PickChips extends StatelessWidget {
  const PickChips({super.key, required this.pick, this.usedModel, this.enabled = true});
  final CeoPick pick;
  final String? usedModel;
  final bool enabled;

  @override
  Widget build(BuildContext context) {
    return ListenableBuilder(
      listenable: Listenable.merge([pick, ceoModelNames]),
      builder: (context, _) {
        final names = ceoModelNames.value;
        final m = ceoModels.where((x) => x.id == pick.model).firstOrNull;
        final e = ceoEfforts.where((x) => x.id == pick.effort).firstOrNull;
        return Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            _Chip(
              icon: Icons.memory_rounded,
              label: m == null ? (usedModel != null ? prettyModel(usedModel!) : 'Model') : (names[m.id] ?? m.label),
              enabled: enabled,
              options: [for (final x in ceoModels) (id: x.id, label: names[x.id] ?? x.label)],
              selected: pick.model,
              onPick: (id) => pick.set(model: id, clearModel: id == null),
            ),
            const SizedBox(width: Sp.sm),
            _Chip(
              icon: Icons.speed_rounded,
              label: e?.label ?? 'Effort',
              enabled: enabled,
              options: [for (final x in ceoEfforts) (id: x.id, label: x.label)],
              selected: pick.effort,
              onPick: (id) => pick.set(effort: id, clearEffort: id == null),
            ),
          ],
        );
      },
    );
  }
}

class _Chip extends StatelessWidget {
  const _Chip({required this.icon, required this.label, required this.options, required this.selected, required this.onPick, required this.enabled});
  final IconData icon;
  final String label;
  final List<({String id, String label})> options;
  final String? selected;
  final ValueChanged<String?> onPick;
  final bool enabled;

  @override
  Widget build(BuildContext context) {
    return PopupMenuButton<String>(
      enabled: enabled,
      tooltip: label,
      onSelected: (v) => onPick(v == '' ? null : v),
      itemBuilder: (_) => [
        CheckedPopupMenuItem(value: '', checked: selected == null, child: const Text('Default')),
        for (final o in options) CheckedPopupMenuItem(value: o.id, checked: selected == o.id, child: Text(o.label)),
      ],
      // 44px touch height; the pill inside stays compact.
      child: ConstrainedBox(
        constraints: const BoxConstraints(minHeight: 36),
        child: Center(
          widthFactor: 1,
          child: Container(
            padding: const EdgeInsets.symmetric(horizontal: Sp.md, vertical: 6),
            decoration: BoxDecoration(color: Wa.bg(context), borderRadius: BorderRadius.circular(Rad.pill), border: Border.all(color: Wa.border(context))),
            child: Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                Icon(icon, size: 16, color: Wa.muted(context)),
                const SizedBox(width: 6),
                Text(label, style: Ty.small.copyWith(color: Wa.text(context), fontWeight: FontWeight.w600)),
                Icon(Icons.expand_more_rounded, size: 16, color: Wa.muted(context)),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
