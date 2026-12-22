import 'dart:async';

import 'package:flutter/material.dart';
import 'package:stacked/stacked.dart';

import '../../app/filter_button.dart';
import '../../app/locator.dart';
import '../../app/motion.dart';
import '../../app/theme.dart';
import '../../app/ui.dart';
import '../../core/backend.dart';
import '../../core/ist.dart';
import '../../data/chat_repository.dart';
import '../../data/models.dart';
import '../../services/push_service.dart';
import '../../services/session_service.dart';
import '../conversation/conversation_view.dart';
import '../conversation/widgets/avatar.dart';
import '../groups/new_group_view.dart';

/// List madhli ek line — 1:1 (`user`) kinva group (`user` null, `chat.isGroup`).
class ChatRow {
  const ChatRow(this.user, this.chat);
  final ChatUser? user;
  final ChatSummary? chat;

  bool get isGroup => user == null;
  String get key => user?.uid ?? chat!.id;
  String get title => user?.label ?? chat!.name;
}

class ChatsViewModel extends BaseViewModel {
  final _repo = locator<ChatRepository>();
  final _session = locator<SessionService>();
  final _push = locator<PushService>();

  List<ChatUser>? users;
  List<ChatSummary> chats = const [];
  String query = '';
  String? message;
  StreamSubscription<List<ChatSummary>>? _sub;

  Me get me => _session.me;

  Future<void> init() async {
    _sub = _repo.myChats(me.uid).listen((c) {
      chats = c;
      notifyListeners();
      _ackDelivered(c);
    }, onError: (Object _) {});
    await load();
    _push.onOpenChat = openChatWith;
    _push.start();
  }

  /// Kontya chat cha kontya vel paryant "delivered" pathavla (ekach vel dusryanda nahi).
  final _acked = <String, DateTime>{};

  /// ✓✓ grey — navin (dusryanche) messages ya phone var aale. Server watermark pan tapasto.
  void _ackDelivered(List<ChatSummary> list) {
    final me = this.me.uid;
    final due = list.where((c) {
      final at = c.updatedAt;
      if (at == null || c.lastBy == me || c.lastSystem) return false;
      final got = c.deliveredFor(me);
      if (got != null && !got.isBefore(at)) return false;
      final sent = _acked[c.id];
      return sent == null || sent.isBefore(at);
    }).toList();
    if (due.isEmpty) return;
    for (final c in due) {
      _acked[c.id] = c.updatedAt!;
    }
    _repo.markDelivered(due.map((c) => c.id).toList()).catchError((Object _) {});
  }

  Future<void> load({bool fresh = false}) async {
    try {
      users = await _repo.users(fresh: fresh);
      message = null;
    } catch (e) {
      message = errorText(e);
      users ??= const [];
    }
    notifyListeners();
  }

  /// Users + groups — recent adhi, mag naav (web `useChatDirectory` sarkha).
  List<ChatRow> get rows {
    final byOther = {for (final c in chats.where((c) => !c.isGroup)) c.other: c};
    final q = query.trim().toLowerCase();
    final list = [
      ...(users ?? const <ChatUser>[])
          .where((u) => q.isEmpty || u.name.toLowerCase().contains(q) || u.email.toLowerCase().contains(q))
          .map((u) => ChatRow(u, byOther[u.uid])),
      // Group naav kinva tyatla konihi member (web sarkha).
      ...chats
          .where((c) => c.isGroup && (q.isEmpty || c.name.toLowerCase().contains(q) || c.members.any((m) => (c.names[m] ?? '').toLowerCase().contains(q))))
          .map((c) => ChatRow(null, c)),
    ];
    list.sort((a, b) {
      final t = (b.chat?.updatedAt?.millisecondsSinceEpoch ?? 0).compareTo(a.chat?.updatedAt?.millisecondsSinceEpoch ?? 0);
      return t != 0 ? t : a.title.toLowerCase().compareTo(b.title.toLowerCase());
    });
    return list;
  }

  int get unread => chats.where((c) => c.unread).length;

  void search(String q) {
    query = q;
    notifyListeners();
  }

  /// "Unread" / "Groups" chip.
  String filter = 'all';

  void setFilter(String v) {
    filter = v;
    notifyListeners();
  }

  List<ChatRow> get visible => switch (filter) {
    'unread' => rows.where((r) => r.chat?.unread ?? false).toList(),
    'groups' => rows.where((r) => r.isGroup).toList(),
    _ => rows,
  };

  void open(ChatRow r, {String? messageId}) {
    navigatorKey.currentState?.push(
      MaterialPageRoute(
        builder: (_) => r.isGroup ? ConversationView.group(r.chat!, focusMessage: messageId) : ConversationView(other: r.user!, focusMessage: messageId),
      ),
    );
  }

