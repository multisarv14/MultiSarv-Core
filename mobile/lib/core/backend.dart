import 'package:cloud_functions/cloud_functions.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'env.dart';

/// Multisarv core backend — web panel (`src/lib/firebase.ts`) sarkhech:
/// sagle writes Cloud Functions (`core/functions`) madhun, region asia-south1.
const coreRegion = 'asia-south1';

final _functions = FirebaseFunctions.instanceFor(region: coreRegion);

/// Default 70s — tevdha vel button var spinner nako; cold start pan yat basto.
final _callOptions = HttpsCallableOptions(timeout: const Duration(seconds: 30));

/// Dummy data (testSeed) 9 min paryant chalu shakto. DEV-000265: Sarvi's chat may first look in Core's data, code and
/// logs (server limit 300 s), so `ceoDiscuss` waits as long as the server does.
HttpsCallableOptions _testOptions(String fn) => switch (fn) {
      'testSeed' => HttpsCallableOptions(timeout: const Duration(minutes: 9)),
      'ceoDiscuss' => HttpsCallableOptions(timeout: const Duration(seconds: 310)),
      _ => _callOptions,
    };

const _unreachable = "Couldn't reach the server. Check your connection and try again.";

/// Callable → `Map` / `List`. Server `core.err.*` key pathavto — tyacha message [AppError] madhe.
/// Net nahi / timeout — raw "UNAVAILABLE" aivaji samjel asa message.
Future<T> callCore<T>(String name, [Map<String, dynamic> data = const {}]) async {
  try {
    // Test mode: ekach `testApi` (server var test database) — live functions la call nahi.
    final res = AppEnv.test
        ? await _functions.httpsCallable('testApi', options: _testOptions(name)).call<dynamic>({'fn': name, 'data': data})
        : await _functions.httpsCallable(name, options: name == 'ceoDiscuss' ? _testOptions(name) : _callOptions).call<dynamic>(data);
    return res.data as T;
  } on FirebaseFunctionsException catch (e) {
    if (e.code == 'unavailable' || e.code == 'deadline-exceeded') throw AppError(_unreachable);
    // Corporate Affairs validation — konta field chukla (`details.field`).
    final field = e.details is Map ? (e.details as Map)['field'] : null;
    throw AppError(errorText(e.message ?? e.code), field: field is String ? field : null);
  }
}

class AppError implements Exception {
  AppError(this.message, {this.field});
  final String message;

  /// Server ne nakarlela form field (Corporate Affairs `corpBadField`).
  final String? field;
  @override
  String toString() => message;
}

