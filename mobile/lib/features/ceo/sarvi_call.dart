import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_tts/flutter_tts.dart';
import 'package:speech_to_text/speech_to_text.dart';

import '../../app/theme.dart';
import 'sarvi_markdown.dart';

/// DEV-000265 (gap 11): a reply as it is read aloud: no marks, links as their words, code and drafts left on screen,
/// at most about 600 characters (then "the rest is on screen").
String speakableReply(String reply) {
  final marathi = RegExp(r'[\u0900-\u097F]').hasMatch(reply);
  final onScreen = marathi ? 'बाकी तपशील स्क्रीनवर आहे.' : 'The rest is on screen.';
  var hadBlock = false;
  final parts = <String>[];
  for (final b in parseMarkdown(reply)) {
    if (b.kind == 'code' || b.kind == 'draft' || b.kind == 'hr') {
      hadBlock = true;
      continue;
    }
    final t = markdownPlain(b.kind == 'ul' || b.kind == 'ol' ? '- ${b.text}' : b.text).replaceAll(RegExp(r'^[•\-]\s*'), '').replaceAll(RegExp(r'[📄🌐🔒📝✅❓👉]'), '').trim();
    if (t.isNotEmpty) parts.add(t);
  }
  var text = parts.join('. ').replaceAll(RegExp(r'\.{2,}'), '.').replaceAll(RegExp(r'\s+'), ' ').trim();
  if (text.length > 600) {
    final cut = text.substring(0, 600);
    final end = cut.lastIndexOf(RegExp(r'[.!?।]'));
    text = '${end > 200 ? cut.substring(0, end + 1) : cut} $onScreen';
  } else if (hadBlock) {
    text = '$text $onScreen';
  }
  return text.trim();
}

enum CallState { starting, listening, thinking, speaking, ended }

/// DEV-000265 (gap 11): a voice call with Sarvi, as with Claude's voice mode. The phone listens (its own free speech
/// recognition), the words go to Sarvi as a message when you pause, and Sarvi's reply is read aloud (the phone's own
/// voice); then it listens again. Everything also shows in the chat. Nothing is sent anywhere else.
class SarviCallScreen extends StatefulWidget {
  const SarviCallScreen({super.key, required this.onSay, this.marathi = true});

  /// Sends what was said as a message; returns Sarvi's reply (null = nothing to read, or the chat moved on).
  final Future<String?> Function(String said) onSay;
  final bool marathi;

  static Future<void> open(BuildContext context, Future<String?> Function(String said) onSay) =>
      Navigator.of(context).push(MaterialPageRoute<void>(fullscreenDialog: true, builder: (_) => SarviCallScreen(onSay: onSay)));

  @override
  State<SarviCallScreen> createState() => _SarviCallScreenState();
}

class _SarviCallScreenState extends State<SarviCallScreen> {
  final _stt = SpeechToText();
  final _tts = FlutterTts();
  late bool _marathi = widget.marathi;
  var _state = CallState.starting;
  String _heard = '';
  String _reply = '';
  String? _problem;
  int _quiet = 0;
  bool _closing = false;

  @override
  void initState() {
    super.initState();
    unawaited(_start());
  }

  @override
  void dispose() {
    _closing = true;
    _stt.cancel();
    _tts.stop();
    super.dispose();
  }

  Future<void> _start() async {
    var ok = false;
    try {
      ok = await _stt.initialize(onStatus: _onStatus, onError: (e) => _onHeardNothing(e.errorMsg));
      await _tts.awaitSpeakCompletion(true);
      await _tts.setSpeechRate(0.5);
    } catch (_) {
      ok = false;
    }
    if (!ok) return _fail('Speech recognition is not available. Allow the microphone for this app and make sure the Google app is installed.');
    await _listen();
  }

  void _fail(String why) {
    if (!mounted) return;
    setState(() {
      _problem = why;
      _state = CallState.ended;
    });
  }

  Future<String?> _locale() async {
    final want = _marathi ? 'mr' : 'en';
    final all = await _stt.locales();
    return all.where((l) => l.localeId.toLowerCase().startsWith(want)).firstOrNull?.localeId;
  }

  Future<void> _listen() async {
    if (_closing || !mounted) return;
    final id = await _locale();
    if (id == null) return _fail(_marathi ? "Marathi speech isn't available on this phone. Switch to English." : 'English speech is not available on this phone.');
    setState(() {
      _state = CallState.listening;
      _heard = '';
    });
    await _stt.listen(
      listenOptions: SpeechListenOptions(
        localeId: id,
        listenFor: const Duration(seconds: 60),
        pauseFor: const Duration(milliseconds: 2500),
        partialResults: true,
        cancelOnError: true,
        listenMode: ListenMode.dictation,
      ),
      onResult: (r) {
        if (!mounted) return;
        setState(() => _heard = r.recognizedWords);
        if (r.finalResult) unawaited(_said(r.recognizedWords));
      },
    );
  }

  void _onStatus(String s) {
    // Stopped listening with nothing final: listen again (a short pause is normal).
    if ((s == 'done' || s == 'notListening') && _state == CallState.listening && _heard.trim().isEmpty) _onHeardNothing('');
  }

