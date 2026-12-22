import 'dart:io';

import 'package:flutter/material.dart';
import 'package:gal/gal.dart';
import 'package:share_plus/share_plus.dart';
import 'package:video_player/video_player.dart';

import '../../data/drive_repository.dart';

/// DEV-000197: tapping a SarvDrive file opens it here, inside the app. Share is a separate button.
/// Image, video and text show inline; other types (PDF, Office…) show their name and "Open with…",
/// which hands the file to the phone — a PDF reader is not bundled in the app yet.
class DriveViewer extends StatefulWidget {
  const DriveViewer({super.key, required this.item, required this.file});

  final DriveItem item;
  final File file;

  static Future<void> open(BuildContext context, DriveItem item, File file) =>
      Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => DriveViewer(item: item, file: file)));

  /// Which inline viewer a file gets (by MIME type, then extension).
  static String kind(DriveItem item) {
    final ext = item.name.toLowerCase().split('.').last;
    final mime = item.mime.toLowerCase();
    if (mime.startsWith('image/') || const ['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp'].contains(ext)) return 'image';
    if (mime.startsWith('video/') || const ['mp4', 'mov', 'webm', 'm4v', 'mkv'].contains(ext)) return 'video';
    if (mime.startsWith('text/') || const ['txt', 'csv', 'md', 'log', 'json'].contains(ext)) return 'text';
    return 'other';
  }

  /// Download = keep a copy on the phone. Photos / videos go to the Gallery (Photos on iOS). Other types have no public
  /// folder an app can write to on every phone, so the system "save" sheet opens (Save to Files / Drive / Downloads).
  /// Returns the message to show.
  static Future<String> saveToDevice(DriveItem item, File file) async {
    final k = kind(item);
    if (k == 'image' || k == 'video') {
      try {
        if (!await Gal.hasAccess() && !await Gal.requestAccess()) return 'Allow photo access in phone Settings to save.';
        k == 'video' ? await Gal.putVideo(file.path) : await Gal.putImage(file.path);
        return 'Saved to ${Platform.isIOS ? 'Photos' : 'Gallery'}';
      } on GalException catch (e) {
        return e.type.message;
      }
    }
    await SharePlus.instance.share(ShareParams(files: [XFile(file.path, mimeType: item.mime.isEmpty ? null : item.mime)]));
    return 'Choose where to save the file';
  }

  @override
  State<DriveViewer> createState() => _DriveViewerState();
}

class _DriveViewerState extends State<DriveViewer> {
  VideoPlayerController? _video;
  String? _text;
  String? _error;

  @override
  void initState() {
    super.initState();
    _prepare();
  }

  Future<void> _prepare() async {
    try {
      switch (DriveViewer.kind(widget.item)) {
        case 'video':
          final c = VideoPlayerController.file(widget.file);
          _video = c;
          await c.initialize();
          await c.setLooping(false);
        case 'text':
          if (await widget.file.length() <= 2 * 1024 * 1024) _text = await widget.file.readAsString();
      }
    } catch (_) {
      _error = 'This file could not be shown here. Use Open with… to view it.';
    }
    if (mounted) setState(() {});
  }

  @override
  void dispose() {
    _video?.dispose();
    super.dispose();
  }

  Future<void> _share() => SharePlus.instance.share(
    ShareParams(files: [XFile(widget.file.path, mimeType: widget.item.mime.isEmpty ? null : widget.item.mime)]),
  );

  Future<void> _download() async {
    final messenger = ScaffoldMessenger.of(context);
    try {
      messenger.showSnackBar(SnackBar(content: Text(await DriveViewer.saveToDevice(widget.item, widget.file))));
    } catch (e) {
      messenger.showSnackBar(const SnackBar(content: Text("Couldn't save the file.")));
    }
  }

  Widget _body() {
    if (_error != null) return _fallback(_error!);
    switch (DriveViewer.kind(widget.item)) {
      case 'image':
        return InteractiveViewer(
          maxScale: 6,
          child: Center(child: Image.file(widget.file, errorBuilder: (_, _, _) => _fallback('This image could not be shown.'))),
        );
      case 'video':
        final c = _video;
        if (c == null || !c.value.isInitialized) return const Center(child: CircularProgressIndicator());
        return Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            AspectRatio(aspectRatio: c.value.aspectRatio, child: VideoPlayer(c)),
            IconButton(
              iconSize: 40,
              icon: Icon(c.value.isPlaying ? Icons.pause_circle_outline : Icons.play_circle_outline),
              onPressed: () => setState(() => c.value.isPlaying ? c.pause() : c.play()),
            ),
          ],
        );
      case 'text':
        final t = _text;
        if (t == null) return _fallback('This text file is too large to show here.');
        return SingleChildScrollView(padding: const EdgeInsets.all(16), child: SelectableText(t));
      default:
        return _fallback('No in-app preview for this file type.');
    }
  }

  Widget _fallback(String msg) => Center(
    child: Padding(
      padding: const EdgeInsets.all(24),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          const Icon(Icons.insert_drive_file_outlined, size: 56),
          const SizedBox(height: 12),
          Text(widget.item.name, textAlign: TextAlign.center, style: const TextStyle(fontWeight: FontWeight.w600)),
          const SizedBox(height: 4),
          Text(msg, textAlign: TextAlign.center),
          const SizedBox(height: 16),
          FilledButton.icon(onPressed: _share, icon: const Icon(Icons.open_in_new), label: const Text('Open with…')),
        ],
      ),
    ),
  );

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(
      title: Text(widget.item.name, overflow: TextOverflow.ellipsis),
      actions: [
        IconButton(tooltip: 'Download', icon: const Icon(Icons.download_rounded), onPressed: _download),
        IconButton(tooltip: 'Share', icon: const Icon(Icons.ios_share), onPressed: _share),
      ],
    ),
    body: _body(),
  );
}