/// Core functions che error keys (`core.err.*`, web `src/i18n/messages/coreAdmin.ts`) → text.
const _errors = {
  'signIn': 'Please sign in again.',
  'sarviNoAccess': "You don't have Sarvi access. Only Master can give it.",
  'sarviMasterApproves': "Only Master can approve Sarvi's work or answer its questions.",
  'sarviChatMaster': 'Only Master can see this Sarvi chat or write in it.',
  'masterFixed':"The Master role belongs to one account only and can't be given to anyone else.",
  'ceoConfirmSteps': 'This deploy has manual steps. Open Deploy approved on the web, read them and confirm.',
  'ceoApproveFailed': "Sarvi's task failed, so there is no finished work to approve. Comment on the ticket so Sarvi retries.",
  'ceoApproveEnded': "Sarvi's task for this ticket has already been deployed or discarded, so there is nothing to approve.",
  'ceoApproveNotReady': 'Sarvi has not finished a preview for this ticket yet, so it cannot be approved. Wait for Ready for Approval.',
  'ceoDeployBusy': 'A deploy is already running for this project. The next ticket waits until it is finished or on Hold.',
  'disabled': 'Your account is disabled. Contact the super admin.',
  'chatBadUser': 'Select an active Core user.',
  'chatTooLong': 'Message is too long (max 4000 characters).',
  'chatBadFile': 'Attachment is invalid or not allowed.',
  'chatEmpty': 'Type a message or attach a file.',
  'chatBadReply': "The message you're replying to was not found.",
  'chatDenied': "You can't access this chat.",
  'badPushToken': 'Invalid notification token.',
  'chatBadMessage': 'Message not found.',
  'chatDeleteDenied': 'You can only delete your own messages for everyone.',
  'groupBadName': 'Group name must be 1–60 characters.',
  'groupBadMembers': 'Pick at least one member (max 100).',
  'groupAdminOnly': 'Only group admins can change group settings or members.',
  'callBadSignal': 'Call setup failed. Please try again.',
  'callNotFound': 'This call no longer exists.',
  'callDenied': 'You are not part of this call.',
  'callYouBusy': "You're already on another call.",
  'callOver': 'This call has already ended.',
  'groupAdminsOnlySend': 'Only group admins can send messages in this group.',
  'chatBadReaction': "That reaction isn't supported.",
  'groupBadDescription': 'Group description can be up to 500 characters.',
  'groupBadPhoto': "That group photo can't be used. Pick a PNG, JPG or WebP image.",
  'ticketDenied': "You don't have permission for this ticket action.",
  'badTicketKind': 'Unknown ticket type.',
  'badTitle': 'Title must be 3–150 characters.',
  'badDescription': 'Description must be 3–5000 characters.',
  'badProject': 'Choose a valid project.',
  'badPriority': 'Select a valid priority.',
  'badModule': 'Select a module of the selected project.',
  'badAssignee': "This user can't be assigned — they need View access to this module.",
  'sarviProjectDenied': 'Sarvi has no Project Access to this project. Master can tick it in Project Access.',
  'badStatusMove': "This status change isn't allowed.",
  'makeLiveNeedsApproval': 'Approve this ticket first — Make Live only works on an Approved ticket.',
  'makeLiveNotReady': "Make Live can't start: Sarvi has no finished change ready to release on this ticket. Use Back to work, or check the ticket's last comment.",
  'ceoBusy': 'Sarvi is still working on this — wait for it to finish.',
  'ticketNotFound': 'Ticket not found.',
  'badComment': 'Comment must be 1–2000 characters.',
  'superOnly': 'Only a super admin can do this.',
  'corpBadKind': 'Unknown record type.',
  'corpNotFound': 'Record not found.',
  'corpBadField': 'Please check the entered values.',
  'corpShareBalance': "This would make a shareholder's holding negative — the transferor doesn't hold enough shares.",
  'corpArchived': 'Restore this record before changing it.',
  'corpNotPossible': "This action isn't possible for this record.",
  'corpInUse': 'Other active records are linked to this one — archive those first.',
  'corpTooManyFiles': 'A record can have at most 50 documents.',
  'corpBadFile': 'This document is invalid or missing.',
  'driveDenied': 'You do not have access to SarvDrive.',
  'driveBadName': 'Enter a name (up to 120 characters).',
  'driveNotFound': 'This item or folder no longer exists.',
  'driveBadFile': 'The uploaded file is invalid or missing.',
  'driveTooBig': 'File is larger than 50 MB.',
  'driveTrashed': 'This item is in Trash. Restore it first.',
  'driveMoveInto': 'A folder cannot be moved into itself.',
  'driveNotTrashed': 'Only items in Trash can be deleted forever.',
  'driveNotOwner': 'Only the owner can do this.',
  'driveReadOnly': 'You have view-only access to this item.',
  'driveQuota': 'Not enough SarvDrive storage left (quota).',
};

String errorText(Object err) {
  if (err is AppError) return err.message;
  if (err is FirebaseAuthException) {
    switch (err.code) {
      case 'invalid-credential':
      case 'wrong-password':
      case 'user-not-found':
      case 'invalid-email':
        return 'Wrong email or password.';
      case 'user-disabled':
        return 'Your account is disabled. Contact the super admin.';
      case 'too-many-requests':
        return 'Too many attempts — try again in a few minutes.';
      case 'network-request-failed':
        return 'No internet connection.';
    }
    return err.message ?? err.code;
  }
  final s = err.toString();
  final key = s.startsWith('core.err.') ? s.substring(9) : null;
  if (key != null) return _errors[key] ?? 'Something went wrong ($key).';
  if (err is FirebaseException) {
    switch (err.code) {
      case 'permission-denied':
        return "You don't have access to this data. Ask the super admin to check your Module Access.";
      case 'unavailable':
        return _unreachable;
      case 'failed-precondition':
        return 'The server is still preparing this list. Try again in a minute.';
      case 'unauthenticated':
        return 'Please sign in again.';
    }
    return err.message ?? err.code;
  }
  return s;
}
