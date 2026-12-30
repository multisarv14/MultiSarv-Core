import 'package:flutter_test/flutter_test.dart';
import 'package:multisarv_core/data/ticket_repository.dart';

// Must match PICK_TABS / MAIN_PICKS / MORE_PICKS in src/api/tickets.ts (the web twin of TicketPick).
void main() {
  test('every ticket tab belongs to exactly one button', () {
    for (final t in TicketTab.values) {
      expect(TicketPick.values.where((p) => p.tabs.contains(t)).length, 1, reason: t.name);
    }
  });

  test('the four buttons and their groups', () {
    expect(TicketPick.main.map((p) => p.label), ['Open', 'Working', 'Waiting for you', 'Review', 'Live']);
    expect(TicketPick.more.map((p) => p.label), ['Closed', 'Discarded', 'Hold']);
    expect(TicketPick.open.tabs, [TicketTab.open]);
    expect(TicketPick.working.tabs, [TicketTab.inProcess, TicketTab.uat]);
    expect(TicketPick.waiting.tabs, [TicketTab.waitingYou]);
    // DEV-000252: an unassigned ticket is Open, not Working; Sarvi waiting for the owner has its own tab.
    expect(TicketTab.ofStatus(TicketStatus.inProcess, unassigned: true), TicketTab.open);
    expect(TicketTab.ofStatus(TicketStatus.hold, holdReason: HoldReason.waitingYou), TicketTab.waitingYou);
    expect(TicketTab.ofStatus(TicketStatus.hold, holdReason: HoldReason.fixError), TicketTab.hold);
    expect(TicketPick.pending.tabs, [TicketTab.readyForApproval, TicketTab.approved]);
    expect(TicketPick.ofTab(TicketTab.discarded), TicketPick.discarded);
  });

  test('opens on the first button with chats', () {
    expect(TicketPick.first((p) => p == TicketPick.live ? 2 : 0), TicketPick.live);
    expect(TicketPick.first((_) => 1), TicketPick.working);
    expect(TicketPick.first((p) => p == TicketPick.pending || p == TicketPick.live ? 1 : 0), TicketPick.pending);
    expect(TicketPick.first((p) => p == TicketPick.working ? 1 : 0), TicketPick.working);
  });
}
