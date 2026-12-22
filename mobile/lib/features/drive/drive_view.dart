import 'dart:async';
import 'dart:io';

import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../../app/locator.dart';
import '../../app/theme.dart';
import '../../app/ui.dart';
import '../../core/backend.dart';
import '../../core/ist.dart';
import '../../data/drive_repository.dart';
import '../../services/session_service.dart';
import 'drive_viewer.dart';

/// SarvDrive (web `/drive`) — browse folders, search, upload, star, rename, Trash / restore.
/// Sharing, labels and versions are managed on the web for now; server checks every call anyway.
class DriveView extends StatefulWidget {
  const DriveView({super.key});

  @override
  State<DriveView> createState() => _DriveViewState();
}

class _DriveViewState extends State<DriveView> {
  static const _views = [
    ('folder', 'My Drive', Icons.folder_outlined),
    ('shared', 'Shared with me', Icons.people_outline_rounded),
    ('starred', 'Starred', Icons.star_outline_rounded),
    ('recent', 'Recent', Icons.schedule_rounded),
    ('trash', 'Trash', Icons.delete_outline_rounded),
  ];

  final _repo = locator<DriveRepository>();
  final bool _canEdit = locator<SessionService>().me.can('drive', 'edit');
  final _search = TextEditingController();
  Timer? _debounce;

  String _view = 'folder';
  String? _folderId;
  String _q = '';
  DriveListing? _data;
  String? _error;
  bool _busy = false;

  /// List / Grid — remembered (same idea as web `drive.layout`).
  bool _grid = false;
  static const _layoutKey = 'core.drive.layout';

  /// Juna request (tab / folder badalla) cha result nako.
  int _gen = 0;

  bool get _atRoot => _view != 'folder' || _folderId == null;

  @override
  void initState() {
    super.initState();
    _load();
    SharedPreferences.getInstance().then((p) {
      if (mounted && p.getString(_layoutKey) == 'grid') setState(() => _grid = true);
    });
  }

  Future<void> _setGrid(bool grid) async {
    setState(() => _grid = grid);
    (await SharedPreferences.getInstance()).setString(_layoutKey, grid ? 'grid' : 'list');
  }

  @override
  void dispose() {
    _debounce?.cancel();
    _search.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    final gen = ++_gen;
    setState(() => _error = null);
    try {
      final d = await _repo.list(view: _view, parentId: _view == 'folder' ? _folderId : null, q: _q);
      if (mounted && gen == _gen) setState(() => _data = d);
    } catch (e) {
      if (mounted && gen == _gen) setState(() => _error = errorText(e));
    }
  }

