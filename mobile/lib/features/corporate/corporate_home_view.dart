import 'dart:async';

import 'package:flutter/material.dart';

import '../../app/locator.dart';
import '../../app/theme.dart';
import '../../app/ui.dart';
import '../../core/backend.dart';
import '../../data/corporate_repository.dart';
import '../../services/session_service.dart';
import 'corporate_list_view.dart';
import 'corporate_record_view.dart';
import 'corporate_widgets.dart';
import '../../core/env.dart';

/// Founder Hub (web `/corporate`) — fakt super admin. Dashboard + the sections in [_menuSections] + audit log.
/// Server pan pratyek call la super admin tapasto; ithe fakt UI.
class CorporateHomeView extends StatefulWidget {
  const CorporateHomeView({super.key});

  @override
  State<CorporateHomeView> createState() => _CorporateHomeViewState();
}

/// Founder Hub menu — same pages and order as the web sub-menu (masterNav.ts). Share Capital, Assets & IP and
/// Related Parties still exist in the schema but are not in the menu.
const _menuSections = ['company', 'directors', 'shareholders', 'investors', 'compliance', 'documents', 'meetings'];

class _CorporateHomeViewState extends State<CorporateHomeView> {
  final _repo = locator<CorporateRepository>();
  final bool _super = locator<SessionService>().me.superAdmin;
  CorpSchema? _schema;
  Map<Object?, Object?>? _report;
  String? _error;

  @override
  void initState() {
    super.initState();
    if (_super) _load();
  }

  Future<void> _load() async {
    setState(() => _error = null);
    try {
      final r = await Future.wait([_repo.schema(), _repo.report()]);
      if (!mounted) return;
      setState(() {
        _schema = r[0] as CorpSchema;
        _report = r[1] as Map<Object?, Object?>;
      });
    } catch (e) {
      if (mounted) setState(() => _error = errorText(e));
    }
  }

  Future<void> _open(String kind, String id) async {
    final changed = await Navigator.of(context).push<bool>(MaterialPageRoute(builder: (_) => CorporateRecordView(schema: _schema!, kind: kind, id: id)));
    if (changed == true) _load();
  }

  Future<void> _section(CorpSection s) async {
    if (s.key == 'company') {
      // Navin profile — Settings → Company (branding) madhun adhi bharun.
      Map<String, Object?>? preset;
      try {
        final c = (await AppEnv.db.collection('settings').doc('company').get()).data();
        if (c != null) {
          preset = {
            'name': c['name'],
            'pan': c['pan'],
            'gstin': c['gstin'],
            'email': c['email'],
            'phone': c['phone'],
            'website': c['website'],
            'registeredAddress': [c['address'], c['city'], c['state'], c['pincode'], c['country']].where((x) => x is String && x.isNotEmpty).join(', '),
          };
        }
      } catch (_) {}
      if (!mounted) return;
      await Navigator.of(context).push(MaterialPageRoute(builder: (_) => CorporateRecordView(schema: _schema!, kind: 'company', id: '', preset: preset)));
    } else {
      await Navigator.of(context).push(MaterialPageRoute(builder: (_) => CorporateListView(schema: _schema!, section: s)));
    }
    _load();
  }

