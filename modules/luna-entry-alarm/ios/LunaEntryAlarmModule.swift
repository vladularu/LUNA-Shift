import ExpoModulesCore
import Foundation
#if canImport(AlarmKit) && os(iOS)
import AlarmKit
import SwiftUI

@available(iOS 26.0, *)
private struct EntryAlarmMetadata: AlarmMetadata {}
#endif

private enum EntryAlarmError: Error {
  case unavailable
  case invalidIdentifier
}

public class LunaEntryAlarmModule: Module {
  public func definition() -> ModuleDefinition {
    Name("LunaEntryAlarm")

    Function("isAvailable") { () -> Bool in
      #if canImport(AlarmKit) && os(iOS)
      if #available(iOS 26.0, *) { return true }
      #endif
      return false
    }

    AsyncFunction("authorize") { () async throws -> Bool in
      #if canImport(AlarmKit) && os(iOS)
      if #available(iOS 26.0, *) {
        let manager = AlarmManager.shared
        if manager.authorizationState == .notDetermined {
          return try await manager.requestAuthorization() == .authorized
        }
        return manager.authorizationState == .authorized
      }
      #endif
      return false
    }

    AsyncFunction("schedule") { (epochMilliseconds: Double) async throws -> String in
      return try await self.scheduleAlarm(epochMilliseconds, title: "Dein Termin beginnt jetzt")
    }

    AsyncFunction("scheduleConfigured") { (epochMilliseconds: Double, title: String) async throws -> String in
      return try await self.scheduleAlarm(epochMilliseconds, title: title)
    }

    AsyncFunction("cancel") { (identifier: String) throws in
      #if canImport(AlarmKit) && os(iOS)
      if #available(iOS 26.0, *) {
        guard let id = UUID(uuidString: identifier) else { throw EntryAlarmError.invalidIdentifier }
        let manager = AlarmManager.shared
        // A fired or dismissed alarm may already have disappeared.
        if try manager.alarms.contains(where: { $0.id == id }) {
          try manager.cancel(id: id)
        }
      }
      #endif
    }
  }

  private func scheduleAlarm(_ epochMilliseconds: Double, title: String) async throws -> String {
    #if canImport(AlarmKit) && os(iOS)
    if #available(iOS 26.0, *) {
      let id = UUID()
      let stop = AlarmButton(text: "Stopp", textColor: .white, systemImageName: "stop.fill")
      let alert = AlarmPresentation.Alert(title: LocalizedStringResource(stringLiteral: title), stopButton: stop)
      let attributes = AlarmAttributes(
        presentation: AlarmPresentation(alert: alert),
        metadata: EntryAlarmMetadata(),
        tintColor: .blue
      )
      let date = Date(timeIntervalSince1970: epochMilliseconds / 1000)
      let configuration = AlarmManager.AlarmConfiguration.alarm(
        schedule: .fixed(date),
        attributes: attributes
      )
      _ = try await AlarmManager.shared.schedule(id: id, configuration: configuration)
      return id.uuidString
    }
    #endif
    throw EntryAlarmError.unavailable
  }
}
