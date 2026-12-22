import 'dart:async';

import 'package:flutter/material.dart';
import 'package:intl/intl.dart';

import '../../app/filter_button.dart';
import '../../app/locator.dart';
import '../../app/theme.dart';
import '../../app/ui.dart';
import '../conversation/widgets/avatar.dart';
import '../../core/backend.dart';
import '../../data/corporate_repository.dart';
import 'corporate_form_view.dart';
import 'corporate_record_view.dart';
import 'corporate_widgets.dart';

/// Ek section (Directors, Shareholders …) — kinds = tabs (web `/corporate/:section`).
class CorporateListView extends StatelessWidget {
  const CorporateListView({super.key, required this.schema, required this.section});
  final CorpSchema schema;
  final CorpSection section;

  @override
  Widget build(BuildContext context) {
    final kinds = [for (final k in section.kinds) schema.kind(k)];
    if (kinds.length == 1) {
      return Scaffold(
        appBar: subBar(context, section.label),
        body: CorpKindList(schema: schema, kind: kinds.first),
      );
    }
    return DefaultTabController(
      length: kinds.length,
      child: Scaffold(
        appBar: subBar(
          context,
          section.label,
          bottom: TabBar(tabs: [for (final k in kinds) Tab(text: k.label)]),
        ),
        body: TabBarView(children: [for (final k in kinds) CorpKindList(schema: schema, kind: k)]),
      ),
    );
  }
}

/// Ekach kind — search, filters, tarikh range, archived, pages (khali scroll = pudhche).
class CorpKindList extends StatefulWidget {
  const CorpKindList({super.key, required this.schema, required this.kind});
  final CorpSchema schema;
  final CorpKind kind;

  @override
  State<CorpKindList> createState() => _CorpKindListState();
}

class _CorpKindListState extends State<CorpKindList> with AutomaticKeepAliveClientMixin {
  static const _page = 25;
  final _repo = locator<CorporateRepository>();
  final _scroll = ScrollController();
  Timer? _debounce;

  String _q = '';
  final Map<String, String> _filters = {};
  DateTimeRange? _range;
  bool _archived = false;

  List<CorpRow>? _rows;
  int _total = 0;
  Map<String, double> _totals = const {};
  String? _error;
  bool _loadingMore = false;

  /// Juna request (filter badalla) cha result nako.
  int _gen = 0;

  CorpKind get _kind => widget.kind;

  @override
  bool get wantKeepAlive => true;

  @override
  void initState() {
    super.initState();
    _load();
    _scroll.addListener(() {
      if (_scroll.position.pixels > _scroll.position.maxScrollExtent - 300) _more();
    });
  }

  @override
  void dispose() {
    _debounce?.cancel();
    _scroll.dispose();
    super.dispose();
  }

  String? _ymd(DateTime? d) => d == null ? null : DateFormat('yyyy-MM-dd').format(d);

  Future<void> _load() async {
    final gen = ++_gen;
    setState(() => _error = null);
    try {
      final p = await _repo.list(
        _kind.kind,
        q: _q,
        filters: _filters,
        from: _ymd(_range?.start),
        to: _ymd(_range?.end),
        archived: _archived,
        limit: _page,
      );
      if (!mounted || gen != _gen) return;
      setState(() {
        _rows = p.rows;
        _total = p.total;
        _totals = p.totals;
      });
    } catch (e) {
      if (mounted && gen == _gen) setState(() => _error = errorText(e));
    }
  }