  @override
  Widget build(BuildContext context) {
    final appBar = subBar(
      context,
      'Founder Hub',
      actions: [
        if (_schema != null)
          IconButton(
            tooltip: 'Audit log',
            icon: const Icon(Icons.history_rounded),
            onPressed: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => CorporateAuditView(schema: _schema!))),
          ),
      ],
    );
    if (!_super) {
      return Scaffold(
        appBar: appBar,
        body: const EmptyState(icon: Icons.lock_outline_rounded, title: 'Only super admins can open Founder Hub.'),
      );
    }
    final schema = _schema;
    final r = _report;
    if (_error != null && r == null) {
      return Scaffold(
        appBar: appBar,
        body: CorpError(message: _error!, onRetry: _load),
      );
    }
    if (schema == null || r == null) {
      return Scaffold(
        appBar: appBar,
        body: const LoadingState(),
      );
    }

    final company = r['company'] as Map?;
    final counts = (r['counts'] as Map?) ?? const {};
    final cap = (r['capital'] as Map?)?['latest'] as Map?;
    final menu = [for (final k in _menuSections) ...schema.sections.where((x) => x.key == k)];
    final inv = (r['investors'] as Map?) ?? const {};
    final comp = (r['compliance'] as Map?) ?? const {};
    final due = [...(comp['overdue'] as List? ?? const []), ...(comp['upcoming'] as List? ?? const [])].cast<Map>();
    final renewals = (r['renewals'] as List? ?? const []).cast<Map>();
    final kyc = ((r['directors'] as Map?)?['kycDue'] as List? ?? const []).cast<Map>();
    final capRows = ((r['capTable'] as Map?)?['rows'] as List? ?? const []).cast<Map>();
    final recent = [for (final h in (r['recent'] as List? ?? const [])) CorpHistory(h as Map)];
    num n(Object? v) => v is num ? v : 0;

    return Scaffold(
      appBar: appBar,
      body: RefreshIndicator(
        onRefresh: _load,
        child: ListView(
          padding: const EdgeInsets.fromLTRB(Sp.side, Sp.sm, Sp.side, Sp.xl),
          children: [
            Container(
              padding: const EdgeInsets.all(Sp.lg),
              decoration: BoxDecoration(color: const Color(0xFF8B5CF6).withValues(alpha: .1), borderRadius: BorderRadius.circular(Rad.lg)),
              child: Row(
                children: [
                  const Icon(Icons.lock_rounded, color: Color(0xFF8B5CF6)),
                  const SizedBox(width: Sp.md),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          company == null || '${company['name']}'.isEmpty ? 'Company profile not set up' : '${company['name']}',
                          style: Ty.title.copyWith(color: Wa.text(context)),
                        ),
                        Text(
                          company != null && '${company['cin']}'.isNotEmpty ? 'CIN ${company['cin']} · Super Admin only' : 'Confidential · Super Admin only',
                          style: Ty.small.copyWith(color: Wa.muted(context)),
                        ),
                      ],
                    ),
                  ),
                ],
              ),
            ),
            const SizedBox(height: Sp.md),
            GridView.count(
              crossAxisCount: 2,
              shrinkWrap: true,
              physics: const NeverScrollableScrollPhysics(),
              mainAxisSpacing: Sp.sm,
              crossAxisSpacing: Sp.sm,
              childAspectRatio: 1.75,
              children: [
                _Stat('Active directors', corpNum(n(counts['directors'])), Icons.manage_accounts_rounded, Wa.accent),
                _Stat('Paid-up capital', cap == null ? '—' : corpMoneyShort(n(cap['paidUpCapital'])), Icons.account_balance_rounded, const Color(0xFF0EA5E9)),
                // "Latest valuation" is hidden until a valuation source exists (FH-01).
                _Stat(
                  'Compliance overdue',
                  '${(comp['overdue'] as List? ?? const []).length}',
                  Icons.warning_amber_rounded,
                  (comp['overdue'] as List? ?? const []).isEmpty ? const Color(0xFF10B981) : const Color(0xFFF43F5E),
                ),
                _Stat('Investment received', corpMoneyShort(n(inv['received'])), Icons.savings_rounded, const Color(0xFF10B981)),
                _Stat('Yet to receive', corpMoneyShort(n(inv['pending'])), Icons.hourglass_bottom_rounded, const Color(0xFFF59E0B)),
              ],
            ),
            const CorpLabel('Sections'),
            CorpCard(
              child: Column(
                children: [
                  for (var i = 0; i < menu.length; i++) ...[
                    if (i > 0) Divider(height: 1, indent: 56, color: Wa.border(context)),
                    ListTile(
                      leading: Icon(corpSectionIcons[menu[i].key] ?? Icons.folder_rounded, color: Wa.accent),
                      title: Text(menu[i].label, style: Ty.title.copyWith(color: Wa.text(context))),
                      trailing: Icon(Icons.chevron_right_rounded, color: Wa.muted(context)),
                      onTap: () => _section(menu[i]),
                    ),
                  ],
                  Divider(height: 1, indent: 56, color: Wa.border(context)),
                  ListTile(
                    leading: Icon(Icons.history_rounded, color: Wa.accent),
                    title: Text('Audit log', style: Ty.title.copyWith(color: Wa.text(context))),
                    trailing: Icon(Icons.chevron_right_rounded, color: Wa.muted(context)),
                    onTap: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => CorporateAuditView(schema: schema))),
                  ),
                ],
              ),
            ),
            CorpLabel('Overdue & due in 30 days'),
            _list(
              due.take(10),
              (c) => ListTile(
                title: Text('${c['_title']}', style: Ty.title.copyWith(color: Wa.text(context))),
                subtitle: Text([c['form'], corpDateText(c['dueDate'])].where((x) => x != null && '$x'.isNotEmpty).join(' · ')),
                trailing: CorpDaysBadge(n(c['daysLeft']).toInt()),
                onTap: () => _open('compliance', '${c['id']}'),
              ),
            ),
            const CorpLabel('Renewals & expiries (60 days)'),
            _list(
              renewals.take(10),
              (a) => ListTile(
                title: Text('${a['_title']}', style: Ty.title.copyWith(color: Wa.text(context))),
                subtitle: Text('${schema.kind('${a['kind']}').label} · ${corpDateText(a['date'])}'),
                trailing: CorpDaysBadge(n(a['days']).toInt()),
                onTap: () => _open('${a['kind']}', '${a['id']}'),
              ),
            ),
            const CorpLabel('Director KYC due'),
            _list(
              kyc,
              (d) => ListTile(
                title: Text('${d['name']}', style: Ty.title.copyWith(color: Wa.text(context))),
                subtitle: d['din'] == null ? null : Text('DIN ${d['din']}'),
                trailing: CorpBadge(
                  d['kycStatus'] == null ? 'Not recorded' : schema.kind('directors').field('kycStatus')!.optionLabel(d['kycStatus']),
                  color: d['kycStatus'] == 'expired' ? const Color(0xFFF43F5E) : const Color(0xFFF59E0B),
                ),
                onTap: () => _open('directors', '${d['id']}'),
              ),
            ),
            CorpLabel('Cap table · ${corpNum(n((r['capTable'] as Map?)?['totalShares']))} shares'),
            if (capRows.isEmpty)
              _empty('No shares recorded — add allotments under Shareholders.')
            else
              CorpCard(
                padding: const EdgeInsets.all(Sp.lg),
                child: Column(
                  children: [
                    for (final s in capRows)
                      InkWell(
                        onTap: () => _open('shareholders', '${s['id']}'),
                        child: Padding(
                          padding: const EdgeInsets.symmetric(vertical: Sp.sm),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Row(
                                children: [
                                  Expanded(
                                    child: Text('${s['name']}', style: Ty.title.copyWith(color: Wa.text(context))),
                                  ),
                                  Text(
                                    '${corpNum(n(s['shares']))} · ${n(s['percent']).toStringAsFixed(2)}%',
                                    style: Ty.caption.copyWith(color: Wa.muted(context)),
                                  ),
                                ],
                              ),
                              const SizedBox(height: 4),
                              ClipRRect(
                                borderRadius: BorderRadius.circular(4),
                                child: LinearProgressIndicator(
                                  value: (n(s['percent']) / 100).clamp(0.01, 1).toDouble(),
                                  minHeight: 6,
                                  color: Wa.accent,
                                  backgroundColor: Wa.surface2(context),
                                ),
                              ),
                            ],
                          ),
                        ),
                      ),
                  ],
                ),
              ),
            const CorpLabel('Recent activity'),
            _list(recent, (h) => CorpHistoryTile(h: h, schema: schema, showRecord: true, onOpen: h.action == 'archive' ? null : () => _open(h.kind, h.recordId))),
          ],
        ),
      ),
    );
  }

  Widget _empty(String text) => Padding(
    padding: const EdgeInsets.symmetric(vertical: Sp.sm),
    child: Text(text, style: Ty.body.copyWith(color: Wa.muted(context))),
  );

  Widget _list<T>(Iterable<T> items, Widget Function(T) row) {
    final list = items.toList();
    if (list.isEmpty) return _empty('Nothing here right now');
    return CorpCard(
      child: Column(
        children: [
          for (var i = 0; i < list.length; i++) ...[if (i > 0) Divider(height: 1, color: Wa.border(context)), row(list[i])],
        ],
      ),
    );
  }
}

