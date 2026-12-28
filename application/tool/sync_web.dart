import 'dart:convert';
import 'dart:js_interop';

import 'package:spendmeld/sync/engine.dart';
import 'package:spendmeld/sync/relay.dart';

@JS('spendMeldSync')
external set _open(JSFunction open);

void main() {
  _open =
      ((
            JSString url,
            JSString key,
            JSString? saved,
            JSFunction save,
            JSFunction render,
          ) {
            final engine = GroupSync(
              url.toDart,
              SupabaseRelay(url.toDart, key.toDart),
              (value) async {
                final promise =
                    save.callAsFunction(null, value.toJS) as JSPromise<JSAny?>;
                await promise.toDart;
              },
              (view) => render.callAsFunction(null, jsonEncode(view).toJS),
              saved?.toDart,
            );
            engine.start();
            return ((JSString input) {
              Future<JSString> run() async {
                try {
                  final op = jsonDecode(input.toDart);
                  if (op['op'] == 'close') {
                    engine.close();
                  } else {
                    await engine.run(op);
                  }
                  return ''.toJS;
                } on FormatException catch (e) {
                  return (e.source == null
                          ? e.message
                          : 'Check the invitation and project.')
                      .toJS;
                } catch (_) {
                  return 'Unable to complete this change. Check access and sync before retrying.'
                      .toJS;
                }
              }

              return run().toJS;
            }).toJS;
          })
          .toJS;
}
