import 'dart:convert';

import 'package:http/http.dart' as http;

import '../config.dart';

/// Backend kadun aalela error — `message` user la dakhavta yeto.
class ApiException implements Exception {
  ApiException(this.status, this.message);

  final int status;
  final String message;

  @override
  String toString() => 'ApiException($status): $message';
}

/// Sagle backend calls ithun. Navin endpoint = navin method, screens madhun thet `http` nako.
class ApiClient {
  ApiClient({http.Client? client, String? baseUrl})
      : _client = client ?? http.Client(),
        _base = baseUrl ?? AppConfig.apiUrl;

  final http.Client _client;
  final String _base;

  Future<Map<String, dynamic>> health() async => _get('/health');

  Future<Map<String, dynamic>> _get(String path) async {
    final res = await _client.get(Uri.parse('$_base$path'));
    final body = res.body.isEmpty ? <String, dynamic>{} : jsonDecode(res.body) as Map<String, dynamic>;
    if (res.statusCode >= 400) {
      throw ApiException(res.statusCode, (body['error'] as String?) ?? 'Request failed');
    }
    return body;
  }
}