  /// Navin group — members nivadun naav; banla ki thet tyacha chat.
  void newGroup() => navigatorKey.currentState?.push(MaterialPageRoute(builder: (_) => const NewGroupView()));

  /// Notification tap → tya person cha / group cha chat (aadhi ughda chat band karun).
  Future<void> openChatWith({String? from, String? chatId, String? messageId}) async {
    ChatRow? row;
    if (chatId != null) {
      final g = chats.where((c) => c.id == chatId).firstOrNull;
      row = ChatRow(
        null,
        g ?? ChatSummary(id: chatId, other: '', lastText: '', lastBy: '', lastAttachment: null, updatedAt: null, unread: false, isGroup: true),
      );
    } else if (from != null) {
      final list = users ?? await _repo.users();
      final u = list.where((x) => x.uid == from).firstOrNull;
      if (u != null) row = ChatRow(u, null);
    }
    if (row == null) return;
    homeTab.value = tabChats;
    navigatorKey.currentState?.popUntil((r) => r.isFirst);
    open(row, messageId: messageId);
  }

  @override
  void dispose() {
    _sub?.cancel();
    super.dispose();
  }
}

class ChatsView extends StatelessWidget {
  const ChatsView({super.key});

  @override
  Widget build(BuildContext context) {
    return ViewModelBuilder<ChatsViewModel>.reactive(
      viewModelBuilder: ChatsViewModel.new,
      onViewModelReady: (vm) => vm.init(),
      builder: (context, vm, _) {
        final rows = vm.visible;
        final loading = vm.users == null;
        return Scaffold(
          appBar: SearchTopBar(hint: 'Search people', onChanged: vm.search),
          floatingActionButton: Rise(index: 3, child: AppFab(onPressed: vm.newGroup, icon: Icons.group_add_rounded, label: 'New group')),
          body: RefreshIndicator(
            onRefresh: () => vm.load(fresh: true),
            child: CustomScrollView(
              physics: const AlwaysScrollableScrollPhysics(parent: BouncingScrollPhysics()),
              slivers: [
                SliverToBoxAdapter(child: _Filters(vm: vm)),
                if (loading)
                  SliverList.builder(itemCount: 8, itemBuilder: (_, _) => const _SkeletonTile())
                else if (rows.isEmpty)
                  SliverFillRemaining(
                    hasScrollBody: false,
                    child: vm.message != null
                        ? Center(child: ErrorCard(title: "Couldn't load people", message: vm.message, onRetry: () => vm.load(fresh: true)))
                        : EmptyState(
                            icon: switch (vm.filter) {
                              'unread' => Icons.mark_chat_read_outlined,
                              'groups' => Icons.groups_outlined,
                              _ => Icons.forum_outlined,
                            },
                            title: switch (vm.filter) {
                              'unread' => 'All caught up',
                              'groups' => 'No groups yet',
                              _ => 'No one found',
                            },
                            body: switch (vm.filter) {
                              'unread' => 'You have no unread messages.',
                              'groups' => 'Tap "New group" to create one.',
                              _ => 'Try a different name or email.',
                            },
                          ),
                  )
                else
                  SliverList.builder(
                    itemCount: rows.length,
                    itemBuilder: (context, i) => Rise(
                      key: ValueKey(rows[i].key),
                      index: i,
                      child: _ChatTile(row: rows[i], me: vm.me.uid, onTap: () => vm.open(rows[i])),
                    ),
                  ),
                // FAB khali shevatchi row lapu naye.
                const SliverToBoxAdapter(child: SafeArea(top: false, child: SizedBox(height: fabClearance))),
              ],
            ),
          ),
        );
      },
    );
  }
}

class _Filters extends StatelessWidget {
  const _Filters({required this.vm});
  final ChatsViewModel vm;

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.fromLTRB(Sp.side, 0, Sp.side, Sp.xs),
    child: FilterButton(
      count: vm.filter == 'all' ? 0 : 1,
      onTap: () => showFilterPanel(
        context,
        count: () => vm.filter == 'all' ? 0 : 1,
        onClear: () => vm.setFilter('all'),
        children: (ctx, rebuild) => [
          Wrap(
            spacing: Sp.sm,
            runSpacing: Sp.sm,
            children: [
              for (final f in const [('all', 'All'), ('unread', 'Unread'), ('groups', 'Groups')])
                FilterPill(
                  label: f.$1 == 'unread' && vm.unread > 0 ? 'Unread  ${vm.unread}' : f.$2,
                  selected: vm.filter == f.$1,
                  onTap: () {
                    vm.setFilter(f.$1);
                    rebuild();
                  },
                ),
            ],
          ),
        ],
      ),
    ),
  );
}

