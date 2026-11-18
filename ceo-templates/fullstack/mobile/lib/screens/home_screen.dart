import 'package:flutter/material.dart';

import '../api/api_client.dart';
import '../config.dart';

class HomeScreen extends StatefulWidget {
  const HomeScreen({super.key, required this.api});

  final ApiClient api;

  @override
  State<HomeScreen> createState() => _HomeScreenState();
}

class _HomeScreenState extends State<HomeScreen> {
  late Future<Map<String, dynamic>> _health = widget.api.health();

  void _retry() => setState(() => _health = widget.api.health());

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text(AppConfig.appName)),
      body: Center(
        child: FutureBuilder<Map<String, dynamic>>(
          future: _health,
          builder: (context, snap) {
            if (snap.connectionState != ConnectionState.done) {
              return const CircularProgressIndicator();
            }
            if (snap.hasError) {
              return Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  const Text('Backend shi connect hota ala nahi'),
                  const SizedBox(height: 12),
                  FilledButton(onPressed: _retry, child: const Text('Punha prayatna kara')),
                ],
              );
            }
            return Text('Backend: ${snap.data!['status']}');
          },
        ),
      ),
    );
  }
}
