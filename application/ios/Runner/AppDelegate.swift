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
    FlutterMethodChannel(name: "com.spendmeld.app/locker", binaryMessenger: registrar.messenger())
      .setMethodCallHandler { call, result in
        guard call.method == "protect", let name = call.arguments as? String,
              name.range(of: #"^cards-[a-f0-9]{64}\.bin\.tmp$"#, options: .regularExpression) != nil,
              let root = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask).first
        else { result(FlutterMethodNotImplemented); return }
        do {
          var file = root.appendingPathComponent(name)
          var flags = URLResourceValues()
          flags.isExcludedFromBackup = true
          try file.setResourceValues(flags)
          try FileManager.default.setAttributes([.protectionKey: FileProtectionType.complete],
                                                ofItemAtPath: file.path)
          result(nil)
        } catch {
          result(FlutterError(code: "protect", message: "Cannot protect locker", details: nil))
        }
      }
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