class _Stat extends StatelessWidget {
  const _Stat(this.label, this.value, this.icon, this.color);
  final String label;
  final String value;
  final IconData icon;
  final Color color;

  @override
  Widget build(BuildContext context) => Container(
    padding: const EdgeInsets.all(Sp.md),
    decoration: BoxDecoration(
      color: Wa.surface(context),
      borderRadius: BorderRadius.circular(Rad.lg),
      border: Border.all(color: Wa.border(context)),
    ),
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      mainAxisAlignment: MainAxisAlignment.spaceBetween,
      children: [
        Row(
          children: [
            Expanded(
              child: Text(label, maxLines: 2, style: Ty.small.copyWith(color: Wa.muted(context))),
            ),
            Icon(icon, size: 18, color: color),
          ],
        ),
        FittedBox(
          fit: BoxFit.scaleDown,
          alignment: Alignment.centerLeft,
          child: Text(value, style: Ty.screenTitle.copyWith(color: Wa.text(context))),
        ),
      ],
    ),
  );
}

/// Sagle Corporate Affairs badal — prakar / kriya filter, search, pages.
class CorporateAuditView extends StatefulWidget {
  const CorporateAuditView({super.key, required this.schema});
  final CorpSchema schema;

  @override
  State<CorporateAuditView> createState() => _CorporateAuditViewState();
}

class _CorporateAuditViewState extends State<CorporateAuditView> {
  final _repo = locator<CorporateRepository>();
  final _scroll = ScrollController();
  Timer? _debounce;
  String? _kind;
  String? _action;
  String _q = '';
  List<CorpHistory>? _rows;
  int _total = 0;
  String? _error;
  bool _more = false;
  int _gen = 0;

