import 'dart:ui' as ui;

import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';
import 'package:pdf/widgets.dart' as pw;
import 'package:pdf/pdf.dart';

import 'forms.dart';

Map<String, String> bankDetails(Map<String, String> data) {
  final number = data['number']!.replaceAll(' ', '');
  final code = data['ifsc']!.toUpperCase();
  if (!RegExp(r'^[0-9]{6,24}$').hasMatch(number) ||
      number != data['confirm']!.replaceAll(' ', '')) {
    throw const FormatException('Check both account numbers. Use 6–24 digits.');
  }
  if (!RegExp(r'^[A-Z]{4}0[A-Z0-9]{6}$').hasMatch(code)) {
    throw const FormatException(
      'Enter an 11-character IFSC with zero in position five.',
    );
  }
  return {
    'Account holder': data['holder']!,
    'Bank': data['bank']!,
    'Account number': number,
    'IFSC': code,
    'Account type': data['type']!,
  };
}

Future<Uint8List> transferPdf(Uint8List png) async {
  final pdf = pw.Document();
  final image = pw.MemoryImage(png);
  pdf.addPage(
    pw.Page(
      pageFormat: const PdfPageFormat(480, 540),
      margin: pw.EdgeInsets.zero,
      build: (_) => pw.Image(image, fit: pw.BoxFit.contain),
    ),
  );
  return pdf.save();
}

Future<Uint8List> transferPng(Map<String, String> details) async {
  final recorder = ui.PictureRecorder();
  final canvas = Canvas(recorder);
  canvas.drawPaint(Paint()..color = const Color(0xfff6f6fc));
  canvas.drawRect(
    const Rect.fromLTWH(0, 0, 1440, 288),
    Paint()..color = indigo,
  );
  void line(String text, double top, double size, Color color) {
    final painter = TextPainter(
      text: TextSpan(
        text: text,
        style: TextStyle(
          fontSize: size,
          color: color,
          fontWeight: FontWeight.w600,
        ),
      ),
      textDirection: TextDirection.ltr,
    )..layout();
    canvas.save();
    canvas.translate(92, top);
    if (painter.width > 1256) canvas.scale(1256 / painter.width);
    painter.paint(canvas, Offset.zero);
    canvas.restore();
    painter.dispose();
  }

  line('SpendMeld', 54, 48, mint);
  line('Bank transfer', 130, 84, Colors.white);
  double y = 354;
  for (final row in details.entries) {
    line(row.key.toUpperCase(), y, 36, indigo);
    line(row.value, y + 62, 65, const Color(0xff19193d));
    y += 222;
  }
  line(
    'Confirm the recipient before transferring money.',
    1490,
    39,
    const Color(0xff43425c),
  );
  final picture = recorder.endRecording();
  try {
    final image = await picture.toImage(1440, 1620);
    try {
      final data = await image.toByteData(format: ui.ImageByteFormat.png);
      return data!.buffer.asUint8List(data.offsetInBytes, data.lengthInBytes);
    } finally {
      image.dispose();
    }
  } finally {
    picture.dispose();
  }
}
