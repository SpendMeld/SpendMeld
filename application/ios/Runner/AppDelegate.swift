import Flutter
import UIKit

@main
@objc class AppDelegate: FlutterAppDelegate, FlutterImplicitEngineDelegate {
  override func application(
    _ application: UIApplication,
    didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?
  ) -> Bool {
    return super.application(application, didFinishLaunchingWithOptions: launchOptions)
  }

  func didInitializeImplicitFlutterEngine(_ engineBridge: FlutterImplicitEngineBridge) {
    GeneratedPluginRegistrant.register(with: engineBridge.pluginRegistry)
    guard let registrar = engineBridge.pluginRegistry.registrar(forPlugin: "SpendMeldQr") else { return }
    let exporter = QrExporter()
    FlutterMethodChannel(name: "com.spendmeld.app/qr", binaryMessenger: registrar.messenger())
      .setMethodCallHandler { call, result in exporter.handle(call, result) }
  }
}

private final class QrExporter: NSObject, UIDocumentPickerDelegate {
  private var pending: FlutterResult?
  private var directory: URL?

  func handle(_ call: FlutterMethodCall, _ result: @escaping FlutterResult) {
    guard call.method == "save" else { result(FlutterMethodNotImplemented); return }
    guard pending == nil, let bytes = call.arguments as? FlutterStandardTypedData,
          let scene = UIApplication.shared.connectedScenes
            .first(where: { $0.activationState == .foregroundActive }) as? UIWindowScene,
          let root = scene.windows.first(where: { $0.isKeyWindow })?.rootViewController,
          root.presentedViewController == nil else {
      result(FlutterError(code: "busy", message: "Cannot open Files", details: nil))
      return
    }
    pending = result
    let dir = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
    directory = dir
    do {
      try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
      let url = dir.appendingPathComponent("SpendMeld-UPI.png")
      try bytes.data.write(to: url, options: [.atomic, .completeFileProtection])
      let picker = UIDocumentPickerViewController(forExporting: [url], asCopy: true)
      picker.delegate = self
      root.present(picker, animated: true)
    } catch {
      finish(FlutterError(code: "write", message: "Cannot save image", details: nil))
    }
  }

  func documentPickerWasCancelled(_ controller: UIDocumentPickerViewController) { finish(false) }
  func documentPicker(_ controller: UIDocumentPickerViewController, didPickDocumentsAt urls: [URL]) {
    finish(!urls.isEmpty)
  }

  private func finish(_ value: Any) {
    if let directory = directory { try? FileManager.default.removeItem(at: directory) }
    directory = nil
    pending?(value)
    pending = nil
  }
}
