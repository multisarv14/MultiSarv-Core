import 'package:flutter/material.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../../app/theme.dart';

/// Models and effort levels Sarvi can pass to the run. Same allow-list as the web box
/// and the Functions check (core/functions/src/ceo.ts). null = Default (the runner's own).
const ceoModels = <({String id, String label})>[
  (id: 'sonnet', label: 'Sonnet'),
  (id: 'opus', label: 'Opus'),
  (id: 'fable', label: 'Fable'),
];

/// alias → "Sonnet 5.6": the version Sarvi REALLY ran (the runner passes only the alias and stores the model id Claude
/// reported on the task). An alias that has not run yet shows the family name only.
final ceoModelVersions = ValueNotifier<Map<String, String>>(const {});

/// "claude-sonnet-5-6" → "Sonnet 5.6" (a date suffix is ignored). Unknown shapes are returned as they are.
String prettyModelId(String id) {
  final m = RegExp(r'^claude-([a-z]+)-(\d+)(?:-(\d{1,2}))?(?:-\d{8})?$').firstMatch(id);
  if (m == null) return id;
  final f = m.group(1)!;
  return '${f[0].toUpperCase()}${f.substring(1)} ${m.group(2)}${m.group(3) != null ? '.${m.group(3)}' : ''}';
}

/// [runs] newest first: the alias that was picked and the model id Claude reported.
void updateCeoModelVersions(Iterable<({String? alias, String? used})> runs) {
  final out = <String, String>{};
  for (final r in runs) {
    if (r.alias != null && r.used != null) out.putIfAbsent(r.alias!, () => prettyModelId(r.used!));
  }
  ceoModelVersions.value = out;
}
const ceoEfforts = <({String id, String label})>[
  (id: 'low', label: 'Low'),
  (id: 'medium', label: 'Medium'),
  (id: 'high', label: 'High'),
];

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

/// DEV-000263: ONE small chip for model and effort ("Opus · High"), so the message box keeps a single row of controls.
/// Its menu has both lists; "Default" clears a choice.
class PickChips extends StatelessWidget {
  const PickChips({super.key, required this.pick, this.usedModel, this.enabled = true});
  final CeoPick pick;
  final String? usedModel;
  final bool enabled;

  @override
  Widget build(BuildContext context) {
    return ListenableBuilder(
      listenable: Listenable.merge([pick, ceoModelVersions]),
      builder: (context, _) {
        final versions = ceoModelVersions.value;
        String name(({String id, String label}) x) => versions[x.id] ?? x.label;
        final m = ceoModels.where((x) => x.id == pick.model).firstOrNull;
        final e = ceoEfforts.where((x) => x.id == pick.effort).firstOrNull;
        final model = m != null ? name(m) : (usedModel != null ? prettyModelId(usedModel!) : null);
        final label = pickLabel(model, e?.label);
        final muted = Wa.muted(context);
        Widget head(String t) => Text(t, style: Ty.small.copyWith(color: muted, fontWeight: FontWeight.w700));
        return PopupMenuButton<String>(
          enabled: enabled,
          tooltip: 'Model and effort',
          onSelected: (v) {
            final id = v.substring(2);
            if (v.startsWith('m:')) pick.set(model: id.isEmpty ? null : id, clearModel: id.isEmpty);
            if (v.startsWith('e:')) pick.set(effort: id.isEmpty ? null : id, clearEffort: id.isEmpty);
          },
          itemBuilder: (_) => [
            PopupMenuItem(enabled: false, height: 32, child: head('Model')),
            CheckedPopupMenuItem(value: 'm:', checked: pick.model == null, child: const Text('Default')),
            for (final x in ceoModels) CheckedPopupMenuItem(value: 'm:${x.id}', checked: pick.model == x.id, child: Text(name(x))),
            const PopupMenuDivider(),
            PopupMenuItem(enabled: false, height: 32, child: head('Effort')),
            CheckedPopupMenuItem(value: 'e:', checked: pick.effort == null, child: const Text('Default')),
            for (final x in ceoEfforts) CheckedPopupMenuItem(value: 'e:${x.id}', checked: pick.effort == x.id, child: Text(x.label)),
          ],
          child: ComposerChip(icon: Icons.tune_rounded, label: label),
        );
      },
    );
  }
}

/// "Opus · High", "Opus", "High" or "Model" when both are the default.
String pickLabel(String? model, String? effort) => [?model, ?effort].isEmpty ? 'Model' : [?model, ?effort].join(' · ');

/// The small pill used for every control in the Sarvi message box (project, model / effort).
class ComposerChip extends StatelessWidget {
  const ComposerChip({super.key, required this.label, this.icon, this.leading, this.maxWidth = 130});
  final String label;
  final IconData? icon;
  final Widget? leading;
  final double maxWidth;

  @override
  Widget build(BuildContext context) => ConstrainedBox(
    // 40px tall touch area; the pill inside stays small.
    constraints: const BoxConstraints(minHeight: 40),
    child: Center(
      widthFactor: 1,
      child: Container(
        constraints: BoxConstraints(maxWidth: maxWidth),
        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
        decoration: BoxDecoration(color: Wa.bg(context), borderRadius: BorderRadius.circular(Rad.pill), border: Border.all(color: Wa.border(context))),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            ?leading,
            if (leading == null && icon != null) Icon(icon, size: 14, color: Wa.muted(context)),
            const SizedBox(width: 5),
            Flexible(
              child: Text(label, maxLines: 1, overflow: TextOverflow.ellipsis, style: Ty.small.copyWith(color: Wa.text(context), fontWeight: FontWeight.w600)),
            ),
          ],
        ),
      ),
    ),
  );
}
