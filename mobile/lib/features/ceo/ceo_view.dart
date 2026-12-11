import 'dart:async';

import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../app/theme.dart';
import '../../core/backend.dart';
import '../../data/ceo_repository.dart';

/// CEO agent — ChatGPT sarkha: davikade drawer madhe chats, madhe chat, khali message box.
/// Web `src/pages/master/Ceo.tsx` sarkhech. Claude key ani navin project web Settings madhun.
class CeoView extends StatefulWidget {
  const CeoView({super.key});

  @override
  State<CeoView> createState() => _CeoViewState();
}

class _CeoViewState extends State<CeoView> {
  final _repo = CeoRepository();
  final _subs = <StreamSubscription<Object?>>[];
  List<CeoTask>? _tasks;
  List<CeoProject> _projects = const [];
  bool _hasKey = true;
  String? _selected;

  @override
  void initState() {
    super.initState();
    _subs
      ..add(_repo.tasks().listen((v) => setState(() => _tasks = v), onError: (_) => setState(() => _tasks = const [])))
      ..add(_repo.projects().listen((v) => setState(() => _projects = v), onError: (_) {}))
      ..add(_repo.hasKey().listen((v) => setState(() => _hasKey = v), onError: (_) {}));
  }

  @override
  void dispose() {
    for (final s in _subs) {
      s.cancel();
    }
    super.dispose();
  }

  CeoTask? get _task => _tasks?.where((x) => x.id == _selected).firstOrNull;

  void _open(String? id) => setState(() => _selected = id);

  @override
  Widget build(BuildContext context) {
    final task = _task;
    return Scaffold(
      backgroundColor: Wa.surface(context),
      appBar: AppBar(
        backgroundColor: Wa.surface(context),
        surfaceTintColor: Colors.transparent,
        titleSpacing: 0,
        title: Text(task == null ? 'CEO Agent' : task.command, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w600)),
        actions: [
          IconButton(tooltip: 'New chat', icon: const Icon(Icons.edit_square), onPressed: () => _open(null)),
        ],
      ),
      drawer: Drawer(
        backgroundColor: Wa.surface2(context),
        child: SafeArea(
          child: Builder(
            builder: (dc) => _ChatList(
              tasks: _tasks,
              projects: _projects,
              selected: _selected,
              onSelect: (id) {
                Navigator.of(dc).pop();
                _open(id);
              },
            ),
          ),
        ),
      ),
      body: SafeArea(
        top: false,
        child: task == null
            ? _NewChat(repo: _repo, projects: _projects, hasKey: _hasKey, onSent: _open)
            : _TaskChat(key: ValueKey(task.id), repo: _repo, task: task, projects: _projects),
      ),
    );
  }
}

String _projectName(List<CeoProject> ps, String? id) => id == null ? '' : (ps.where((p) => p.id == id).firstOrNull?.name ?? id);

Color _statusColor(String s) => switch (s) {
  'preview' => Colors.deepPurple,
  'deployed' || 'done' => Colors.green,
  'failed' => Colors.red,
  'needsProject' => Colors.orange,
  'rejected' => Colors.grey,
  _ => Colors.blue,
};

String _ago(DateTime? d) {
  if (d == null) return '';
  final m = DateTime.now().difference(d).inMinutes;
  if (m < 1) return 'now';
  if (m < 60) return '${m}m';
  if (m < 60 * 24) return '${m ~/ 60}h';
  return '${m ~/ (60 * 24)}d';
}

class _ChatList extends StatelessWidget {
  const _ChatList({required this.tasks, required this.projects, required this.selected, required this.onSelect});
  final List<CeoTask>? tasks;
  final List<CeoProject> projects;
  final String? selected;
  final void Function(String? id) onSelect;

