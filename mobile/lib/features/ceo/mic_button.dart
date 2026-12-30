import 'package:flutter/material.dart';
import 'package:speech_to_text/speech_to_text.dart';

import '../../app/theme.dart';

/// Sarvi mic — dictation into the command box using the phone's own (free) speech recognition.
/// The words only fill the text box; the user edits them and taps Send. Never sends by itself.
class MicButton extends StatefulWidget {
  const MicButton({super.key, required this.controller, this.enabled = true});
  final TextEditingController controller;
  final bool enabled;

  @override
  State<MicButton> createState() => _MicButtonState();
}

class _MicButtonState extends State<MicButton> {
  static final _stt = SpeechToText();
  static bool _ready = false;

  /// Language prefix: 'mr' = Marathi, 'en' = English. Remembered while the app is open.
  static String _lang = 'mr';

  bool _on = false;
  String _base = '';

  @override
  void dispose() {
    if (_on) _stt.cancel();
    super.dispose();
  }

  void _msg(String m) {
    if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(m)));
  }

  Future<void> _toggle() async {
    if (_on) {
      await _stt.stop();
      if (mounted) setState(() => _on = false);
      return;
    }
    if (!_ready) {
      try {
        _ready = await _stt.initialize(
          onStatus: (s) {
            if ((s == 'done' || s == 'notListening') && mounted) setState(() => _on = false);
          },
          onError: (e) {
            if (!mounted) return;
            setState(() => _on = false);
            // "no match" / "speech timeout" are normal when nothing was said — stay quiet.
            if (e.errorMsg != 'error_no_match' && e.errorMsg != 'error_speech_timeout') {
              _msg('Mic problem: ${e.errorMsg.replaceFirst('error_', '').replaceAll('_', ' ')}');
            }
          },
        );
      } catch (_) {
        _ready = false;
      }
    }
    if (!_ready) {
      _msg('Speech recognition is not available. Allow the microphone for this app and make sure the Google app is installed.');
      return;
    }
    final locales = await _stt.locales();
    final id = locales.where((l) => l.localeId.toLowerCase().startsWith(_lang)).firstOrNull?.localeId;
    if (id == null) {
      _msg(_lang == 'mr'
          ? "Marathi speech isn't available on this phone. Switch to English or install Marathi voice typing in the Google app."
          : 'English speech is not available on this phone.');
      return;
    }
    final t = widget.controller.text;
    _base = t.isEmpty || t.endsWith(' ') || t.endsWith('\n') ? t : '$t ';
    setState(() => _on = true);
    await _stt.listen(
      localeId: id,
      listenFor: const Duration(minutes: 2),
      pauseFor: const Duration(seconds: 6),
      listenOptions: SpeechListenOptions(partialResults: true, cancelOnError: true, listenMode: ListenMode.dictation),
      onResult: (r) {
        var text = '$_base${r.recognizedWords}';
        if (text.length > 4000) text = text.substring(0, 4000);
        widget.controller.value = TextEditingValue(text: text, selection: TextSelection.collapsed(offset: text.length));
      },
    );
  }

  @override
  Widget build(BuildContext context) {
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        IconButton(
          tooltip: _on ? 'Stop listening' : 'Speak',
          // DEV-000263: compact, like the other controls of the message box (40 px).
          constraints: const BoxConstraints.tightFor(width: 40, height: 40),
          padding: EdgeInsets.zero,
          onPressed: widget.enabled ? _toggle : null,
          icon: Icon(_on ? Icons.stop_circle_rounded : Icons.mic_none_rounded, size: 21, color: _on ? Colors.red : null),
        ),
        // Language switch — Marathi or English (not while listening).
        Tooltip(
          message: 'Speech language',
          child: InkWell(
            borderRadius: BorderRadius.circular(12),
            onTap: _on || !widget.enabled ? null : () => setState(() => _lang = _lang == 'mr' ? 'en' : 'mr'),
            child: ConstrainedBox(
              constraints: const BoxConstraints(minHeight: 40, minWidth: 32),
              child: Padding(
                padding: const EdgeInsets.symmetric(horizontal: 4),
                child: Center(
                  child: Text(
                    _on ? 'Listening…' : (_lang == 'mr' ? 'मराठी' : 'EN'),
                    style: Ty.small.copyWith(fontWeight: FontWeight.w700, color: _on ? Colors.red : Wa.accent),
                  ),
                ),
              ),
            ),
          ),
        ),
      ],
    );
  }
}
