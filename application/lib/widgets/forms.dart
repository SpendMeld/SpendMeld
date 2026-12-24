import 'dart:io';
import 'dart:typed_data';

import 'package:material_ui/material_ui.dart';
import 'package:share_plus/share_plus.dart';

import '../data/money.dart';

const indigo = Color(0xff5044cc);
const mint = Color(0xff85f4d4);

void message(BuildContext context, String text) {
  if (context.mounted) {
    ScaffoldMessenger.of(context)
      ..clearSnackBars()
      ..showSnackBar(SnackBar(content: Text(text)));
  }
}

String problem(Object e) => e is FormatException
    ? e.message
    : e is FileSystemException
    ? 'Storage unavailable. Check free space and permissions.'
    : 'Could not complete the action. Check your connection and recent activity before retrying.';

Future<void> shareBytes(
  BuildContext context,
  Uint8List bytes,
  String filename,
  String mime,
) async {
  final box = context.findRenderObject() as RenderBox;
  await SharePlus.instance.share(
    ShareParams(
      files: [XFile.fromData(bytes, mimeType: mime)],
      fileNameOverrides: [filename],
      sharePositionOrigin: box.localToGlobal(Offset.zero) & box.size,
    ),
  );
}

class Field {
  final String name, label, value;
  final List<String>? choices;
  final List<String>? labels;
  final bool secret, optional, numeric, date;
  final int max;
  const Field(
    this.name,
    this.label, {
    this.value = '',
    this.choices,
    this.labels,
    this.secret = false,
    this.optional = false,
    this.numeric = false,
    this.date = false,
    this.max = 90,
  });
}

Future<Map<String, String>?> ask(
  BuildContext context,
  String title,
  List<Field> fields, {
  String submit = 'Save',
  String? hint,
}) {
  return showDialog<Map<String, String>>(
    context: context,
    builder: (context) => _Fields(title, fields, submit, hint),
  );
}

class _Fields extends StatefulWidget {
  final String title, submit;
  final String? hint;
  final List<Field> fields;
  const _Fields(this.title, this.fields, this.submit, this.hint);
  @override
  State<_Fields> createState() => _FieldsState();
}

class _FieldsState extends State<_Fields> {
  final visible = <String>{};
  final form = GlobalKey<FormState>();
  late final data = {for (final f in widget.fields) f.name: f.value};
  @override
  Widget build(BuildContext context) => AlertDialog(
    icon: widget.fields.any((f) => f.secret)
        ? const CircleAvatar(
            backgroundColor: indigo,
            foregroundColor: mint,
            child: Icon(Icons.lock_outline),
          )
        : null,
    title: Text(widget.title),
    content: SingleChildScrollView(
      child: Form(
        key: form,
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            if (widget.hint != null) Text(widget.hint!),
            for (final f in widget.fields)
              Padding(
                padding: const EdgeInsets.only(top: 14),
                child: f.choices != null
                    ? DropdownButtonFormField<String>(
                        isExpanded: true,
                        decoration: InputDecoration(labelText: f.label),
                        initialValue: f.value,
                        items: [
                          for (final (i, v) in f.choices!.indexed)
                            DropdownMenuItem(
                              value: v,
                              child: Text(
                                f.labels?[i] ?? v,
                                overflow: TextOverflow.ellipsis,
                              ),
                            ),
                        ],
                        onChanged: (v) => data[f.name] = v!,
                      )
                    : f.date
                    ? OutlinedButton.icon(
                        icon: const Icon(Icons.event),
                        label: Text(data[f.name]!),
                        onPressed: () async {
                          final d = await showDatePicker(
                            context: context,
                            initialDate: DateTime.parse(data[f.name]!),
                            firstDate: DateTime(1900),
                            lastDate: DateTime(2200, 12, 31),
                          );
                          if (mounted && d != null) {
                            setState(() => data[f.name] = day(d));
                          }
                        },
                      )
                    : TextFormField(
                        initialValue: f.value,
                        obscureText: f.secret && !visible.contains(f.name),
                        enableIMEPersonalizedLearning: !f.secret,
                        autocorrect: false,
                        enableSuggestions: !f.secret,
                        maxLength: f.max,
                        keyboardType: f.numeric
                            ? const TextInputType.numberWithOptions(
                                decimal: true,
                                signed: true,
                              )
                            : null,
                        decoration: InputDecoration(
                          labelText: f.label,
                          counterText: '',
                          suffixIcon: f.secret
                              ? IconButton(
                                  tooltip: visible.contains(f.name)
                                      ? 'Hide'
                                      : 'Show',
                                  onPressed: () => setState(() {
                                    if (!visible.add(f.name)) {
                                      visible.remove(f.name);
                                    }
                                  }),
                                  icon: Icon(
                                    visible.contains(f.name)
                                        ? Icons.visibility_off_outlined
                                        : Icons.visibility_outlined,
                                  ),
                                )
                              : null,
                        ),
                        validator: (v) {
                          if (!f.optional && (v ?? '').trim().isEmpty) {
                            return 'Required';
                          }
                          if (f.secret &&
                              f.name == 'repeat' &&
                              (data.containsKey('password') &&
                                  data['password'] != v)) {
                            return 'Passphrases do not match';
                          }
                          if (f.name == 'password' &&
                              data.containsKey('repeat') &&
                              (v ?? '').trim().length < 12) {
                            return 'Use at least 12 characters';
                          }
                          return null;
                        },
                        onChanged: (v) =>
                            data[f.name] = f.secret ? v : v.trim(),
                      ),
              ),
          ],
        ),
      ),
    ),
    actions: [
      TextButton(
        onPressed: () => Navigator.pop(context),
        child: const Text('Cancel'),
      ),
      FilledButton(
        onPressed: () {
          if (form.currentState!.validate()) Navigator.pop(context, data);
        },
        child: Text(widget.submit),
      ),
    ],
  );
}

Widget heading(String text) => Padding(
  padding: const EdgeInsets.only(top: 20, bottom: 10),
  child: Text(
    text,
    style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w700),
  ),
);
Widget tile(
  IconData icon,
  String title,
  String subtitle,
  VoidCallback? tap, {
  Widget? trailing,
}) => Card(
  child: ListTile(
    leading: Icon(icon),
    title: Text(title),
    subtitle: subtitle.isEmpty ? null : Text(subtitle),
    trailing:
        trailing ?? (tap == null ? null : const Icon(Icons.chevron_right)),
    onTap: tap,
  ),
);

Future<void> shareInvite(BuildContext context, String text) async {
  try {
    final box = context.findRenderObject() as RenderBox;
    await SharePlus.instance.share(
      ShareParams(
        text: text,
        sharePositionOrigin: box.localToGlobal(Offset.zero) & box.size,
      ),
    );
  } catch (_) {
    if (context.mounted) {
      message(context, 'Sharing unavailable. Select and copy the invitation.');
    }
  }
}