class _ChatTile extends StatelessWidget {
  const _ChatTile({required this.row, required this.me, required this.onTap});
  final ChatRow row;
  final String me;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final c = row.chat;
    final unread = c?.unread ?? false;
    final muted = Wa.muted(context);
    final mineLast = c != null && c.lastBy == me;
    final off = c != null && c.isGroup && c.notifyFor(me) == 'off';
    final preview = c == null
        ? (row.user!.role ?? row.user!.email)
        // Group: "Naav: message" (system / swatahcha sodun).
        : (c.isGroup && !c.lastSystem && !mineLast && c.lastByName.isNotEmpty ? '${c.lastByName.split(' ').first}: ${c.preview}' : c.preview);
    return AppRow(
      onTap: onTap,
      bold: unread,
      // DEV-000222: the "MultiSarv Core" group shows the Core ring (not an old uploaded logo).
      leading: row.isGroup && row.title.trim().toLowerCase() == 'multisarv core'
          ? const Logo(size: 40)
          : row.isGroup ? GroupAvatar(seed: c!.id, radius: 20, hero: true, photo: c.photo) : Avatar(name: row.title, seed: row.user!.uid, radius: 20, hero: true),
      title: Text(row.title),
      lines: [
        Row(
          children: [
            if (mineLast && !c.lastSystem && !c.lastDeleted) ...[
              // Kharech ✓ / ✓✓ / blue ✓✓ (shevatcha majha message).
              Builder(
                builder: (_) {
                  final r = c.lastReceipt(me);
                  return Icon(r == Receipt.sent ? Icons.done_rounded : Icons.done_all_rounded, size: 16, color: r == Receipt.read ? const Color(0xFF38BDF8) : muted);
                },
              ),
              const SizedBox(width: 4),
            ],
            Expanded(
              child: Text(
                preview,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: Ty.caption.copyWith(color: unread ? Wa.text(context) : muted, fontWeight: unread ? FontWeight.w600 : FontWeight.w400),
              ),
            ),
          ],
        ),
      ],
      trailing: c?.updatedAt == null
          ? null
          : Text(listTime(c!.updatedAt!), style: Ty.small.copyWith(color: unread ? Wa.accent : muted, fontWeight: unread ? FontWeight.w700 : FontWeight.w500)),
      trailingBottom: c == null
          ? null
          : Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                // Notifications band (group) — web sarkha.
                if (off) Icon(Icons.notifications_off_outlined, size: 16, color: muted),
                // Mala mention.
                if (c.mentioned)
                  Container(
                    margin: const EdgeInsets.only(left: 6),
                    width: 20,
                    height: 20,
                    decoration: const BoxDecoration(color: Wa.accent, shape: BoxShape.circle),
                    child: const Icon(Icons.alternate_email_rounded, size: 13, color: Colors.white),
                  ),
                // Na vachlele — kiti. Notifications band asel tar fikat.
                AnimatedScale(
                  scale: unread ? 1 : 0,
                  duration: const Duration(milliseconds: 350),
                  curve: unread ? Curves.elasticOut : Curves.easeIn,
                  child: Container(
                    margin: const EdgeInsets.only(left: 6),
                    constraints: const BoxConstraints(minWidth: 20),
                    height: 20,
                    padding: const EdgeInsets.symmetric(horizontal: 6),
                    alignment: Alignment.center,
                    decoration: BoxDecoration(color: off ? muted.withValues(alpha: .45) : Wa.accent, borderRadius: BorderRadius.circular(10)),
                    child: Text(
                      c.unreadCount > 99 ? '99+' : '${c.unreadCount}',
                      style: Ty.small.copyWith(color: Colors.white, fontWeight: FontWeight.w700),
                    ),
                  ),
                ),
              ],
            ),
    );
  }
}

class _SkeletonTile extends StatelessWidget {
  const _SkeletonTile();

  @override
  Widget build(BuildContext context) => const Shimmer(
    child: Padding(
      padding: EdgeInsets.symmetric(horizontal: Sp.side, vertical: Sp.sm),
      child: Row(
        children: [
          Bone(width: 40, height: 40, radius: 20),
          SizedBox(width: Sp.md),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(children: [Bone(width: 130, height: 14), Spacer(), Bone(width: 40, height: 10)]),
                SizedBox(height: 10),
                Bone(width: 200, height: 11),
              ],
            ),
          ),
        ],
      ),
    ),
  );
}

/// Same list date as every other list: time today, `07 Dec` this year, `07 Dec 2025` older.
String listTime(DateTime d) => istListDate(d);
