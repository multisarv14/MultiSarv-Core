import 'dart:async';

import 'package:flutter/material.dart';

/// DEV-000239: "Sarvi is working…" under the chat while the reply is being written. Sarvi answers every message, so
/// the caller shows this when my message is the last one; it hides itself after the server's 5 minute time limit.
class SarviWorking extends StatefulWidget {
  const SarviWorking({super.key, required this.since});

  /// When that message was sent.
  final DateTime since;

  static const limit = Duration(minutes: 5);

  @override
  State<SarviWorking> createState() => _SarviWorkingState();
}

class _SarviWorkingState extends State<SarviWorking> {
  Timer? _timer;
  bool _over = false;

  @override
  void initState() {
    super.initState();
    _start();
  }

  @override
  void didUpdateWidget(SarviWorking old) {
    super.didUpdateWidget(old);
    if (old.since != widget.since) _start();
  }

  void _start() {
    _timer?.cancel();
    final left = widget.since.add(SarviWorking.limit).difference(DateTime.now());
    _over = left <= Duration.zero;
    if (!_over) _timer = Timer(left, () => setState(() => _over = true));
  }

  @override
  void dispose() {
    _timer?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    if (_over) return const SizedBox.shrink();
    return const Padding(
      padding: EdgeInsets.symmetric(horizontal: 14, vertical: 6),
      child: Row(
        children: [
          SizedBox(width: 14, height: 14, child: CircularProgressIndicator(strokeWidth: 2)),
          SizedBox(width: 8),
          Flexible(child: Text('Sarvi is working…', style: TextStyle(fontSize: 13))),
        ],
      ),
    );
  }
}
