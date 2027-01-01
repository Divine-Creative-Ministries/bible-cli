import ExpoModulesCore
import Security

/// The key to your study in the keychain, marked to go to your other iPhones and iPads through
/// iCloud Keychain. With iCloud Keychain off it stays on this one until it's turned on.
public class KeyBackupModule: Module {
  public func definition() -> ModuleDefinition {
    Name("KeyBackup")

    AsyncFunction("keep") { (name: String, key: String) -> Bool in
      let data = Data(key.utf8)
      var item = Self.item(name)
      var status = SecItemUpdate(item as CFDictionary, [kSecValueData: data] as CFDictionary)
      if status == errSecItemNotFound {
        item[kSecValueData] = data
        item[kSecAttrLabel] = "Bible CLI study key"
        // the kind that may travel, and that can be read while the app catches up in the background
        item[kSecAttrAccessible] = kSecAttrAccessibleAfterFirstUnlock
        status = SecItemAdd(item as CFDictionary, nil)
      }
      guard status == errSecSuccess else { throw KeychainException(status) }
      return true
    }

    AsyncFunction("find") { (name: String) -> String? in
      var item = Self.item(name)
      item[kSecReturnData] = true
      item[kSecMatchLimit] = kSecMatchLimitOne
      var found: CFTypeRef?
      let status = SecItemCopyMatching(item as CFDictionary, &found)
      if status == errSecItemNotFound { return nil }
      guard status == errSecSuccess else { throw KeychainException(status) }
      return (found as? Data).flatMap { String(data: $0, encoding: .utf8) }
    }

    AsyncFunction("forget") { (name: String) in
      let status = SecItemDelete(Self.item(name) as CFDictionary)
      guard status == errSecSuccess || status == errSecItemNotFound else { throw KeychainException(status) }
    }
  }

  private static func item(_ name: String) -> [CFString: Any] {
    [
      kSecClass: kSecClassGenericPassword,
      kSecAttrService: "org.biblecli.study-key",
      kSecAttrAccount: name,
      kSecAttrSynchronizable: true
    ]
  }
}

internal final class KeychainException: GenericException<OSStatus>, @unchecked Sendable {
  override var reason: String {
    SecCopyErrorMessageString(param, nil) as String? ?? "The keychain said no (\(param))"
  }
}