  void _onHeardNothing(String error) {
    if (_closing || _state != CallState.listening) return;
    if (error.isNotEmpty && error != 'error_no_match' && error != 'error_speech_timeout') {
      return _fail('Mic problem: ${error.replaceFirst('error_', '').replaceAll('_', ' ')}');
    }
    if (++_quiet >= 3) return _fail('Call ended: nothing was heard for a while.');
    unawaited(Future<void>.delayed(const Duration(milliseconds: 300), _listen));
  }

  Future<void> _said(String words) async {
    final text = words.trim();
    if (text.isEmpty || _state != CallState.listening) return;
    _quiet = 0;
    await _stt.stop();
    setState(() => _state = CallState.thinking);
    String? reply;
    try {
      reply = await widget.onSay(text);
    } catch (_) {
      reply = null;
    }
    if (_closing || !mounted) return;
    // Nothing came back (the message waits, or it failed): the chat shows the rest.
    if (reply == null || reply.trim().isEmpty) return _fail('Sarvi answered on screen.');
    setState(() {
      _reply = reply!;
      _state = CallState.speaking;
    });
    final speak = speakableReply(reply);
    if (speak.isNotEmpty) {
      try {
        await _tts.setLanguage(RegExp(r'[\u0900-\u097F]').hasMatch(speak) ? 'mr-IN' : 'en-IN');
        await _tts.speak(speak);
      } catch (_) {
        /* the reply is on screen either way */
      }
    }
    await _listen();
  }

  Future<void> _skip() async {
    await _tts.stop();
  }

  @override
  Widget build(BuildContext context) {
    final muted = Wa.muted(context);
    final (label, icon, color) = switch (_state) {
      CallState.starting => ('Starting…', Icons.mic_none_rounded, muted),
      CallState.listening => ('Listening… speak, then pause', Icons.mic_rounded, Colors.red),
      CallState.thinking => ('Sarvi is thinking…', Icons.more_horiz_rounded, Wa.accent),
      CallState.speaking => ('Sarvi is speaking', Icons.volume_up_rounded, Wa.accent),
      CallState.ended => (_problem ?? 'Call ended', Icons.call_end_rounded, muted),
    };
    return Scaffold(
      backgroundColor: Wa.bg(context),
      appBar: AppBar(
        title: const Text('Call with Sarvi'),
        actions: [
          TextButton(
            onPressed: _state == CallState.listening || _state == CallState.ended
                ? () async {
                    await _stt.cancel();
                    setState(() => _marathi = !_marathi);
                    if (_state != CallState.ended) await _listen();
                  }
                : null,
            child: Text(_marathi ? 'मराठी' : 'EN'),
          ),
        ],
      ),
      body: SafeArea(
        child: Padding(
          padding: const EdgeInsets.all(Sp.side),
          child: Column(
            children: [
              const Spacer(),
              AnimatedContainer(
                duration: const Duration(milliseconds: 300),
                width: _state == CallState.listening ? 132 : 112,
                height: _state == CallState.listening ? 132 : 112,
                decoration: BoxDecoration(shape: BoxShape.circle, color: color.withValues(alpha: .12)),
                child: Icon(icon, size: 52, color: color),
              ),
              const SizedBox(height: Sp.md),
              Text(label, textAlign: TextAlign.center, style: Ty.title.copyWith(color: Wa.text(context))),
              const SizedBox(height: Sp.md),
              if (_heard.isNotEmpty) Text('You: $_heard', textAlign: TextAlign.center, style: Ty.body.copyWith(color: muted)),
              if (_reply.isNotEmpty && _state != CallState.listening) ...[
                const SizedBox(height: Sp.sm),
                Flexible(child: SingleChildScrollView(child: SarviMarkdown(text: _reply))),
              ],
              const Spacer(),
              Row(
                mainAxisAlignment: MainAxisAlignment.center,
                children: [
                  if (_state == CallState.speaking) ...[
                    OutlinedButton.icon(icon: const Icon(Icons.skip_next_rounded), label: const Text('Skip'), onPressed: _skip),
                    const SizedBox(width: Sp.md),
                  ],
                  if (_state == CallState.ended)
                    FilledButton.icon(
                      icon: const Icon(Icons.call_rounded),
                      label: const Text('Call again'),
                      onPressed: () {
                        setState(() {
                          _problem = null;
                          _quiet = 0;
                        });
                        unawaited(_start());
                      },
                    )
                  else
                    FilledButton.icon(
                      style: FilledButton.styleFrom(backgroundColor: Colors.red),
                      icon: const Icon(Icons.call_end_rounded),
                      label: const Text('End call'),
                      onPressed: () => Navigator.of(context).maybePop(),
                    ),
                ],
              ),
              const SizedBox(height: Sp.sm),
              Text('Everything also shows in the chat. The phone listens and speaks with its own voice.', textAlign: TextAlign.center, style: Ty.caption.copyWith(color: muted)),
            ],
          ),
        ),
      ),
    );
  }
}
