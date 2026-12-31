import 'dart:async';

// The whole app still imports material.dart (deprecated in this Flutter); this file does the same.
// ignore: deprecated_member_use
import 'package:flutter/material.dart';
import 'package:flutter_tts/flutter_tts.dart';

import '../../app/theme.dart';
import '../../data/ceo_repository.dart';

/// DEV-000263: small pieces of the Sarvi chat that make it feel like a chat app (live "Working · 2 min" line,
/// "Jump to latest", the reading indicator). Same texts as the web page.

/// `12s`, `2 min`, `1 h 5 min` — how long Sarvi has been on it.
String elapsedText(Duration d) {
  final s = d.inSeconds < 0 ? 0 : d.inSeconds;
  if (s < 60) return '${s}s';
  final m = s ~/ 60;
  if (m < 60) return '$m min';
  final h = m ~/ 60;
  return m % 60 == 0 ? '$h h' : '$h h ${m % 60} min';
}

/// When the current run started, as well as the data tells: the owner's latest message or action (it is what starts
/// a run), else when the task was made. Never in the future.
DateTime? runStartedAt(CeoTask task, List<CeoEvent>? events, {DateTime? seenBusy}) {
  DateTime? at;
  for (final e in events ?? const <CeoEvent>[]) {
    if (e.role == 'you' && e.at != null && (at == null || e.at!.isAfter(at))) at = e.at;
  }
  at ??= task.createdAt;
  // This screen saw the run start later than the last message (a restart after a limit wait, "Try now").
  if (seenBusy != null && (at == null || seenBusy.isAfter(at))) at = seenBusy;
  final now = DateTime.now();
  return at != null && at.isAfter(now) ? now : at;
}

/// "[label] · 2 min", re-drawn every second while it is on screen.
class TickingText extends StatefulWidget {
  const TickingText({super.key, required this.label, required this.since, this.style});
  final String label;
  final DateTime? since;
  final TextStyle? style;

  @override
  State<TickingText> createState() => _TickingTextState();
}

class _TickingTextState extends State<TickingText> {
  Timer? _tick;

  @override
  void initState() {
    super.initState();
    _tick = Timer.periodic(const Duration(seconds: 1), (_) {
      if (mounted) setState(() {});
    });
  }

  @override
  void dispose() {
    _tick?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final since = widget.since;
    final text = since == null ? widget.label : '${widget.label} · ${elapsedText(DateTime.now().difference(since))}';
    return Semantics(
      liveRegion: true,
      child: Text(
        text,
        maxLines: 1,
        overflow: TextOverflow.ellipsis,
        style: widget.style ?? Ty.caption.copyWith(color: Wa.muted(context), fontWeight: FontWeight.w600),
      ),
    );
  }
}

/// The live line at the bottom of the chat, above the box: spinner · "Working · 2 min".
class WorkingLine extends StatelessWidget {
  const WorkingLine({super.key, required this.label, required this.since});
  final String label;
  final DateTime? since;

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.fromLTRB(Sp.side, 4, Sp.side, 0),
    child: Row(
      children: [
        const SizedBox(width: 12, height: 12, child: CircularProgressIndicator(strokeWidth: 1.6)),
        const SizedBox(width: 8),
        Expanded(
          child: TickingText(label: label, since: since),
        ),
      ],
    ),
  );
}

/// Round "↓" button over the bottom of the chat, shown when the owner has scrolled up.
class JumpToLatest extends StatelessWidget {
  const JumpToLatest({super.key, required this.visible, required this.onTap});
  final bool visible;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) => IgnorePointer(
    ignoring: !visible,
    child: AnimatedOpacity(
      opacity: visible ? 1 : 0,
      duration: const Duration(milliseconds: 150),
      child: Material(
        color: Wa.surface(context),
        elevation: 3,
        shape: CircleBorder(side: BorderSide(color: Wa.border(context))),
        child: InkWell(
          customBorder: const CircleBorder(),
          onTap: onTap,
          child: Tooltip(
            message: 'Jump to latest',
            child: SizedBox(width: 40, height: 40, child: Icon(Icons.arrow_downward_rounded, size: 20, color: Wa.text(context))),
          ),
        ),
      ),
    ),
  );
}

/// DEV-000265: reads a Sarvi reply aloud on the phone (Marathi voice for Devanagari text, otherwise English, India).
/// One reply at a time; a second tap on the same reply stops it. Uses the phone's own voice: free, nothing is sent.
class SarviSpeaker {
  static final _tts = FlutterTts();
  static final playing = ValueNotifier<String?>(null);
  static bool _ready = false;

  static Future<void> toggle(String text) async {
    try {
      if (!_ready) {
        _ready = true;
        _tts.setCompletionHandler(() => playing.value = null);
        _tts.setCancelHandler(() => playing.value = null);
        _tts.setErrorHandler((_) => playing.value = null);
        await _tts.setSpeechRate(0.5);
      }
      await _tts.stop();
      if (playing.value == text) {
        playing.value = null;
        return;
      }
      final marathi = RegExp(r'[\u0900-\u097F]').hasMatch(text);
      await _tts.setLanguage(marathi ? 'mr-IN' : 'en-IN');
      playing.value = text;
      await _tts.speak(text);
    } catch (_) {
      playing.value = null;
    }
  }
}

/// Under a Sarvi reply: the time, a Copy button and (DEV-000265) Read aloud.
class ReplyFooter extends StatelessWidget {
  const ReplyFooter({super.key, required this.time, required this.onCopy, this.speak});
  final String? time;
  final VoidCallback onCopy;
  /// The reply as plain text, to read aloud; null = no speaker button.
  final String? speak;

  @override
  Widget build(BuildContext context) {
    final muted = Wa.muted(context);
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        if (time != null) Text(time!, style: Ty.small.copyWith(color: muted)),
        IconButton(
          tooltip: 'Copy',
          visualDensity: VisualDensity.compact,
          constraints: const BoxConstraints(minWidth: 36, minHeight: 36),
          padding: EdgeInsets.zero,
          icon: Icon(Icons.copy_rounded, size: 15, color: muted),
          onPressed: onCopy,
        ),
        if (speak != null && speak!.trim().isNotEmpty)
          ValueListenableBuilder<String?>(
            valueListenable: SarviSpeaker.playing,
            builder: (context, now, _) => IconButton(
              tooltip: now == speak ? 'Stop' : 'Read aloud',
              visualDensity: VisualDensity.compact,
              constraints: const BoxConstraints(minWidth: 36, minHeight: 36),
              padding: EdgeInsets.zero,
              icon: Icon(now == speak ? Icons.stop_rounded : Icons.volume_up_outlined, size: 16, color: muted),
              onPressed: () => SarviSpeaker.toggle(speak!),
            ),
          ),
      ],
    );
  }
}

/// DEV-000265: "Ticket DEV-000265" on a talk that raised its ticket (a tap on the row opens that ticket's task chat).
class TalkTicketChip extends StatelessWidget {
  const TalkTicketChip({super.key, required this.ticketId});
  final String? ticketId;

  @override
  Widget build(BuildContext context) => Container(
    padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 1),
    decoration: BoxDecoration(color: Wa.accent.withValues(alpha: .12), borderRadius: BorderRadius.circular(20)),
    child: Text(
      ticketId == null ? 'Ticket raised' : 'Ticket $ticketId',
      maxLines: 1,
      style: Ty.caption.copyWith(color: Wa.accent, fontWeight: FontWeight.w600),
    ),
  );
}
