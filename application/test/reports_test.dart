import 'dart:io';

import 'package:archive/archive.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:spendmeld/data/reports.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  test(
    'statements carry a logo, numeric totals and literal descriptions',
    () async {
      final s = {
        'entries': [
          {
            'day': '2026-10-08',
            'title': '=2+2',
            'kind': 'expense',
            'category': 'Food',
            'amount': 1250,
          },
        ],
        'transfers': [],
        'budgets': [],
      };
      for (final kind in reportMime.keys) {
        final bytes = await report(kind, s, '2026', 'INR', 'Test');
        if (kind == 'CSV') {
          expect(String.fromCharCodes(bytes), contains("'=2+2"));
        }
        if (kind == 'PDF') expect(String.fromCharCodes(bytes.take(4)), '%PDF');
        if (kind == 'XLSX') {
          final files = ZipDecoder().decodeBytes(bytes, verify: true);
          expect(files.findFile('xl/media/mark.png'), isNotNull);
          expect(
            String.fromCharCodes(
              files.findFile('xl/worksheets/sheet1.xml')!.content,
            ),
            contains('<v>-12.50</v>'),
          );
          expect(
            String.fromCharCodes(
              files.findFile('xl/worksheets/sheet4.xml')!.content,
            ),
            isNot(contains('<f>')),
          );
        }
        const dest = String.fromEnvironment('REPORT_DIR');
        if (dest.isNotEmpty) {
          await File('$dest/report.${kind.toLowerCase()}').writeAsBytes(bytes);
        }
      }
    },
  );
}
