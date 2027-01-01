import AuthenticationServices
import ExpoModulesCore

internal struct MakeAsk: Record {
  @Field var site: String = ""
  @Field var challenge: String = ""
  @Field var userId: String = ""
  @Field var userName: String = ""
  @Field var have: [String] = []
}

internal struct UseAsk: Record {
  @Field var site: String = ""
  @Field var challenge: String = ""
}

/// Face ID or Touch ID instead of a code. iOS keeps the passkey and shows its own sheet; this only
/// carries the question there and the answer back.
public class PasskeyModule: Module {
  private var asking: Asking?

  public func definition() -> ModuleDefinition {
    Name("Passkey")

    AsyncFunction("make") { (ask: MakeAsk, promise: Promise) in
      guard let challenge = Data(base64url: ask.challenge), let user = Data(base64url: ask.userId) else {
        promise.reject("ERR_PASSKEY", "That isn't a passkey question")
        return
      }
      let request = ASAuthorizationPlatformPublicKeyCredentialProvider(relyingPartyIdentifier: ask.site)
        .createCredentialRegistrationRequest(challenge: challenge, name: ask.userName, userID: user)
      request.userVerificationPreference = .required
      if #available(iOS 17.4, *) {
        request.excludedCredentials = ask.have.compactMap { Data(base64url: $0) }.map {
          ASAuthorizationPlatformPublicKeyCredentialDescriptor(credentialID: $0)
        }
      }
      self.perform(request, promise)
    }.runOnQueue(.main)

    AsyncFunction("use") { (ask: UseAsk, promise: Promise) in
      guard let challenge = Data(base64url: ask.challenge) else {
        promise.reject("ERR_PASSKEY", "That isn't a passkey question")
        return
      }
      let request = ASAuthorizationPlatformPublicKeyCredentialProvider(relyingPartyIdentifier: ask.site)
        .createCredentialAssertionRequest(challenge: challenge)
      request.userVerificationPreference = .required
      self.perform(request, promise)
    }.runOnQueue(.main)
  }

  private func perform(_ request: ASAuthorizationRequest, _ promise: Promise) {
    guard asking == nil else {
      promise.reject("ERR_PASSKEY", "A passkey sheet is already open")
      return
    }
    guard let window = appContext?.utilities?.currentViewController()?.view.window else {
      promise.reject("ERR_PASSKEY", "There's no window to show the sheet in")
      return
    }
    // the controller doesn't hold on to whoever it answers
    asking = Asking(request, over: window) { [weak self] result in
      self?.asking = nil
      switch result {
      case .success(let answer): promise.resolve(answer)
      case .failure(let error): promise.reject(Self.code(of: error), error.localizedDescription)
      }
    }
    asking?.start()
  }

  private static func code(of error: Error) -> String {
    guard let error = error as? ASAuthorizationError else { return "ERR_PASSKEY" }
    if error.code == .canceled { return "ERR_PASSKEY_CANCELED" }
    if #available(iOS 18.0, *), error.code == .matchedExcludedCredential { return "ERR_PASSKEY_HAVE_ONE" }
    return "ERR_PASSKEY"
  }
}

private final class Asking: NSObject, ASAuthorizationControllerDelegate, ASAuthorizationControllerPresentationContextProviding {
  private let controller: ASAuthorizationController
  private let window: UIWindow
  private let done: (Result<[String: String], Error>) -> Void

  init(_ request: ASAuthorizationRequest, over window: UIWindow, done: @escaping (Result<[String: String], Error>) -> Void) {
    controller = ASAuthorizationController(authorizationRequests: [request])
    self.window = window
    self.done = done
    super.init()
    controller.delegate = self
    controller.presentationContextProvider = self
  }

  func start() {
    controller.performRequests()
  }

  func presentationAnchor(for controller: ASAuthorizationController) -> ASPresentationAnchor {
    window
  }

  func authorizationController(controller: ASAuthorizationController, didCompleteWithAuthorization authorization: ASAuthorization) {
    switch authorization.credential {
    case let made as ASAuthorizationPlatformPublicKeyCredentialRegistration:
      done(.success([
        "id": made.credentialID.base64url,
        "clientDataJSON": made.rawClientDataJSON.base64url,
        "attestationObject": (made.rawAttestationObject ?? Data()).base64url
      ]))
    case let used as ASAuthorizationPlatformPublicKeyCredentialAssertion:
      done(.success([
        "id": used.credentialID.base64url,
        "clientDataJSON": used.rawClientDataJSON.base64url,
        "authenticatorData": used.rawAuthenticatorData.base64url,
        "signature": used.signature.base64url,
        "userHandle": used.userID.base64url
      ]))
    default:
      done(.failure(ASAuthorizationError(.unknown)))
    }
  }

  func authorizationController(controller: ASAuthorizationController, didCompleteWithError error: Error) {
    done(.failure(error))
  }
}

private extension Data {
  init?(base64url: String) {
    let plain = base64url.replacingOccurrences(of: "-", with: "+").replacingOccurrences(of: "_", with: "/")
    self.init(base64Encoded: plain.padding(toLength: (plain.count + 3) / 4 * 4, withPad: "=", startingAt: 0))
  }

  var base64url: String {
    base64EncodedString().replacingOccurrences(of: "+", with: "-").replacingOccurrences(of: "/", with: "_").replacingOccurrences(of: "=", with: "")
  }
}
