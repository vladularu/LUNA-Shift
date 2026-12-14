import ExpoModulesCore
import UIKit

private enum AppIconError: Error {
  case unknownIcon, unsupported, changeInProgress
}

private enum AppIcon: String, CaseIterable {
  case ls, moon, calendar

  var alternateName: String? {
    switch self {
    case .ls: return nil
    case .moon: return "LunaMoon"
    case .calendar: return "LunaCalendar"
    }
  }
}

public final class LunaAppIconModule: Module {
  @MainActor private static var changing = false

  public func definition() -> ModuleDefinition {
    Name("LunaAppIcon")

    AsyncFunction("supportsAlternateIcons") { () async -> Bool in
      await MainActor.run { UIApplication.shared.supportsAlternateIcons }
    }

    AsyncFunction("getCurrentIcon") { () async throws -> String in
      let name = await MainActor.run { UIApplication.shared.alternateIconName }
      guard let icon = AppIcon.allCases.first(where: { $0.alternateName == name }) else {
        throw AppIconError.unknownIcon
      }
      return icon.rawValue
    }

    AsyncFunction("setIcon") { (id: String) async throws -> Void in
      guard let icon = AppIcon(rawValue: id) else { throw AppIconError.unknownIcon }
      try await Self.select(icon)
    }
  }

  @MainActor
  private static func select(_ icon: AppIcon) async throws {
    let app = UIApplication.shared
    guard app.supportsAlternateIcons else { throw AppIconError.unsupported }
    guard !changing else { throw AppIconError.changeInProgress }
    guard app.alternateIconName != icon.alternateName else { return }

    changing = true
    defer { changing = false }
    try await app.setAlternateIconName(icon.alternateName)
  }
}