  @override
  void initState() {
    super.initState();
    _load();
    _scroll.addListener(() {
      if (_scroll.position.pixels > _scroll.position.maxScrollExtent - 300) _loadMore();
    });
  }

  @override
  void dispose() {
    _debounce?.cancel();
    _scroll.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    final gen = ++_gen;
    setState(() => _error = null);
    try {
      final r = await _repo.history(kind: _kind, action: _action, q: _q);
      if (mounted && gen == _gen) {
        setState(() {
          _rows = r.rows;
          _total = r.total;
        });
      }
    } catch (e) {
      if (mounted && gen == _gen) setState(() => _error = errorText(e));
    }
  }

  Future<void> _loadMore() async {
    final rows = _rows;
    if (rows == null || _more || rows.length >= _total) return;
    final gen = _gen;
    setState(() => _more = true);
    try {
      final r = await _repo.history(kind: _kind, action: _action, q: _q, offset: rows.length);
      if (mounted && gen == _gen) setState(() => _rows = [...rows, ...r.rows]);
    } catch (_) {
    } finally {
      if (mounted) setState(() => _more = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final rows = _rows;
    return Scaffold(
      appBar: subBar(context, 'Audit log'),
      body: RefreshIndicator(
        onRefresh: _load,
        child: ListView(
          controller: _scroll,
          physics: const AlwaysScrollableScrollPhysics(),
          padding: const EdgeInsets.only(bottom: 40),
          children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(Sp.side, Sp.sm, Sp.side, 6),
              child: TextField(
                decoration: const InputDecoration(hintText: 'Search record or person', prefixIcon: Icon(Icons.search_rounded)),
                onChanged: (v) {
                  _debounce?.cancel();
                  _debounce = Timer(const Duration(milliseconds: 350), () {
                    _q = v;
                    _load();
                  });
                },
              ),
            ),
            Padding(
              padding: const EdgeInsets.fromLTRB(Sp.side, 4, Sp.side, Sp.sm),
              child: Row(
                children: [
                  Expanded(
                    child: DropdownButtonFormField<String>(
                      initialValue: _kind ?? '',
                      isExpanded: true,
                      decoration: const InputDecoration(labelText: 'Record type'),
                      items: [
                        const DropdownMenuItem(value: '', child: Text('All')),
                        for (final k in widget.schema.kinds) DropdownMenuItem(value: k.kind, child: Text(k.label, overflow: TextOverflow.ellipsis)),
                      ],
                      onChanged: (v) {
                        _kind = v == null || v.isEmpty ? null : v;
                        _load();
                      },
                    ),
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: DropdownButtonFormField<String>(
                      initialValue: _action ?? '',
                      isExpanded: true,
                      decoration: const InputDecoration(labelText: 'Action'),
                      items: [
                        const DropdownMenuItem(value: '', child: Text('All')),
                        for (final e in CorpHistory.actions.entries) DropdownMenuItem(value: e.key, child: Text(e.value, overflow: TextOverflow.ellipsis)),
                      ],
                      onChanged: (v) {
                        _action = v == null || v.isEmpty ? null : v;
                        _load();
                      },
                    ),
                  ),
                ],
              ),
            ),
            if (_error != null && rows == null)
              Padding(
                padding: const EdgeInsets.only(top: 60),
                child: CorpError(message: _error!, onRetry: _load),
              )
            else if (rows == null)
              const Padding(padding: EdgeInsets.only(top: 40), child: LoadingState())
            else if (rows.isEmpty)
              const Padding(padding: EdgeInsets.only(top: 40), child: EmptyState(icon: Icons.history_rounded, title: 'No history'))
            else ...[
              Padding(
                padding: const EdgeInsets.fromLTRB(Sp.side, 0, Sp.side, 6),
                child: Text('$_total entries', style: Ty.small.copyWith(color: Wa.muted(context), fontWeight: FontWeight.w600)),
              ),
              for (var i = 0; i < rows.length; i++) ...[
                if (i > 0) Divider(height: 1, indent: 56, color: Wa.border(context)),
                CorpHistoryTile(
                  h: rows[i],
                  schema: widget.schema,
                  showRecord: true,
                  onOpen: rows[i].action == 'archive'
                      ? null
                      : () => Navigator.of(context).push(
                          MaterialPageRoute(builder: (_) => CorporateRecordView(schema: widget.schema, kind: rows[i].kind, id: rows[i].kind == 'company' ? '' : rows[i].recordId)),
                        ),
                ),
              ],
              if (_more) const LoadingState(),
            ],
          ],
        ),
      ),
    );
  }
}
