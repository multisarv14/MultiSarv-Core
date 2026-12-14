import 'dart:io';
import 'dart:math';

import 'package:firebase_auth/firebase_auth.dart';
import 'package:firebase_storage/firebase_storage.dart';
import 'package:mime/mime.dart';
import 'package:path_provider/path_provider.dart';

import '../core/backend.dart';
import '../core/env.dart';

/// SarvDrive — web `src/api/drive.ts` sarkhech: sagle reads / writes core `drive*` callables
/// (Firestore rules client la `driveItems` detch nahit); file bytes Storage madhun (rules: Drive View + member).

class DriveItem {
  DriveItem.fromMap(Map<Object?, Object?> m)
    : id = '${m['id']}',
      isFolder = m['type'] == 'folder',
      name = '${m['name']}',
      parentId = m['parentId'] as String?,
      size = (m['size'] as num?)?.toInt() ?? 0,
      mime = '${m['mime'] ?? ''}',
      ownerName = '${m['ownerName'] ?? ''}',
      role = '${m['role'] ?? 'viewer'}',
      shared = m['shared'] == true,
      starred = m['starred'] == true,
      trashed = m['trashed'] == true,
      labels = [for (final l in (m['labels'] as List? ?? const [])) '$l'],
      updatedAt = _ms(m['updatedAt']),
      trashedAt = _ms(m['trashedAt']);

  final String id;
  final bool isFolder;
  final String name;
  final String? parentId;
  final int size;
  final String mime;
  final String ownerName;

  /// owner, editor or viewer (your access).
  final String role;
  final bool shared;
  final bool starred;
  final bool trashed;
  final List<String> labels;
  final DateTime? updatedAt;
  final DateTime? trashedAt;

  bool get canEdit => role != 'viewer';
  bool get isOwner => role == 'owner';

  static DateTime? _ms(Object? v) => v is num && v > 0 ? DateTime.fromMillisecondsSinceEpoch(v.toInt(), isUtc: true) : null;
}

class DriveListing {
  const DriveListing(this.rows, this.path, this.truncated);
  final List<DriveItem> rows;
  final List<({String id, String name})> path;
  final bool truncated;
}

class DriveRepository {
  final _storage = FirebaseStorage.instance;

  /// Storage rules + functions `drive.ts` MAX_FILE_MB sobat same.
  static const maxFile = 50 * 1024 * 1024;

  /// view: folder | shared | starred | recent | trash.
  Future<DriveListing> list({String view = 'folder', String? parentId, String q = ''}) async {
    final r = await callCore<Map<Object?, Object?>>('driveList', {'view': view, 'parentId': parentId, 'q': q});
    return DriveListing(
      [for (final x in (r['rows'] as List? ?? const [])) DriveItem.fromMap(x as Map)],
      [for (final p in (r['path'] as List? ?? const [])) (id: '${(p as Map)['id']}', name: '${p['name']}')],
      r['truncated'] == true,
    );
  }

  Future<void> createFolder(String? parentId, String name) => callCore<Object?>('driveCreateFolder', {'parentId': parentId, 'name': name});
  Future<void> rename(String id, String name) => callCore<Object?>('driveRename', {'id': id, 'name': name});
  Future<void> trash(String id, bool trashed) => callCore<Object?>('driveTrash', {'id': id, 'trashed': trashed});
  Future<void> purge(String id) => callCore<Object?>('drivePurge', {'id': id});
  Future<void> star(String id, bool starred) => callCore<Object?>('driveStar', {'id': id, 'starred': starred});

  /// Adhi Storage var upload (own uid folder), mag server verify karun file nond karto.
  Future<void> upload(String? parentId, File file, String name) async {
    if (await file.length() > maxFile) throw AppError('File is larger than 50 MB.');
    final uid = FirebaseAuth.instance.currentUser?.uid;
    if (uid == null) throw AppError('Please sign in again.');
    final safe = name.replaceAll(RegExp(r'[^\w.\-() ]+'), '_');
    final fileId = '${DateTime.now().microsecondsSinceEpoch}${Random().nextInt(1 << 30)}';
    final path = '${AppEnv.storagePrefix}drive/$uid/$fileId/${safe.length > 120 ? safe.substring(safe.length - 120) : safe}';
    await _storage.ref(path).putFile(file, SettableMetadata(contentType: lookupMimeType(name) ?? 'application/octet-stream'));
    await callCore<Object?>('driveRegisterFile', {'parentId': parentId, 'path': path, 'name': name});
  }

  /// Adhi audit (`driveFileOpen`), mag Storage madhun — app cha temp folder madhe. Public link vaparat nahi.
  Future<File> download(DriveItem item) async {
    final meta = await callCore<Map<Object?, Object?>>('driveFileOpen', {'id': item.id, 'download': true});
    final bytes = await _storage.ref('${meta['path']}').getData(maxFile + 1024);
    if (bytes == null) throw AppError('The uploaded file is invalid or missing.');
    final dir = Directory('${(await getTemporaryDirectory()).path}/drive');
    if (await dir.exists()) await dir.delete(recursive: true);
    await dir.create(recursive: true);
    final out = File('${dir.path}/${item.name.replaceAll(RegExp(r'[^\w.\- ]'), '_')}');
    await out.writeAsBytes(bytes, flush: true);
    return out;
  }
}
