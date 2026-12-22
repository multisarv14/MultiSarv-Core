/// Indian Standard Time (Asia/Kolkata, UTC+5:30) — every date / time shown in the app uses these,
/// so the phone's own time zone never changes what the CEO reads. No package needed (IST has no DST).
const _months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/// ISO string / `DateTime` / null → UTC `DateTime` (null if it can't be read).
DateTime? parseWhen(Object? v) {
  if (v is DateTime) return v.toUtc();
  if (v is String && v.isNotEmpty) return DateTime.tryParse(v)?.toUtc();
  return null;
}

DateTime _ist(DateTime utc) => utc.add(const Duration(hours: 5, minutes: 30));

String _two(int n) => n.toString().padLeft(2, '0');

/// `12 Dec 2026` (IST). Empty → `—`.
String istDate(Object? v) {
  final d = parseWhen(v);
  if (d == null) return '—';
  final t = _ist(d);
  return '${_two(t.day)} ${_months[t.month - 1]} ${t.year}';
}

/// `3:45 pm` (IST).
String istTime(Object? v) {
  final d = parseWhen(v);
  if (d == null) return '—';
  final t = _ist(d);
  final h = t.hour % 12 == 0 ? 12 : t.hour % 12;
  return '$h:${_two(t.minute)} ${t.hour < 12 ? 'am' : 'pm'}';
}

/// `10:10 pm` for today (IST), otherwise `Thu 17 Dec, 11:30 pm` — same text as the web usage panel.
String istClockOrDay(Object? v) {
  final d = parseWhen(v);
  if (d == null) return '—';
  if (istDaysAgo(d) == 0) return istTime(d);
  return '${istWeekday(d).substring(0, 3)} ${_ist(d).day} ${_months[_ist(d).month - 1]}, ${istTime(d)}';
}

/// `12 Dec 2026, 3:45 pm IST`. Empty → `—`.
String istDateTime(Object? v) {
  final d = parseWhen(v);
  if (d == null) return '—';
  return '${istDate(d)}, ${istTime(d)} IST';
}

const _weekdays = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

/// `Monday` (IST).
String istWeekday(Object? v) {
  final d = parseWhen(v);
  return d == null ? '' : _weekdays[_ist(d).weekday - 1];
}

/// `18 Dec, 10:06 AM` (IST) — the who-and-when stamp on comments and status history (same text as web `stamp`).
String istStamp(Object? v) {
  final d = parseWhen(v);
  if (d == null) return '—';
  final t = _ist(d);
  final h = t.hour % 12 == 0 ? 12 : t.hour % 12;
  return '${t.day} ${_months[t.month - 1]}, $h:${_two(t.minute)} ${t.hour < 12 ? 'AM' : 'PM'}';
}

/// `12 Dec` (IST).
String istDayMonth(Object? v) {
  final d = parseWhen(v);
  if (d == null) return '—';
  final t = _ist(d);
  return '${_two(t.day)} ${_months[t.month - 1]}';
}

/// The one date shown on list rows: time today (`3:45 pm`), `07 Dec` this year, `07 Dec 2025` older (all IST).
String istListDate(Object? v) {
  final d = parseWhen(v);
  if (d == null) return '—';
  if (istDaysAgo(d) == 0) return istTime(d);
  final t = _ist(d);
  final now = _ist(DateTime.now().toUtc());
  return t.year == now.year ? istDayMonth(d) : istDate(d);
}

/// `12/12/26` (IST).
String istShortDate(Object? v) {
  final d = parseWhen(v);
  if (d == null) return '—';
  final t = _ist(d);
  return '${_two(t.day)}/${_two(t.month)}/${_two(t.year % 100)}';
}

/// Reset time for "Waiting for limit reset · 10:10 pm" (IST). The day is added when it is not today.
String limitTime(Object? v) {
  final d = parseWhen(v);
  if (d == null) return '';
  return istDate(d) == istDate(DateTime.now()) ? istTime(d) : '${istDayMonth(d)}, ${istTime(d)}';
}

/// Whole IST calendar days between now and [v] (0 = today, 1 = yesterday).
int istDaysAgo(Object? v) {
  final d = parseWhen(v);
  if (d == null) return 0;
  final a = _ist(DateTime.now().toUtc());
  final b = _ist(d);
  return DateTime.utc(a.year, a.month, a.day).difference(DateTime.utc(b.year, b.month, b.day)).inDays;
}

/// Current hour (0–23) in IST.
int istHourNow() => _ist(DateTime.now().toUtc()).hour;

/// `yyyy-MM-dd` of an IST day — for server date filters (server reads them as IST).
String istDay(DateTime local) => '${local.year}-${_two(local.month)}-${_two(local.day)}';

/// `5 min ago` / `3 h ago` / `2 d ago`, older → IST date.
String istAgo(Object? v) {
  final d = parseWhen(v);
  if (d == null) return '—';
  final s = DateTime.now().toUtc().difference(d).inSeconds;
  if (s < 60) return 'just now';
  if (s < 3600) return '${s ~/ 60} min ago';
  if (s < 86400) return '${s ~/ 3600} h ago';
  if (s < 86400 * 30) return '${s ~/ 86400} d ago';
  return istDate(d);
}
