import 'dart:convert';

import 'package:archive/archive.dart';
import 'package:flutter/services.dart';
import 'package:pdf/pdf.dart';
import 'package:pdf/widgets.dart' as pw;

import 'money.dart';

const reportMime = {
  'CSV': 'text/csv',
  'PDF': 'application/pdf',
  'XLSX': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
};
String csv(List<List<String>> table) {
  String quote(String value) {
    final prefix = RegExp(r'^[\s\uFEFF]*[=+\-@]').hasMatch(value) ? "'" : '';
    return '"$prefix${value.replaceAll('"', '""')}"';
  }

  return table.map((row) => row.map(quote).join(',')).join('\r\n');
}

typedef Sheet = List<List<Object>>;
Future<Uint8List> report(
  String format,
  RowData statement,
  String period,
  String c,
  String name,
) async {
  final entries = rows(statement['entries']);
  final transfers = rows(statement['transfers']);
  final budgets = rows(statement['budgets']);
  final income = total(entries, 'income'), expense = total(entries, 'expense');
  final yearly = period.length == 4;
  final sheets = <String, Sheet>{
    'Summary': [
      ['SpendMeld', 'Statement'],
      ['Prepared for', name],
      ['Period', period],
      ['Currency', c],
      ['Generated (UTC)', DateTime.now().toUtc().toIso8601String()],
      ['Income', income],
      ['Expenses', expense],
      ['Net savings', income - expense],
      ['Transfers', sum(transfers)],
    ],
    yearly ? 'Monthly' : 'Daily': [
      [yearly ? 'Month' : 'Day', 'Income', 'Expense', 'Net'],
      for (final date
          in (entries
              .map((e) => e['day'].toString().substring(0, yearly ? 7 : 10))
              .toSet()
              .toList()
            ..sort()))
        ...breakdown(date, entries.where((e) => e['day'].startsWith(date))),
    ],
    'Categories': [
      ['Category', 'Income', 'Expense', 'Net'],
      for (final category
          in entries.map((e) => e['category'] as String).toSet())
        ...breakdown(category, entries.where((e) => e['category'] == category)),
    ],
    'Transactions': [
      [
        'Date',
        'Description',
        'Type',
        'Amount',
        'Category',
        'Account',
        'Group',
        'Subcategory',
        'Tags',
        'Note',
        'Currency',
      ],
      for (final e in entries)
        [
          e['day'],
          e['title'],
          e['kind'],
          e['amount'],
          e['category'],
          e['account'] ?? '',
          e['circle'] ?? '',
          e['subcategory'] ?? '',
          e['tags'] ?? '',
          e['note'] ?? '',
          c,
        ],
    ],
    'Transfers': [
      ['Date', 'From', 'To', 'Amount'],
      for (final t in transfers)
        [t['day'], t['sender'], t['receiver'], t['amount']],
    ],
    'Limits': [
      ['Month', 'Category', 'Budget', 'Spent'],
      for (final b in budgets)
        [
          b['month'],
          b['category'],
          b['amount'],
          sum(
            entries.where(
              (e) =>
                  e['kind'] == 'expense' &&
                  e['category'] == b['category'] &&
                  e['day'].startsWith(b['month']),
            ),
          ),
        ],
    ],
  };
  List<List<String>> strings(Sheet s) => [
    for (final row in s)
      [
        for (final value in row)
          value is int ? decimal(value, c) : value.toString(),
      ],
  ];
  if (format == 'CSV') {
    return utf8.encode(csv(strings(sheets['Transactions']!)));
  }
  final logo = (await rootBundle.load('assets/mark.png')).buffer.asUint8List();
  if (format == 'XLSX') return workbook(sheets, c, logo);
  if (format != 'PDF') throw const FormatException('Unknown report format.');
  final image = pw.MemoryImage(logo);
  final fonts = [
    for (final suffix in ['', 'Gujarati', 'Devanagari'])
      pw.Font.ttf(await rootBundle.load('assets/NotoSans$suffix-Regular.ttf')),
  ];
  final doc = pw.Document(
    title: 'SpendMeld $period $c',
    theme: pw.ThemeData.withFont(
      base: fonts.first,
      bold: fonts.first,
      fontFallback: fonts.sublist(1),
    ),
  );
  for (final s in sheets.entries) {
    final data = strings(s.value);
    doc.addPage(
      pw.MultiPage(
        pageFormat: PdfPageFormat.a4.landscape,
        margin: const pw.EdgeInsets.all(30),
        maxPages: 5000,
        header: (_) => pw.Padding(
          padding: const pw.EdgeInsets.only(bottom: 14),
          child: pw.Row(
            children: [
              pw.Image(image, width: 30),
              pw.SizedBox(width: 10),
              pw.Text(
                'SpendMeld   /   ${s.key}',
                style: pw.TextStyle(fontSize: 16, color: PdfColors.indigo800),
              ),
              pw.Spacer(),
              pw.Text('$period   $c'),
            ],
          ),
        ),
        footer: (ctx) => pw.Text(
          'Confidential     /     Page ${ctx.pageNumber} of ${ctx.pagesCount}',
          style: const pw.TextStyle(fontSize: 8),
        ),
        build: (_) => [
          if (data.length == 1)
            pw.Text('No records in this period.')
          else
            pw.TableHelper.fromTextArray(
              data: data,
              headerDecoration: const pw.BoxDecoration(
                color: PdfColors.indigo800,
              ),
              headerStyle: const pw.TextStyle(
                fontSize: 8,
                color: PdfColors.white,
              ),
              oddRowDecoration: const pw.BoxDecoration(
                color: PdfColors.grey100,
              ),
              cellStyle: const pw.TextStyle(fontSize: 8),
              border: null,
            ),
        ],
      ),
    );
  }
  return doc.save();
}

