import 'package:flutter_test/flutter_test.dart';
import 'package:multisarv_core/features/ceo/sarvi_call.dart';

void main() {
  test('DEV-000265 (gap 11): a reply read aloud has no marks, and code and drafts stay on screen', () {
    expect(speakableReply('**Done.** See [the plan](/ceo?doc=a1).'), 'Done. See the plan.');
    final withCode = speakableReply('Here:\n```\nnpm test\n```');
    expect(withCode, startsWith('Here:'));
    expect(withCode, endsWith('The rest is on screen.'));
    expect(speakableReply('हे झालं.\n```sarvi-draft\n{"kind":"sms","body":"x"}\n```'), 'हे झालं. बाकी तपशील स्क्रीनवर आहे.');
    final long = speakableReply(List.filled(60, 'This is one sentence.').join(' '));
    expect(long.length, lessThan(640));
    expect(long, endsWith('The rest is on screen.'));
  });
}
