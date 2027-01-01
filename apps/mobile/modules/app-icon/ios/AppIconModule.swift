import ExpoModulesCore
import UIKit

/// The icon on the home screen. A nil name is the one the app came with.
public class AppIconModule: Module {
  public func definition() -> ModuleDefinition {
    Name("AppIcon")

    AsyncFunction("current") { () -> String? in
      UIApplication.shared.alternateIconName
    }.runOnQueue(.main)

    AsyncFunction("choose") { (name: String?, promise: Promise) in
      guard UIApplication.shared.supportsAlternateIcons else {
        promise.reject("ERR_APP_ICON", "This device can't change the icon")
        return
      }
      UIApplication.shared.setAlternateIconName(name) { error in
        DispatchQueue.main.async {
          // iOS can change the icon and still report that its own message about it failed (the simulator always does)
          if error == nil || UIApplication.shared.alternateIconName == name {
            promise.resolve()
          } else {
            promise.reject("ERR_APP_ICON", error?.localizedDescription ?? "The icon didn't change")
          }
        }
      }
    }.runOnQueue(.main)
  }
}