  @override
  Widget build(BuildContext context) {
    final list = tasks;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(12, 12, 12, 8),
          child: OutlinedButton.icon(
            style: OutlinedButton.styleFrom(alignment: Alignment.centerLeft, padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 14), backgroundColor: Wa.surface(context)),
            onPressed: () => onSelect(null),
            icon: const Icon(Icons.edit_square, size: 18),
            label: const Text('New chat'),
          ),
        ),
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 4, 16, 4),
          child: Text('CHATS', style: TextStyle(fontSize: 11, fontWeight: FontWeight.w600, letterSpacing: .6, color: Wa.muted(context))),
        ),
        Expanded(
          child: list == null
              ? const Center(child: CircularProgressIndicator())
              : list.isEmpty
              ? Padding(padding: const EdgeInsets.all(16), child: Text('No commands yet', style: TextStyle(color: Wa.muted(context))))
              : ListView.builder(
                  padding: const EdgeInsets.symmetric(horizontal: 8),
                  itemCount: list.length,
                  itemBuilder: (_, i) {
                    final x = list[i];
                    final on = x.id == selected;
                    return Material(
                      color: on ? Wa.surface(context) : Colors.transparent,
                      borderRadius: BorderRadius.circular(10),
                      child: InkWell(
                        borderRadius: BorderRadius.circular(10),
                        onTap: () => onSelect(x.id),
                        child: Padding(
                          padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 9),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(x.command, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 14)),
                              const SizedBox(height: 3),
                              Row(
                                children: [
                                  Container(width: 6, height: 6, decoration: BoxDecoration(color: _statusColor(x.status), shape: BoxShape.circle)),
                                  const SizedBox(width: 6),
                                  Expanded(
                                    child: Text(
                                      [ceoStatusLabel[x.status] ?? x.status, if (x.projectId != null) _projectName(projects, x.projectId)].join(' · '),
                                      maxLines: 1,
                                      overflow: TextOverflow.ellipsis,
                                      style: TextStyle(fontSize: 11, color: Wa.muted(context)),
                                    ),
                                  ),
                                  Text(_ago(x.createdAt), style: TextStyle(fontSize: 11, color: Wa.muted(context))),
                                ],
                              ),
                            ],
                          ),
                        ),
                      ),
                    );
                  },
                ),
        ),
      ],
    );
  }
}

/// Khalcha message box — ucchi majkurasobat vadhte, gol send button.
class _Composer extends StatelessWidget {
  const _Composer({required this.controller, required this.onSend, required this.sending, required this.hint, this.enabled = true, this.leading});
  final TextEditingController controller;
  final VoidCallback onSend;
  final bool sending;
  final bool enabled;
  final String hint;
  final Widget? leading;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.fromLTRB(12, 4, 12, 12),
      child: Container(
        decoration: BoxDecoration(
          color: Wa.surface(context),
          borderRadius: BorderRadius.circular(24),
          border: Border.all(color: Wa.border(context)),
          boxShadow: [BoxShadow(color: Colors.black.withValues(alpha: .05), blurRadius: 10, offset: const Offset(0, 2))],
        ),
        padding: const EdgeInsets.fromLTRB(16, 6, 8, 8),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            TextField(
              controller: controller,
              enabled: enabled,
              minLines: 1,
              maxLines: 6,
              maxLength: 4000,
              textCapitalization: TextCapitalization.sentences,
              decoration: InputDecoration(hintText: hint, border: InputBorder.none, isDense: true, counterText: '', filled: false),
            ),
            Row(
              children: [
                Expanded(child: leading ?? const SizedBox()),
                ValueListenableBuilder(
                  valueListenable: controller,
                  builder: (_, v, _) {
                    final ok = enabled && !sending && v.text.trim().length >= 3;
                    return SizedBox(
                      width: 36,
                      height: 36,
                      child: IconButton.filled(
                        padding: EdgeInsets.zero,
                        style: IconButton.styleFrom(backgroundColor: Wa.accent, disabledBackgroundColor: Wa.surface2(context)),
                        onPressed: ok ? onSend : null,
                        icon: sending
                            ? const SizedBox(width: 16, height: 16, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white))
                            : Icon(Icons.arrow_upward_rounded, size: 20, color: ok ? Colors.white : Wa.muted(context)),
                      ),
                    );
                  },
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}

class _NewChat extends StatefulWidget {
  const _NewChat({required this.repo, required this.projects, required this.hasKey, required this.onSent});
  final CeoRepository repo;
  final List<CeoProject> projects;
  final bool hasKey;
  final void Function(String id) onSent;

  @override
  State<_NewChat> createState() => _NewChatState();
}

class _NewChatState extends State<_NewChat> {
  final _text = TextEditingController();
  String? _project;
  bool _sending = false;

  @override
  void dispose() {
    _text.dispose();
    super.dispose();
  }

  Future<void> _send() async {
    setState(() => _sending = true);
    try {
      final id = await widget.repo.send(_text.text.trim(), _project);
      _text.clear();
      widget.onSent(id);
    } on AppError catch (e) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.message)));
    } finally {
      if (mounted) setState(() => _sending = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Column(
      children: [
        Expanded(
          child: Center(
            child: SingleChildScrollView(
              padding: const EdgeInsets.all(28),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Container(
                    width: 52,
                    height: 52,
                    decoration: BoxDecoration(color: Wa.accent.withValues(alpha: .1), borderRadius: BorderRadius.circular(16)),
                    child: const Icon(Icons.smart_toy_outlined, color: Wa.accent, size: 28),
                  ),
                  const SizedBox(height: 16),
                  const Text('What should we build today?', textAlign: TextAlign.center, style: TextStyle(fontSize: 20, fontWeight: FontWeight.w600)),
                  const SizedBox(height: 8),
                  Text(
                    'Describe the change. The CEO works on a separate branch, shows a preview and deploys only after you approve.',
                    textAlign: TextAlign.center,
                    style: TextStyle(fontSize: 13, color: Wa.muted(context), height: 1.4),
                  ),
                  if (!widget.hasKey) ...[
                    const SizedBox(height: 14),
                    Container(
                      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
                      decoration: BoxDecoration(color: Colors.amber.withValues(alpha: .12), borderRadius: BorderRadius.circular(20)),
                      child: const Text('Add a Claude key in the web panel Settings to start.', style: TextStyle(fontSize: 12, color: Color(0xFFB45309))),
                    ),
                  ],
                ],
              ),
            ),
          ),
        ),
        _Composer(
          controller: _text,
          onSend: _send,
          sending: _sending,
          hint: 'Message the CEO…',
          leading: Align(
            alignment: Alignment.centerLeft,
            child: Container(
              padding: const EdgeInsets.symmetric(horizontal: 10),
              decoration: BoxDecoration(color: Wa.surface2(context), borderRadius: BorderRadius.circular(20)),
              child: DropdownButtonHideUnderline(
                child: DropdownButton<String?>(
                  value: _project,
                  isDense: true,
                  style: TextStyle(fontSize: 12, color: Wa.text(context)),
                  items: [
                    const DropdownMenuItem(value: null, child: Text('Auto — detect project')),
                    for (final p in widget.projects) DropdownMenuItem(value: p.id, child: Text(p.name)),
                  ],
                  onChanged: (v) => setState(() => _project = v),
                ),
              ),
            ),
          ),
        ),
      ],
    );
  }
}

