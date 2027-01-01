import 'package:flutter_test/flutter_test.dart';
import 'package:multisarv_core/core/ist.dart';
import 'package:multisarv_core/data/ceo_repository.dart';

void main() {
  CeoUsageWindow w(double u, Duration resetIn) => CeoUsageWindow(utilization: u, resetsAt: DateTime.now().add(resetIn));

  test('tone: normal under 70, amber from 70, red from 90', () {
    expect(CeoUsageWindow.tone(69), 'ok');
    expect(CeoUsageWindow.tone(70), 'amber');
    expect(CeoUsageWindow.tone(89), 'amber');
    expect(CeoUsageWindow.tone(90), 'red');
  });

  test('stale after 3.5 hours (30 minutes at 70% or more) or when never saved (DEV-000265)', () {
    DateTime ago(int m) => DateTime.now().subtract(Duration(minutes: m));
    expect(CeoUsage().stale, isTrue);
    expect(CeoUsage(updatedAt: ago(200), fiveHour: w(.3, const Duration(hours: 1))).stale, isFalse);
    expect(CeoUsage(updatedAt: ago(215), fiveHour: w(.3, const Duration(hours: 1))).stale, isTrue);
    expect(CeoUsage(updatedAt: ago(29), fiveHour: w(.8, const Duration(hours: 1))).stale, isFalse);
    expect(CeoUsage(updatedAt: ago(31), fiveHour: w(.8, const Duration(hours: 1))).stale, isTrue);
  });

  test('5-hour warning at 95% or more, only while the reset is in the future', () {
    final fresh = DateTime.now();
    expect(CeoUsage(updatedAt: fresh, fiveHour: w(.94, const Duration(hours: 1))).fiveHourBlock, isNull);
    expect(CeoUsage(updatedAt: fresh, fiveHour: w(.95, const Duration(hours: 1))).fiveHourBlock, isNotNull);
    expect(CeoUsage(updatedAt: fresh, fiveHour: w(.99, const Duration(hours: -1))).fiveHourBlock, isNull); // old reading
    expect(CeoUsage(updatedAt: fresh, fiveHour: CeoUsageWindow(utilization: .99)).fiveHourBlock, isNull); // no reset time
    expect(CeoUsage(updatedAt: fresh, sevenDay: w(.99, const Duration(hours: 1))).fiveHourBlock, isNull); // weekly never blocks
  });

  test('a stale reading never blocks a task (DEV-000178)', () {
    final old = DateTime.now().subtract(const Duration(hours: 2));
    expect(CeoUsage(updatedAt: old, fiveHour: w(.99, const Duration(hours: 1))).fiveHourBlock, isNull);
    expect(CeoUsage(fiveHour: w(.99, const Duration(hours: 1))).fiveHourBlock, isNull); // never saved
  });

  test('reset label: time today, weekday + date otherwise (IST)', () {
    final far = DateTime.utc(2026, 12, 17, 18, 0); // 17 Dec 2026 11:30 pm IST (Thursday)
    expect(istClockOrDay(far), 'Thu 17 Dec, 11:30 pm');
    expect(istClockOrDay(DateTime.now().toUtc()), istTime(DateTime.now().toUtc()));
  });
}