  Future<void> _more() async {
    final rows = _rows;
    if (rows == null || _loadingMore || rows.length >= _total) return;
    final gen = _gen;
    setState(() => _loadingMore = true);
    try {
      final p = await _repo.list(
        _kind.kind,
        q: _q,
        filters: _filters,
        from: _ymd(_range?.start),
        to: _ymd(_range?.end),
        archived: _archived,
        offset: rows.length,
        limit: _page,
      );
      if (mounted && gen == _gen) setState(() => _rows = [...rows, ...p.rows]);
    } catch (e) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(errorText(e))));
    } finally {
      if (mounted) setState(() => _loadingMore = false);
    }
  }

  void _search(String v) {
    _debounce?.cancel();
    _debounce = Timer(const Duration(milliseconds: 350), () {
      _q = v;
      _load();
    });
  }

  Future<void> _pickFilter(CorpField f) async {
    List<({String value, String label})> options;
    if (f.type == 'ref') {
      try {
        options = [for (final o in await _repo.options(f.ref!)) (value: o.id, label: o.title)];
      } catch (e) {
        if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(errorText(e))));
        return;
      }
    } else if (f.type == 'bool') {
      options = const [(value: 'true', label: 'Yes'), (value: 'false', label: 'No')];
    } else {
      options = [for (final o in f.options) (value: o.value, label: o.label)];
    }
    if (!mounted) return;
    final picked = await showModalBottomSheet<String>(
      context: context,
      showDragHandle: true,
      isScrollControlled: true,
      builder: (ctx) => SafeArea(
        child: ConstrainedBox(
          constraints: BoxConstraints(maxHeight: MediaQuery.sizeOf(ctx).height * .7),
          child: ListView(
            shrinkWrap: true,
            children: [
              SheetHeader(f.label),
              ListTile(
                title: const Text('All'),
                trailing: _filters[f.key] == null ? const Icon(Icons.check_rounded, color: Wa.accent) : null,
                onTap: () => Navigator.pop(ctx, ''),
              ),
              for (final o in options)
                ListTile(
                  title: Text(o.label),
                  trailing: _filters[f.key] == o.value ? const Icon(Icons.check_rounded, color: Wa.accent) : null,
                  onTap: () => Navigator.pop(ctx, o.value),
                ),
            ],
          ),
        ),
      ),
    );
    if (picked == null) return;
    setState(() => picked.isEmpty ? _filters.remove(f.key) : _filters[f.key] = picked);
    _load();
  }

  Future<void> _pickRange() async {
    final r = await showDateRangePicker(context: context, firstDate: DateTime(1950), lastDate: DateTime(2100), initialDateRange: _range);
    if (r == null) return;
    setState(() => _range = r);
    _load();
  }

  Future<void> _open(String kind, String id) async {
    final changed = await Navigator.of(context).push<bool>(MaterialPageRoute(builder: (_) => CorporateRecordView(schema: widget.schema, kind: kind, id: id)));
    if (changed == true) _load();
  }

  Future<void> _add() async {
    final id = await Navigator.of(context).push<String>(MaterialPageRoute(builder: (_) => CorporateFormView(schema: widget.schema, kind: _kind)));
    if (id != null) {
      _load();
      _open(_kind.kind, id);
    }
  }

  /// Active filters: every picked field, the date range and Archived (search is separate).
  int get _filterCount => _filters.length + (_range != null ? 1 : 0) + (_archived ? 1 : 0);

  /// Card che subtitle — list fields (title shivay) + computed.
  Widget _tile(CorpRow r) {
    final listFields = _kind.fields.where((f) => f.list).toList();
    final status = listFields.where((f) => f.type == 'select' && f.key.toLowerCase().contains('status')).firstOrNull;
    final rest = listFields.where((f) => f != status && f.key != _kind.titleField && f.type != 'textarea').take(3).toList();
    final days = _kind.computed.where((c) => c.key == 'daysLeft' || c.key == 'daysToRenewal').firstOrNull;
    final metric = _kind.computed.where((c) => c.type != 'bool' && c != days).firstOrNull;
    // Line 1: the first two list fields. Line 2: the next field, the metric and the file count.
    final texts = [
      for (final f in rest)
        if ((r[f.key] ?? '') != '') f.type == 'select' ? f.optionLabel(r[f.key]) : corpValue(f, r[f.key], refTitle: r.ref(f.key)),
    ];
    final line2 = [
      ...texts.skip(2),
      if (metric != null && r[metric.key] != null) '${metric.label}: ${corpValue(metric, r[metric.key])}',
      if (r.files.isNotEmpty) '📎 ${r.files.length}',
    ];
    return AppRow(
      onTap: () => _open(_kind.kind, r.id),
      leading: Avatar(name: r.title, seed: r.id, radius: 20),
      title: Text(r.title),
      lines: [
        if (texts.isNotEmpty) Text(texts.take(2).join(' · ')),
        if (line2.isNotEmpty) Text(line2.join(' · ')),
      ],
      trailing: status != null ? CorpValue(field: status, row: r) : null,
      trailingBottom: days != null && r[days.key] != null ? CorpValue(field: days, row: r) : null,
    );
  }

  @override
  Widget build(BuildContext context) {
    super.build(context);
    final rows = _rows;
    final filterFields = _kind.fields.where((f) => f.filter).toList();
    final boolComputed = _kind.computed.where((c) => c.type == 'bool').toList();
    final totals = _totals.entries.where((e) => e.value > 0).toList();
    return Scaffold(
      floatingActionButton: _archived
          ? null
          : AppFab(heroTag: 'corp-${_kind.kind}', onPressed: _add, icon: Icons.add_rounded, label: 'New ${_kind.singular.toLowerCase()}'),
      body: RefreshIndicator(
        onRefresh: _load,
        child: CustomScrollView(
          controller: _scroll,
          physics: const AlwaysScrollableScrollPhysics(parent: BouncingScrollPhysics()),
          slivers: [
            SliverToBoxAdapter(
              child: Padding(
                padding: const EdgeInsets.fromLTRB(Sp.side, Sp.sm, Sp.side, 4),
                child: TextField(
                  onChanged: _search,
                  decoration: const InputDecoration(hintText: 'Search…', prefixIcon: Icon(Icons.search_rounded)),
                ),
              ),
            ),
            SliverToBoxAdapter(
              // ONE Filter button at the far right (replaces the row of chips). The panel holds every filter.
              child: Padding(
                padding: const EdgeInsets.fromLTRB(Sp.side, 4, Sp.side, 4),
                child: FilterButton(
                  count: _filterCount,
                  onTap: () => showFilterPanel(
                    context,
                    count: () => _filterCount,
                    onClear: () {
                      setState(() {
                        _filters.clear();
                        _range = null;
                        _archived = false;
                      });
                      _load();
                    },
                    children: (ctx, rebuild) => [
                      for (final c in boolComputed)
                        SwitchListTile(
                          contentPadding: EdgeInsets.zero,
                          title: Text('${c.label} only'),
                          value: _filters[c.key] == 'true',
                          onChanged: (v) {
                            setState(() => v ? _filters[c.key] = 'true' : _filters.remove(c.key));
                            _load();
                            rebuild();
                          },
                        ),
                      for (final f in filterFields)
                        ListTile(
                          contentPadding: EdgeInsets.zero,
                          title: Text(f.label),
                          subtitle: _filters[f.key] == null
                              ? null
                              : Text(f.type == 'ref' ? 'Selected' : f.type == 'bool' ? (_filters[f.key] == 'true' ? 'Yes' : 'No') : f.optionLabel(_filters[f.key])),
                          trailing: const Icon(Icons.chevron_right_rounded),
                          onTap: () async {
                            await _pickFilter(f);
                            rebuild();
                          },
                        ),
                      if (_kind.dateField != null)
                        ListTile(
                          contentPadding: EdgeInsets.zero,
                          title: Text(_kind.field(_kind.dateField!)?.label ?? 'Date'),
                          subtitle: _range == null ? null : Text('${DateFormat('d MMM y').format(_range!.start)} – ${DateFormat('d MMM y').format(_range!.end)}'),
                          trailing: const Icon(Icons.date_range_rounded),
                          onTap: () async {
                            await _pickRange();
                            rebuild();
                          },
                        ),
                      SwitchListTile(
                        contentPadding: EdgeInsets.zero,
                        title: const Text('Archived'),
                        value: _archived,
                        onChanged: (v) {
                          setState(() => _archived = v);
                          _load();
                          rebuild();
                        },
                      ),
                    ],
                  ),
                ),
              ),
            ),
            if (rows != null)
              SliverToBoxAdapter(
                child: Padding(
                  padding: const EdgeInsets.fromLTRB(Sp.side, 4, Sp.side, Sp.sm),
                  child: Text(
                    [
                      '$_total ${_total == 1 ? 'record' : 'records'}',
                      for (final e in totals)
                        '${_kind.field(e.key)?.label ?? e.key}: ${e.key == 'shares' ? corpNum(e.value) : corpMoney(e.value)}',
                    ].join('  ·  '),
                    style: Ty.small.copyWith(color: Wa.muted(context), fontWeight: FontWeight.w600),
                  ),
                ),
              ),
            if (_error != null && rows == null)
              SliverFillRemaining(
                hasScrollBody: false,
                child: CorpError(message: _error!, onRetry: _load),
              )
            else if (rows == null)
              const SliverFillRemaining(hasScrollBody: false, child: LoadingState())
            else if (rows.isEmpty)
              SliverFillRemaining(
                hasScrollBody: false,
                child: EmptyState(
                  icon: Icons.inbox_outlined,
                  title: _archived ? 'No archived records' : (_q.isNotEmpty || _filters.isNotEmpty || _range != null ? 'Nothing matches these filters' : 'No ${_kind.label.toLowerCase()} yet'),
                ),
              )
            else ...[
              SliverList.builder(itemCount: rows.length, itemBuilder: (_, i) => _tile(rows[i])),
              SliverToBoxAdapter(
                child: Padding(
                  padding: const EdgeInsets.fromLTRB(Sp.side, Sp.md, Sp.side, fabClearance),
                  child: Center(
                    child: _loadingMore
                        ? const CircularProgressIndicator()
                        : Text(rows.length >= _total ? 'End of list' : '${rows.length} of $_total', style: Ty.small.copyWith(color: Wa.muted(context))),
                  ),
                ),
              ),
            ],
          ],
        ),
      ),
    );
  }
}