class _TaskChat extends StatefulWidget {
  const _TaskChat({super.key, required this.repo, required this.task, required this.projects});
  final CeoRepository repo;
  final CeoTask task;
  final List<CeoProject> projects;

  @override
  State<_TaskChat> createState() => _TaskChatState();
}

class _TaskChatState extends State<_TaskChat> {
  final _text = TextEditingController();
  final _scroll = ScrollController();
  StreamSubscription<List<CeoEvent>>? _sub;
  List<CeoEvent>? _events;
  String? _acting;

  @override
  void initState() {
    super.initState();
    _sub = widget.repo.events(widget.task.id).listen((v) {
      setState(() => _events = v);
      _toEnd();
    });
  }

  @override
  void didUpdateWidget(_TaskChat old) {
    super.didUpdateWidget(old);
    if (old.task.progress != widget.task.progress) _toEnd();
  }

  void _toEnd() => WidgetsBinding.instance.addPostFrameCallback((_) {
    if (_scroll.hasClients) _scroll.animateTo(_scroll.position.maxScrollExtent, duration: const Duration(milliseconds: 250), curve: Curves.easeOut);
  });

  @override
  void dispose() {
    _sub?.cancel();
    _text.dispose();
    _scroll.dispose();
    super.dispose();
  }

  CeoProject? get _project => widget.projects.where((p) => p.id == widget.task.projectId).firstOrNull;

