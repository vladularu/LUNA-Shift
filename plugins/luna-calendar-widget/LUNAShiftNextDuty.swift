// LUNA_NATIVE_CALENDAR_RENDERER
import Foundation
import SwiftUI
import WidgetKit

struct LUNAShiftNextDuty: Widget {
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: "LUNAShiftNextDuty", provider: LUNANextDutyProvider()) { entry in
      LUNANextDutyView(entry: entry)
    }
    .configurationDisplayName(__LUNA_DISPLAY_NAME__)
    .description(__LUNA_DESCRIPTION__)
    .supportedFamilies([.accessoryCircular, .accessoryRectangular])
  }
}

private struct LUNANextDutyEntry: TimelineEntry, Decodable, Sendable {
  enum State: String, Decodable, Sendable {
    case ready, empty, setup, expired
  }

  struct Shift: Decodable, Sendable {
    let day: String
    let daysAway: Int
    let title: String
    let time: String
    let symbol: String
    let url: String
  }

  let timestamp: Int
  let state: State
  let shift: Shift?
  let through: String?

  var date: Date { Date(timeIntervalSince1970: Double(timestamp) / 1000) }
  var destination: URL? { URL(string: shift?.url ?? lunaDefaultURL) }

  static func setup(at date: Date) -> Self {
    Self(timestamp: Int(date.timeIntervalSince1970 * 1000), state: .setup, shift: nil, through: nil)
  }

  static func preview(at date: Date) -> Self {
    Self(
      timestamp: Int(date.timeIntervalSince1970 * 1000), state: .ready,
      shift: Shift(day: "Morgen", daysAway: 1, title: "Spätdienst", time: "13:18–21:00",
                   symbol: "sun.max", url: lunaDefaultURL),
      through: nil
    )
  }
}

private struct LUNANextDutyProvider: TimelineProvider {
  func placeholder(in context: Context) -> LUNANextDutyEntry {
    .preview(at: Date())
  }

  func getSnapshot(in context: Context, completion: @escaping @Sendable (LUNANextDutyEntry) -> Void) {
    let now = Date()
    if context.isPreview {
      completion(.preview(at: now))
    } else {
      completion(entries().last(where: { $0.date <= now }) ?? .setup(at: now))
    }
  }

  func getTimeline(in context: Context, completion: @escaping @Sendable (Timeline<LUNANextDutyEntry>) -> Void) {
    let now = Date()
    let saved = entries()
    let current = saved.last(where: { $0.date <= now }) ?? .setup(at: now)
    completion(Timeline(entries: [current] + saved.filter { $0.date > now }, policy: .never))
  }

  private func entries() -> [LUNANextDutyEntry] {
    guard let first = LUNACalendarStorage.timeline.first as? [String: Any],
          let props = first["props"] as? [String: Any],
          let saved = props["nextShiftTimeline"] as? [[String: Any]],
          let data = try? JSONSerialization.data(withJSONObject: saved),
          let decoded = try? JSONDecoder().decode([LUNANextDutyEntry].self, from: data) else { return [] }
    return decoded
  }
}

private struct LUNANextDutyView: View {
  @Environment(\.widgetFamily) private var family
  let entry: LUNANextDutyEntry

  var body: some View {
    if #available(iOS 17.0, *) {
      content.containerBackground(.clear, for: .widget)
    } else {
      content
    }
  }

  private var content: some View {
    Group {
      if let shift = entry.shift {
        if family == .accessoryCircular {
          ZStack {
            AccessoryWidgetBackground()
            VStack(spacing: 2) {
              Image(systemName: shift.symbol).font(.system(size: 15, weight: .semibold))
              Text(shift.daysAway == 0 ? "Heute" : "+\(shift.daysAway) T")
                .font(.system(size: 11, weight: .semibold))
                .monospacedDigit()
                .lineLimit(1)
                .minimumScaleFactor(0.8)
            }
          }
        } else {
          VStack(alignment: .leading, spacing: 2) {
            Text(shift.day.uppercased())
              .font(.system(size: 10, weight: .semibold))
              .foregroundStyle(.secondary)
            HStack(spacing: 6) {
              Image(systemName: shift.symbol).font(.system(size: 14, weight: .semibold))
              VStack(alignment: .leading, spacing: 0) {
                Text(shift.title).font(.system(size: 14, weight: .semibold))
                Text(shift.time).font(.system(size: 11, weight: .medium)).monospacedDigit()
              }
            }
          }
          .lineLimit(1)
          .minimumScaleFactor(0.8)
          .frame(maxWidth: .infinity, alignment: .leading)
        }
      } else {
        if family == .accessoryCircular {
          ZStack {
            AccessoryWidgetBackground()
            Image(systemName: "calendar").font(.system(size: 15, weight: .semibold))
          }
        } else {
          VStack(alignment: .leading, spacing: 2) {
            Text(emptyTitle).font(.system(size: 13, weight: .semibold))
            Text(emptyDetail).font(.system(size: 11)).foregroundStyle(.secondary)
          }
          .lineLimit(1)
          .minimumScaleFactor(0.8)
          .frame(maxWidth: .infinity, alignment: .leading)
        }
      }
    }
    .accessibilityElement(children: .ignore)
    .accessibilityLabel(Text(accessibilityText))
    .privacySensitive(entry.shift != nil)
    .widgetURL(entry.destination)
  }

  private var emptyTitle: String {
    entry.state == .empty ? "Kein Dienst geplant" : "Dienstplan öffnen"
  }

  private var emptyDetail: String {
    if let through = entry.through { return "Bis \(through)" }
    return entry.state == .expired ? "Zum Aktualisieren" : "LUNA Shift"
  }

  private var accessibilityText: String {
    if let shift = entry.shift { return "\(shift.day), \(shift.title), \(shift.time)" }
    return "\(emptyTitle). \(emptyDetail)"
  }
}