Sheet breakdown(String label, Iterable<RowData> values) {
  final inc = total(values, 'income'), out = total(values, 'expense');
  return [
    [label, inc, out, inc - out],
  ];
}

// Minimal OOXML. User content is always inline text, never a formula or a link.
Uint8List workbook(Map<String, Sheet> sheets, String code, Uint8List logo) {
  final archive = Archive();
  void add(String file, String xml) => archive.addFile(
    ArchiveFile.string(file, '<?xml version="1.0" encoding="UTF-8"?>$xml'),
  );
  const root = 'http://schemas.openxmlformats.org';
  const ns = '$root/spreadsheetml/2006/main',
      r = '$root/officeDocument/2006/relationships';
  const mime = 'application/vnd.openxmlformats-officedocument.';
  String xml(Object v) => const HtmlEscape(HtmlEscapeMode.element)
      .convert('$v'.replaceAll(RegExp(r'[\x00-\x08\x0b\x0c\x0e-\x1f]'), ''));
  String link(int i, String type, String target) =>
      '<Relationship Id="rId$i" Type="$r/$type" Target="$target"/>';
  String rels(String contents) =>
      '<Relationships xmlns="$root/package/2006/relationships">$contents</Relationships>';
  String cell(int j, int i, Object value) {
    final ref = '${String.fromCharCode(65 + j)}$i';
    return value is int
        ? '<c r="$ref"><v>${decimal(value, code)}</v></c>'
        : '<c r="$ref" t="inlineStr"><is><t xml:space="preserve">${xml(value)}</t></is></c>';
  }

  final names = StringBuffer(), links = StringBuffer(), types = StringBuffer();
  for (final (idx, s) in sheets.entries.indexed) {
    final n = idx + 1, file = 'worksheets/sheet$n.xml';
    names.write('<sheet name="${s.key}" sheetId="$n" r:id="rId$n"/>');
    links.write(link(n, 'worksheet', file));
    types.write(
      '<Override PartName="/xl/$file" ContentType="${mime}spreadsheetml.worksheet+xml"/>',
    );
    final out = StringBuffer(
      '<worksheet xmlns="$ns" xmlns:r="$r"><cols><col min="1" max="11" width="24" customWidth="1"/></cols><sheetData>',
    );
    for (final (i, row) in s.value.indexed) {
      out.write('<row r="${i + 1}">');
      for (final (j, v) in row.indexed) {
        out.write(cell(j, i + 1, v));
      }
      out.write('</row>');
    }
    out.write('</sheetData>');
    if (n == 1) out.write('<drawing r:id="rId1"/>');
    add('xl/$file', '$out</worksheet>');
  }
  add(
    '[Content_Types].xml',
    '<Types xmlns="$root/package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="png" ContentType="image/png"/><Override PartName="/xl/workbook.xml" ContentType="${mime}spreadsheetml.sheet.main+xml"/><Override PartName="/xl/drawings/logo.xml" ContentType="${mime}drawing+xml"/>$types</Types>',
  );
  add('_rels/.rels', rels(link(1, 'officeDocument', 'xl/workbook.xml')));
  add(
    'xl/workbook.xml',
    '<workbook xmlns="$ns" xmlns:r="$r"><sheets>$names</sheets></workbook>',
  );
  add('xl/_rels/workbook.xml.rels', rels('$links'));
  add(
    'xl/worksheets/_rels/sheet1.xml.rels',
    rels(link(1, 'drawing', '../drawings/logo.xml')),
  );
  add(
    'xl/drawings/_rels/logo.xml.rels',
    rels(link(1, 'image', '../media/mark.png')),
  );
  archive.addFile(ArchiveFile.bytes('xl/media/mark.png', logo));
  add(
    'xl/drawings/logo.xml',
    '<xdr:wsDr xmlns:xdr="$root/drawingml/2006/spreadsheetDrawing" xmlns:a="$root/drawingml/2006/main" xmlns:r="$r"><xdr:oneCellAnchor><xdr:from><xdr:col>3</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>0</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:from><xdr:ext cx="762000" cy="762000"/><xdr:pic><xdr:nvPicPr><xdr:cNvPr id="1" name="SpendMeld"/><xdr:cNvPicPr/></xdr:nvPicPr><xdr:blipFill><a:blip r:embed="rId1"/><a:stretch><a:fillRect/></a:stretch></xdr:blipFill><xdr:spPr><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></xdr:spPr></xdr:pic><xdr:clientData/></xdr:oneCellAnchor></xdr:wsDr>',
  );
  return Uint8List.fromList(ZipEncoder().encode(archive));
}