  Future<void> _act(String action, {String? text, String? projectId}) async {
    setState(() => _acting = action);
    try {
      await widget.repo.action(widget.task.id, action, text: text, projectId: projectId);
      if (action == 'changes') _text.clear();
    } on AppError catch (e) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.message)));
    } finally {
      if (mounted) setState(() => _acting = null);
    }
  }

  Future<void> _confirm(String action, String title, String body, {bool danger = false}) async {
    final ok = await showDialog<bool>(
      context: context,
      builder: (c) => AlertDialog(
        title: Text(title),
        content: Text(body),
        actions: [
          TextButton(onPressed: () => Navigator.pop(c, false), child: const Text('Cancel')),
          FilledButton(
            style: danger ? FilledButton.styleFrom(backgroundColor: Colors.red) : null,
            onPressed: () => Navigator.pop(c, true),
            child: Text(title),
          ),
        ],
      ),
    );
    if (ok == true) await _act(action);
  }

  String _youText(CeoEvent e) => switch (e.action) {
    null || 'changes' => e.text ?? '',
    'pick' => 'Project: ${_projectName(widget.projects, e.projectId)}',
    'approve' => 'Approved — deploy',
    'reject' => 'Discarded',
    'apk' => 'Asked for production APK',
    'live' => 'Asked to make web live',
    _ => e.text ?? '',
  };

  @override
  Widget build(BuildContext context) {
    final task = widget.task;
    final project = _project;
    final branch = project?.branch ?? 'main';
    final events = _events;
    final actions = <Widget>[
      if (!task.busy && task.previewUrl != null && task.status == 'preview')
        OutlinedButton.icon(onPressed: () => launchUrl(Uri.parse(task.previewUrl!), mode: LaunchMode.externalApplication), icon: const Icon(Icons.open_in_new, size: 16), label: const Text('Open preview')),
      if (!task.busy && task.apkUrl != null && const {'preview', 'deployed'}.contains(task.status))
        OutlinedButton.icon(onPressed: () => launchUrl(Uri.parse(task.apkUrl!), mode: LaunchMode.externalApplication), icon: const Icon(Icons.download, size: 16), label: const Text('Download APK')),
      if (!task.busy && task.status == 'preview') ...[
        FilledButton.icon(
          style: FilledButton.styleFrom(backgroundColor: Colors.green),
          onPressed: _acting != null ? null : () => _confirm('approve', 'Deploy', 'The CEO will pull the latest $branch, merge these changes, run checks, push and deploy the backend. Web live and APK stay separate.'),
          icon: const Icon(Icons.rocket_launch_outlined, size: 16),
          label: const Text('Deploy'),
        ),
      ],
      if (!task.busy && const {'preview', 'failed'}.contains(task.status))
        TextButton.icon(
          onPressed: _acting != null ? null : () => _confirm('reject', 'Discard', 'The branch and all its changes will be deleted. Nothing is deployed.', danger: true),
          icon: const Icon(Icons.delete_outline, size: 16),
          label: const Text('Discard'),
        ),
      if (!task.busy && task.status == 'deployed' && project?.web == true)
        FilledButton.icon(
          onPressed: _acting != null ? null : () => _confirm('live', 'Make web live', 'Deploys the current $branch to the production website.'),
          icon: const Icon(Icons.public, size: 16),
          label: const Text('Make web live'),
        ),
      if (!task.busy && task.status == 'deployed' && project?.mobile == true)
        OutlinedButton.icon(onPressed: _acting != null ? null : () => _act('apk'), icon: const Icon(Icons.phone_android, size: 16), label: const Text('Production APK')),
    ];

    return Column(
      children: [
        Expanded(
          child: events == null
              ? const Center(child: CircularProgressIndicator())
              : ListView(
                  controller: _scroll,
                  padding: const EdgeInsets.fromLTRB(16, 16, 16, 8),
                  children: [
                    for (final e in events) _Message(e: e, youText: _youText(e)),
                    if (task.busy)
                      _Thinking(text: task.progress ?? (task.waiting ? 'Starting the cloud job (about a minute)…' : (ceoStatusLabel[task.status] ?? task.status))),
                  ],
                ),
        ),
        if (!task.busy && task.status == 'needsProject')
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 0, 16, 8),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Text('Which project is this for?', style: TextStyle(fontWeight: FontWeight.w600)),
                const SizedBox(height: 6),
                Wrap(
                  spacing: 8,
                  runSpacing: 8,
                  children: [
                    for (final id in {...task.candidates, ...widget.projects.map((p) => p.id)})
                      ActionChip(label: Text(_projectName(widget.projects, id)), onPressed: _acting != null ? null : () => _act('pick', projectId: id)),
                  ],
                ),
              ],
            ),
          ),
        if (actions.isNotEmpty)
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 0, 16, 4),
            child: Align(alignment: Alignment.centerLeft, child: Wrap(spacing: 8, runSpacing: 8, children: actions)),
          ),
        _Composer(
          controller: _text,
          enabled: task.canChange,
          sending: _acting == 'changes',
          onSend: () => _act('changes', text: _text.text.trim()),
          hint: task.canChange
              ? 'What else should change?'
              : task.busy
              ? 'The CEO is working…'
              : task.status == 'needsProject'
              ? 'Choose a project above'
              : 'This chat is finished — start a new chat',
        ),
      ],
    );
  }
}

