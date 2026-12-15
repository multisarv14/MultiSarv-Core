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

  test('stale after 30 minutes or when never saved', () {
    expect(CeoUsage().stale, isTrue);
    expect(CeoUsage(updatedAt: DateTime.now().subtract(const Duration(minutes: 29))).stale, isFalse);
    expect(CeoUsage(updatedAt: DateTime.now().subtract(const Duration(minutes: 31))).stale, isTrue);
  });

  test('5-hour warning at 95% or more, only while the reset is in the future', () {
    expect(CeoUsage(fiveHour: w(.94, const Duration(hours: 1))).fiveHourBlock, isNull);
    expect(CeoUsage(fiveHour: w(.95, const Duration(hours: 1))).fiveHourBlock, isNotNull);
    expect(CeoUsage(fiveHour: w(.99, const Duration(hours: -1))).fiveHourBlock, isNull); // old reading
    expect(CeoUsage(fiveHour: CeoUsageWindow(utilization: .99)).fiveHourBlock, isNull); // no reset time
    expect(CeoUsage(sevenDay: w(.99, const Duration(hours: 1))).fiveHourBlock, isNull); // weekly never blocks
  });

  test('reset label: time today, weekday + date otherwise (IST)', () {
    final far = DateTime.utc(2026, 12, 17, 18, 0); // 17 Dec 2026 11:30 pm IST (Thursday)
    expect(istClockOrDay(far), 'Thu 17 Dec, 11:30 pm');
    expect(istClockOrDay(DateTime.now().toUtc()), istTime(DateTime.now().toUtc()));
  });
}
