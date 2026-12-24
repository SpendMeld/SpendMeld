import 'dart:ui' as ui;

import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';
import 'package:qr/qr.dart';

import 'forms.dart';

class PaymentPainter extends CustomPainter {
  final QrImage grid;
  PaymentPainter(String uri)
    : grid = QrImage(
        QrCode.fromData(data: uri, errorCorrectLevel: QrErrorCorrectLevel.Q),
      );

  @override
  void paint(Canvas canvas, Size size) {
    final n = grid.moduleCount;
    final unit = size.shortestSide / (n + 8);
    final brush = Paint();
    canvas.save();
    canvas.drawRect(Offset.zero & size, brush..color = Colors.white);
    canvas.scale(unit);
    canvas.translate(4, 4);
    void square(int x, int y, double width, double radius, Color color) {
      final rect = Rect.fromLTWH(x.toDouble(), y.toDouble(), width, width);
      canvas.drawRRect(
        RRect.fromRectAndRadius(rect, Radius.circular(radius)),
        brush..color = color,
      );
    }

    for (var y = 0; y < n; y++) {
      for (var x = 0; x < n; x++) {
        if ((y < 7 && (x < 7 || x >= n - 7)) || (x < 7 && y >= n - 7)) continue;
        if (grid.isDark(y, x)) square(x, y, 1, .32, const Color(0xff19193d));
      }
    }
    for (final (x, y) in [(0, 0), (n - 7, 0), (0, n - 7)]) {
      square(x, y, 7, 1.3, const Color(0xff362d91));
      square(x + 1, y + 1, 5, .8, Colors.white);
      square(x + 2, y + 2, 3, .65, indigo);
    }
    canvas.restore();
  }

  Future<Uint8List> png() async {
    final count = grid.moduleCount + 8;
    final width = count * (1200 / count).ceil();
    final recorder = ui.PictureRecorder();
    paint(Canvas(recorder), Size.square(width.toDouble()));
    final picture = recorder.endRecording();
    try {
      final image = await picture.toImage(width, width);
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

  @override
  bool shouldRepaint(PaymentPainter old) => old.grid != grid;
}

class PaymentDialog extends StatefulWidget {
  final Uri payment;
  const PaymentDialog(this.payment, {super.key});
  @override
  State<PaymentDialog> createState() => _PaymentDialogState();
}

class _PaymentDialogState extends State<PaymentDialog> {
  late final painter = PaymentPainter(widget.payment.toString());
  static const files = MethodChannel('com.spendmeld.app/qr');
  bool busy = false;
  String status = '';
  Future<void> act(String label) async {
    if (busy) return;
    setState(() {
      busy = true;
      status = '';
    });
    var feedback = '';
    try {
      if (label.startsWith('Copy')) {
        await Clipboard.setData(
          ClipboardData(
            text: label == 'Copy link'
                ? widget.payment.toString()
                : widget.payment.queryParameters['pa']!,
          ),
        );
        feedback = 'Copied';
      } else {
        final bytes = await painter.png();
        if (!mounted) return;
        if (label == 'Download QR') {
          if (await files.invokeMethod<bool>('save', bytes) == true) {
            feedback = 'QR saved';
          }
        } else {
          await shareBytes(context, bytes, 'SpendMeld-UPI.png', 'image/png');
        }
      }
    } catch (_) {
      feedback = 'Could not complete this action. Please try again.';
    } finally {
      if (mounted) {
        setState(() {
          busy = false;
          status = feedback;
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final p = widget.payment.queryParameters;
    final theme = Theme.of(context);
    final screen = MediaQuery.sizeOf(context);
    final side = (screen.height * .36).clamp(176.0, 246.0);
    return Dialog(
      insetPadding: const EdgeInsets.all(16),
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(24)),
      child: ConstrainedBox(
        constraints: BoxConstraints(
          maxWidth: 400,
          maxHeight: screen.height * .92,
        ),
        child: SingleChildScrollView(
          padding: const EdgeInsets.all(20),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Text('Scan to pay', style: theme.textTheme.titleLarge),
              const SizedBox(height: 16),
              Semantics(
                label: 'UPI payment QR',
                image: true,
                child: SizedBox(
                  width: side,
                  child: AspectRatio(
                    aspectRatio: 1,
                    child: CustomPaint(painter: painter),
                  ),
                ),
              ),
              const SizedBox(height: 12),
              Text(
                p['pn']!,
                style: theme.textTheme.titleMedium,
                textAlign: TextAlign.center,
              ),
              SelectableText(p['pa']!, textAlign: TextAlign.center),
              if (p.containsKey('am'))
                Text('₹${p['am']}', style: theme.textTheme.headlineSmall),
              const Padding(
                padding: EdgeInsets.symmetric(vertical: 12),
                child: Text(
                  'Verify receipt in your bank app. Never enter a PIN to receive money.',
                  textAlign: TextAlign.center,
                ),
              ),
              Wrap(
                alignment: WrapAlignment.center,
                spacing: 8,
                runSpacing: 6,
                children: [
                  FilledButton(
                    onPressed: busy ? null : () => act('Download QR'),
                    child: const Text('Download QR'),
                  ),
                  for (final label in ['Share QR', 'Copy UPI ID', 'Copy link'])
                    OutlinedButton(
                      onPressed: busy ? null : () => act(label),
                      child: Text(label),
                    ),
                  TextButton(
                    onPressed: () => Navigator.pop(context),
                    child: const Text('Close'),
                  ),
                ],
              ),
              if (status.isNotEmpty)
                Semantics(liveRegion: true, child: Text(status)),
            ],
          ),
        ),
      ),
    );
  }
}