class _Message extends StatelessWidget {
  const _Message({required this.e, required this.youText});
  final CeoEvent e;
  final String youText;

  @override
  Widget build(BuildContext context) {
    if (e.role == 'you') {
      return Align(
        alignment: Alignment.centerRight,
        child: Container(
          margin: const EdgeInsets.only(bottom: 14, left: 48),
          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
          decoration: BoxDecoration(color: Wa.surface2(context), borderRadius: BorderRadius.circular(20)),
          child: SelectableText(youText, style: const TextStyle(fontSize: 14, height: 1.4)),
        ),
      );
    }
    if (e.role == 'system') {
      return Container(
        margin: const EdgeInsets.only(bottom: 14),
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
        decoration: e.error ? BoxDecoration(color: Colors.red.withValues(alpha: .08), borderRadius: BorderRadius.circular(12)) : null,
        child: SelectableText(
          (e.text ?? '').replaceAll('```', ''),
          textAlign: e.error ? TextAlign.start : TextAlign.center,
          style: TextStyle(fontSize: 12, color: e.error ? Colors.red.shade700 : Wa.muted(context)),
        ),
      );
    }
    return Padding(
      padding: const EdgeInsets.only(bottom: 16),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const _Avatar(),
          const SizedBox(width: 10),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const SizedBox(height: 4),
                _Rich(text: e.text ?? ''),
                if (e.link != null)
                  TextButton.icon(
                    style: TextButton.styleFrom(padding: EdgeInsets.zero),
                    onPressed: () => launchUrl(Uri.parse(e.link!), mode: LaunchMode.externalApplication),
                    icon: const Icon(Icons.download, size: 16),
                    label: const Text('Download APK'),
                  ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class _Avatar extends StatelessWidget {
  const _Avatar({this.child});
  final Widget? child;

  @override
  Widget build(BuildContext context) => Container(
    width: 30,
    height: 30,
    decoration: BoxDecoration(shape: BoxShape.circle, border: Border.all(color: Wa.border(context)), color: Wa.surface(context)),
    child: Center(child: child ?? const Icon(Icons.smart_toy_outlined, size: 17, color: Wa.accent)),
  );
}

/// ``` blocks monospace madhe (web `Rich` sarkha).
class _Rich extends StatelessWidget {
  const _Rich({required this.text});
  final String text;

  @override
  Widget build(BuildContext context) {
    final parts = text.split('```');
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        for (var i = 0; i < parts.length; i++)
          if (i.isOdd)
            Container(
              width: double.infinity,
              margin: const EdgeInsets.symmetric(vertical: 6),
              padding: const EdgeInsets.all(10),
              decoration: BoxDecoration(color: Wa.surface2(context), borderRadius: BorderRadius.circular(10)),
              child: SingleChildScrollView(
                scrollDirection: Axis.horizontal,
                child: SelectableText(parts[i].replaceFirst(RegExp(r'^\w*\n'), '').trim(), style: const TextStyle(fontFamily: 'monospace', fontSize: 11, height: 1.5)),
              ),
            )
          else if (parts[i].trim().isNotEmpty)
            SelectableText(parts[i].trim(), style: const TextStyle(fontSize: 14, height: 1.5)),
      ],
    );
  }
}

class _Thinking extends StatelessWidget {
  const _Thinking({required this.text});
  final String text;

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.only(bottom: 16),
    child: Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const _Avatar(child: SizedBox(width: 14, height: 14, child: CircularProgressIndicator(strokeWidth: 2))),
        const SizedBox(width: 10),
        Expanded(
          child: Padding(
            padding: const EdgeInsets.only(top: 6),
            child: Text(text, style: TextStyle(fontFamily: 'monospace', fontSize: 11, height: 1.5, color: Wa.muted(context))),
          ),
        ),
      ],
    ),
  );
}