  void _toast(String m) => ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(m)));

  void _goView(String v) {
    _search.clear();
    setState(() {
      _view = v;
      _folderId = null;
      _q = '';
      _data = null;
    });
    _load();
  }

  void _openFolder(String? id) {
    setState(() {
      _folderId = id;
      _data = null;
    });
    _load();
  }

  /// System back = go up one folder, not leave the screen.
  void _up() {
    if (_view != 'folder') return _goView('folder');
    final path = _data?.path ?? const [];
    _openFolder(path.length > 1 ? path[path.length - 2].id : null);
  }

  Future<void> _act(Future<void> Function() fn, {String? ok}) async {
    setState(() => _busy = true);
    try {
      await fn();
      if (ok != null) _toast(ok);
      await _load();
    } catch (e) {
      _toast(errorText(e));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<String?> _ask(String title, {String initial = '', String hint = ''}) {
    final c = TextEditingController(text: initial);
    return showDialog<String>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(title),
        content: TextField(controller: c, autofocus: true, maxLength: 120, decoration: InputDecoration(hintText: hint), onSubmitted: (v) => Navigator.pop(ctx, v.trim())),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
          FilledButton(onPressed: () => Navigator.pop(ctx, c.text.trim()), child: const Text('OK')),
        ],
      ),
    );
  }

  Future<bool> _confirm(String title, String body, String action) async =>
      await showDialog<bool>(
        context: context,
        builder: (ctx) => AlertDialog(
          title: Text(title),
          content: Text(body),
          actions: [
            TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Cancel')),
            FilledButton(onPressed: () => Navigator.pop(ctx, true), child: Text(action)),
          ],
        ),
      ) ??
      false;

  Future<void> _newFolder() async {
    final name = await _ask('New folder', hint: 'Folder name');
    if (name == null || name.isEmpty) return;
    await _act(() => _repo.createFolder(_folderId, name));
  }

  Future<void> _upload() async {
    final picked = await FilePicker.pickFiles();
    if (picked.isEmpty) return;
    setState(() => _busy = true);
    var done = 0;
    for (final f in picked) {
      if (f.path == null) continue;
      try {
        await _repo.upload(_folderId, File(f.path!), f.name);
        done++;
      } catch (e) {
        _toast('${f.name}: ${errorText(e)}');
      }
    }
    if (mounted) setState(() => _busy = false);
    if (done > 0) _toast('Uploaded ($done)');
    await _load();
  }

  /// Download → open inside the app (DEV-000197). Share is a separate button in the viewer.
  Future<void> _openFile(DriveItem item) async {
    setState(() => _busy = true);
    try {
      final file = await _repo.download(item);
      if (!mounted) return;
      await DriveViewer.open(context, item, file);
    } catch (e) {
      _toast(errorText(e));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  /// Download = fetch (audited) and save to the phone, same as the viewer's Download button.
  Future<void> _download(DriveItem item) async {
    setState(() => _busy = true);
    try {
      final file = await _repo.download(item);
      final msg = await DriveViewer.saveToDevice(item, file);
      if (mounted) _toast(msg);
    } catch (e) {
      _toast(errorText(e));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _menu(DriveItem it, String action) async {
    switch (action) {
      case 'download':
        return _download(it);
      case 'open':
        return it.isFolder ? _openFolder(it.id) : _openFile(it);
      case 'star':
        return _act(() => _repo.star(it.id, !it.starred));
      case 'rename':
        final name = await _ask('Rename', initial: it.name);
        if (name == null || name.isEmpty || name == it.name) return;
        return _act(() => _repo.rename(it.id, name));
      case 'trash':
        if (await _confirm('Move to Trash?', 'You can restore it later from Trash.', 'Move to Trash')) {
          return _act(() => _repo.trash(it.id, true));
        }
      case 'restore':
        return _act(() => _repo.trash(it.id, false), ok: 'Restored');
      case 'purge':
        if (await _confirm('Delete forever?', 'This permanently deletes the item (and everything inside a folder). It cannot be undone.', 'Delete forever')) {
          return _act(() => _repo.purge(it.id), ok: 'Deleted');
        }
    }
  }

  static (IconData, Color) _look(DriveItem it) {
    if (it.isFolder) return (Icons.folder_rounded, const Color(0xFFF59E0B));
    final n = it.name.toLowerCase();
    final m = it.mime.toLowerCase();
    if (m == 'application/pdf' || n.endsWith('.pdf')) return (Icons.picture_as_pdf_rounded, const Color(0xFFE11D48));
    if (m.startsWith('image/')) return (Icons.image_rounded, const Color(0xFF8B5CF6));
    if (RegExp(r'sheet|excel|csv').hasMatch(m) || RegExp(r'\.(xlsx?|csv)$').hasMatch(n)) return (Icons.table_chart_rounded, const Color(0xFF059669));
    if (RegExp(r'presentation|powerpoint').hasMatch(m) || RegExp(r'\.pptx?$').hasMatch(n)) return (Icons.slideshow_rounded, const Color(0xFFEA580C));
    if (RegExp(r'word|msword').hasMatch(m) || RegExp(r'\.(docx?|txt)$').hasMatch(n)) return (Icons.description_rounded, const Color(0xFF2563EB));
    if (RegExp(r'zip|compressed').hasMatch(m) || n.endsWith('.zip')) return (Icons.folder_zip_rounded, const Color(0xFF64748B));
    return (Icons.insert_drive_file_rounded, const Color(0xFF64748B));
  }

  static String _size(int n) => n >= 1048576 ? '${(n / 1048576).toStringAsFixed(1)} MB' : (n >= 1024 ? '${(n / 1024).round()} KB' : '$n B');

  Widget _row(DriveItem it) {
    final (icon, color) = _look(it);
    final inTrash = _view == 'trash';
    final sub = [
      if (!it.isFolder) _size(it.size),
      istListDate(inTrash ? it.trashedAt : it.updatedAt),
      if (_view == 'shared') it.ownerName,
    ].join(' · ');
    return AppRow(
      leading: Container(
        width: 40,
        height: 40,
        decoration: BoxDecoration(color: color.withValues(alpha: .12), shape: BoxShape.circle),
        child: Icon(icon, color: color, size: 20),
      ),
      title: Row(
        children: [
          Flexible(child: Text(it.name, maxLines: 1, overflow: TextOverflow.ellipsis)),
          if (it.shared) ...[const SizedBox(width: 6), Icon(Icons.people_outline_rounded, size: 15, color: Wa.muted(context))],
        ],
      ),
      lines: [Text(sub)],
      onTap: inTrash ? null : () => _menu(it, 'open'),
      trailing: PopupMenuButton<String>(
        onSelected: (a) => _menu(it, a),
        itemBuilder: (_) => _menuItems(it, inTrash),
      ),
    );
  }

  List<PopupMenuEntry<String>> _menuItems(DriveItem it, bool inTrash) => [
    if (!inTrash) const PopupMenuItem(value: 'open', child: Text('Open')),
    if (!inTrash && !it.isFolder) const PopupMenuItem(value: 'download', child: Text('Download')),
    if (!inTrash) PopupMenuItem(value: 'star', child: Text(it.starred ? 'Remove star' : 'Star')),
    if (!inTrash && _canEdit && it.canEdit) const PopupMenuItem(value: 'rename', child: Text('Rename')),
    if (!inTrash && _canEdit && it.canEdit) const PopupMenuItem(value: 'trash', child: Text('Move to Trash')),
    if (inTrash && _canEdit && it.canEdit) const PopupMenuItem(value: 'restore', child: Text('Restore')),
    if (inTrash && _canEdit && it.isOwner) const PopupMenuItem(value: 'purge', child: Text('Delete forever')),
  ];

  Widget _tile(DriveItem it) {
    final (icon, color) = _look(it);
    final inTrash = _view == 'trash';
    return Material(
      color: Theme.of(context).colorScheme.surfaceContainerHighest.withValues(alpha: .5),
      borderRadius: BorderRadius.circular(12),
      child: InkWell(
        borderRadius: BorderRadius.circular(12),
        onTap: inTrash ? null : () => _menu(it, 'open'),
        child: Padding(
          padding: const EdgeInsets.fromLTRB(8, 0, 0, 8),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Align(
                alignment: Alignment.centerRight,
                child: PopupMenuButton<String>(onSelected: (a) => _menu(it, a), itemBuilder: (_) => _menuItems(it, inTrash)),
              ),
              Expanded(child: Center(child: Icon(icon, color: color, size: 44))),
              Padding(
                padding: const EdgeInsets.only(right: 8),
                child: Text(it.name, maxLines: 2, overflow: TextOverflow.ellipsis, style: Ty.small),
              ),
            ],
          ),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final data = _data;
    final rows = data?.rows ?? const <DriveItem>[];
    final path = data?.path ?? const [];
    return PopScope(
      canPop: _atRoot,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop) _up();
      },
      child: Scaffold(
        appBar: subBar(
          context,
          'SarvDrive',
          // "New folder" lives in the app bar so the one floating button (Upload) stays alone.
          actions: [
            IconButton(
              tooltip: _grid ? 'List view' : 'Grid view',
              onPressed: () => _setGrid(!_grid),
              icon: Icon(_grid ? Icons.view_list_rounded : Icons.grid_view_rounded),
            ),
            if (_canEdit && _view == 'folder') IconButton(tooltip: 'New folder', onPressed: _busy ? null : _newFolder, icon: const Icon(Icons.create_new_folder_outlined)),
          ],
          bottom: PreferredSize(
            preferredSize: Size.fromHeight(_busy ? 3 : 0),
            child: _busy ? const LinearProgressIndicator(minHeight: 3) : const SizedBox.shrink(),
          ),
        ),
        floatingActionButton: _canEdit && _view == 'folder' ? AppFab(heroTag: 'upload', onPressed: _busy ? null : _upload, icon: Icons.upload_rounded, label: 'Upload') : null,
        body: Column(
          children: [
            SizedBox(
              height: 52,
              child: ListView(
                scrollDirection: Axis.horizontal,
                padding: const EdgeInsets.symmetric(horizontal: Sp.side, vertical: 4),
                children: [
                  for (final v in _views)
                    Padding(
                      padding: const EdgeInsets.only(right: Sp.sm),
                      child: FilterPill(label: v.$2, icon: v.$3, selected: _view == v.$1, onTap: () => _goView(v.$1)),
                    ),
                ],
              ),
            ),
            Padding(
              padding: const EdgeInsets.fromLTRB(Sp.side, Sp.sm, Sp.side, 6),
              child: TextField(
                controller: _search,
                textInputAction: TextInputAction.search,
                decoration: const InputDecoration(
                  hintText: 'Search in Drive',
                  prefixIcon: Icon(Icons.search_rounded),
                ),
                onChanged: (v) {
                  _debounce?.cancel();
                  _debounce = Timer(const Duration(milliseconds: 350), () {
                    _q = v.trim();
                    _load();
                  });
                },
              ),
            ),
            if (_view == 'folder' && _q.isEmpty && path.isNotEmpty)
              Padding(
                padding: const EdgeInsets.fromLTRB(Sp.side, 0, Sp.side, 4),
                child: Align(
                  alignment: Alignment.centerLeft,
                  child: Text('My Drive  ›  ${path.map((p) => p.name).join('  ›  ')}', style: Ty.small.copyWith(color: Wa.muted(context))),
                ),
              ),
            Expanded(
              child: _error != null && data == null
                  ? Center(child: ErrorCard(title: "Couldn't load SarvDrive", message: _error, onRetry: _load))
                  : data == null
                      ? const LoadingState()
                      : RefreshIndicator(
                          onRefresh: _load,
                          child: rows.isEmpty
                              ? ListView(
                                  children: [
                                    Padding(
                                      padding: const EdgeInsets.only(top: 48),
                                      child: EmptyState(
                                        icon: Icons.folder_open_rounded,
                                        title: _q.isNotEmpty
                                            ? 'Nothing matches your search.'
                                            : switch (_view) {
                                                'trash' => 'Trash is empty.',
                                                'shared' => 'Nothing has been shared with you yet.',
                                                'starred' => 'No starred items.',
                                                'recent' => 'No files yet.',
                                                _ => 'This folder is empty.',
                                              },
                                      ),
                                    ),
                                  ],
                                )
                              : _grid
                                  ? GridView.builder(
                                      padding: const EdgeInsets.fromLTRB(Sp.side, Sp.sm, Sp.side, fabClearance),
                                      gridDelegate: const SliverGridDelegateWithMaxCrossAxisExtent(maxCrossAxisExtent: 160, mainAxisSpacing: 10, crossAxisSpacing: 10, childAspectRatio: .95),
                                      itemCount: rows.length,
                                      itemBuilder: (_, i) => _tile(rows[i]),
                                    )
                                  : ListView.builder(
                                      padding: const EdgeInsets.only(bottom: fabClearance),
                                      itemCount: rows.length,
                                      itemBuilder: (_, i) => _row(rows[i]),
                                    ),
                        ),
            ),
          ],
        ),
      ),
    );
  }
}
