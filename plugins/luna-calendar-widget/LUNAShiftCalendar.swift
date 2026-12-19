// LUNA_NATIVE_CALENDAR_RENDERER
// Draw the privacy-safe local snapshot directly; never evaluate app JavaScript.
import Foundation
import SwiftUI
import UIKit
import WidgetKit

private let lunaWidgetKind = "LUNAShiftCalendar"
let lunaDefaultURL = __LUNA_DEFAULT_URL__

private enum LUNAWidgetLayout {
  static func horizontalInset(compactMonth: Bool) -> CGFloat { compactMonth ? 8 : 12 }
  static func verticalInset(compactMonth: Bool) -> CGFloat { compactMonth ? 6 : 10 }
  static let dayFont: CGFloat = 14
  static let dayWidth: CGFloat = 28
  static let dayHeight: CGFloat = 20
  static let weekdayHeight: CGFloat = 11
  static let dateGap: CGFloat = 4
  static let dayRadius: CGFloat = 7
  static let chipFont: Double = 11
}

struct LUNAShiftCalendar: Widget {
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: lunaWidgetKind, provider: LUNACalendarProvider()) { entry in
      LUNACalendarEntryView(entry: entry)
    }
    .configurationDisplayName(__LUNA_DISPLAY_NAME__)
    .description(__LUNA_DESCRIPTION__)
    .supportedFamilies([.systemSmall, .systemMedium, .systemLarge])
  }
}

struct LUNAWidgetPalette: Decodable, Sendable {
  let background, surface, text, muted, today, onToday: String
  let separator: String?
  let weekday, weekend: String?
  static func fallback(dark: Bool) -> Self {
    dark
      ? Self(background: "#09090B", surface: "#27272A", text: "#FAFAFA", muted: "#A1A1AA", today: "#FAFAFA", onToday: "#18181B", separator: nil, weekday: nil, weekend: nil)
      : Self(background: "#F4F4F5", surface: "#F4F4F5", text: "#18181B", muted: "#71717A", today: "#18181B", onToday: "#FAFAFA", separator: nil, weekday: nil, weekend: nil)
  }
}

struct LUNAChipPalette: Decodable, Sendable {
  let main, detail, onMain, onDetail: String
}

struct LUNAChipStyle: Decodable, Sendable {
  let radius, rowHeight, fontSize: Double
  let textColor: String
  static let fallback = Self(radius: 2, rowHeight: 17, fontSize: 12, textColor: "#FFFFFF")
}

struct LUNAWidgetShift: Decodable, Sendable {
  let id: String?
  var stableID: String { id ?? "\(title)_\(start)_\(end)_\(color)" }
  let label, title, start, end, color, textColor: String
  let nextDay: Bool
  // Optional fields keep the already-published Build-38 timeline readable.
  let displayLabel, symbol, detail: String?
  let symbolId, symbolText, symbolColor: String?
  let sickOutage: Bool?
  let plannedTitle: String?
  let ownerName, ownerColor: String?
  let light, dark: LUNAChipPalette?
}

struct LUNAWidgetDay: Decodable, Identifiable, Sendable {
  let date, weekday, shortDate, url: String
  let shifts: [LUNAWidgetShift]
  let weekdayIndex: Int?
  let appointments: [LUNAWidgetAppointment]?
  let dayLabel: String?
  let tint: LUNAWidgetTint?
  // Earlier snapshots contain only the user's shifts or one shared fallback.
  let companion: LUNAWidgetShift?
  let hiddenSharedCount: Int?
  let hiddenSharedColors: [String]?

  var visibleShifts: [LUNAWidgetShift] {
    guard let companion, let first = shifts.first else { return shifts }
    return [first, companion] + Array(shifts.dropFirst())
  }
  var overflow: Int {
    max(0, visibleShifts.count + (appointments?.count ?? 0) - 2) + (hiddenSharedCount ?? 0)
  }
  var id: String { date }
  var dayNumber: String { Int(date.suffix(2)).map { String($0) } ?? shortDate }
}

struct LUNAWidgetAppointment: Decodable, Sendable {
  let id, title, start, end: String
  let nextDay: Bool
  let ownerName, ownerColor: String?
}

struct LUNAWidgetTint: Decodable, Sendable {
  let light, dark: String
}

struct LUNAWidgetData: Decodable, Sendable {
  let days: [LUNAWidgetDay]
  let weekDays, monthDays: [LUNAWidgetDay]?
  let todayDate, month, monthTitle: String?
  let state, url: String
  let light, dark: LUNAWidgetPalette
  let themeMode, backgroundFileName: String?
  let backgroundOpacity: Double?
  let chipStyle: LUNAChipStyle?
  let pastelColors, symbolMode: Bool?

  static let empty = Self(days: [], weekDays: nil, monthDays: nil, todayDate: nil, month: nil, monthTitle: nil, state: "setup", url: lunaDefaultURL,
                          light: .fallback(dark: false), dark: .fallback(dark: true),
                          themeMode: nil, backgroundFileName: nil, backgroundOpacity: nil, chipStyle: nil, pastelColors: nil, symbolMode: nil)
  var destination: URL { URL(string: url) ?? URL(string: lunaDefaultURL)! }
  func usesDark(systemDark: Bool) -> Bool {
    themeMode == "dark" || (themeMode != "light" && systemDark)
  }
}

struct LUNACalendarEntry: TimelineEntry, Sendable {
  let date: Date
  let data: LUNAWidgetData
  let imageData: Data?
}

struct LUNACalendarProvider: TimelineProvider {
  func placeholder(in context: Context) -> LUNACalendarEntry {
    LUNACalendarEntry(date: Date(), data: .empty, imageData: nil)
  }
  func getSnapshot(in context: Context, completion: @escaping @Sendable (LUNACalendarEntry) -> Void) {
    let now = Date()
    let current = entries().last(where: { $0.date <= now })
    completion(current ?? LUNACalendarEntry(date: now, data: .empty, imageData: nil))
  }
  func getTimeline(in context: Context, completion: @escaping @Sendable (Timeline<LUNACalendarEntry>) -> Void) {
    let saved = entries()
    let timeline = saved.isEmpty ? [LUNACalendarEntry(date: Date(), data: .empty, imageData: nil)] : saved
    completion(Timeline(entries: timeline, policy: .atEnd))
  }
  private func entries() -> [LUNACalendarEntry] {
    guard let identifier = LUNACalendarStorage.groupIdentifier else { return [] }
    let saved = LUNACalendarStorage.timeline
    var images: [String: Data] = [:]
    return saved.compactMap { value -> LUNACalendarEntry? in
      guard let entry = value as? [String: Any],
            let timestamp = entry["timestamp"] as? NSNumber,
            timestamp.doubleValue.isFinite,
            let props = entry["props"] as? [String: Any],
            JSONSerialization.isValidJSONObject(props),
            let json = try? JSONSerialization.data(withJSONObject: props),
            let data = try? JSONDecoder().decode(LUNAWidgetData.self, from: json) else { return nil }
      var imageData: Data?
      if let name = data.backgroundFileName {
        if let cached = images[name] { imageData = cached }
        else if let loaded = photo(name: name, group: identifier) {
          images[name] = loaded
          imageData = loaded
        }
      }
      return LUNACalendarEntry(date: Date(timeIntervalSince1970: timestamp.doubleValue / 1000), data: data, imageData: imageData)
    }.sorted { $0.date < $1.date }
  }
  private func photo(name: String, group: String) -> Data? {
    guard name.range(of: "^luna-widget-calendar-[a-z0-9-]+\\.jpg$", options: .regularExpression) != nil,
          let root = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: group) else { return nil }
    let file = root.appendingPathComponent("ExpoWidgets", isDirectory: true).appendingPathComponent(name)
    guard let attributes = try? FileManager.default.attributesOfItem(atPath: file.path),
          let size = attributes[.size] as? NSNumber, size.intValue > 0, size.intValue <= 8 * 1024 * 1024 else { return nil }
    return try? Data(contentsOf: file, options: .mappedIfSafe)
  }
}

enum LUNACalendarStorage {
  static var groupIdentifier: String? {
    Bundle.main.object(forInfoDictionaryKey: "ExpoWidgetsAppGroupIdentifier") as? String
  }

  static var timeline: [Any] {
    guard let identifier = groupIdentifier, let defaults = UserDefaults(suiteName: identifier) else { return [] }
    return defaults.array(forKey: "__expo_widgets_\(lunaWidgetKind)_timeline") ?? []
  }
}

struct LUNACalendarEntryView: View {
  @Environment(\.colorScheme) private var colorScheme
  let entry: LUNACalendarEntry
  var month = false
  var body: some View {
    if #available(iOS 17.0, *) {
      LUNAModernCalendarView(entry: entry, month: month)
    } else {
      let dark = entry.data.usesDark(systemDark: colorScheme == .dark)
      let palette = dark ? entry.data.dark : entry.data.light
      let compactMonth = month && entry.data.symbolMode == true
      LUNACalendarContent(data: entry.data, palette: palette, dark: dark, tinted: false, month: month)
        .padding(.horizontal, LUNAWidgetLayout.horizontalInset(compactMonth: compactMonth))
        .padding(.vertical, LUNAWidgetLayout.verticalInset(compactMonth: compactMonth))
        .background(LUNAWidgetBackground(entry: entry, palette: palette, tinted: false))
        .widgetURL(entry.data.destination)
    }
  }
}

@available(iOS 17.0, *)
struct LUNAModernCalendarView: View {
  @Environment(\.colorScheme) private var colorScheme
  @Environment(\.widgetContentMargins) private var contentMargins
  @Environment(\.widgetRenderingMode) private var renderingMode
  let entry: LUNACalendarEntry
  var month = false
  // WidgetKit applies its system margins before the calendar's insets.
  private var insetAdjustment: EdgeInsets {
    let compactMonth = month && entry.data.symbolMode == true
    let horizontal = LUNAWidgetLayout.horizontalInset(compactMonth: compactMonth)
    let vertical = LUNAWidgetLayout.verticalInset(compactMonth: compactMonth)
    return EdgeInsets(
      top: vertical - contentMargins.top,
      leading: horizontal - contentMargins.leading,
      bottom: vertical - contentMargins.bottom,
      trailing: horizontal - contentMargins.trailing)
  }
  var body: some View {
    let dark = entry.data.usesDark(systemDark: colorScheme == .dark)
    let palette = dark ? entry.data.dark : entry.data.light
    let tinted = renderingMode != .fullColor
    LUNACalendarContent(data: entry.data, palette: palette, dark: dark, tinted: tinted, month: month)
      .padding(insetAdjustment)
      .containerBackground(for: .widget) { LUNAWidgetBackground(entry: entry, palette: palette, tinted: tinted) }
      .widgetURL(entry.data.destination)
  }
}

struct LUNAWidgetBackground: View {
  let palette: LUNAWidgetPalette
  let opacity: Double
  let image: Image?
  init(entry: LUNACalendarEntry, palette: LUNAWidgetPalette, tinted: Bool) {
    self.palette = palette
    self.opacity = min(1, max(0, entry.data.backgroundOpacity ?? 0.75))
    self.image = tinted ? nil : entry.imageData.flatMap { UIImage(data: $0) }.map { Image(uiImage: $0) }
  }
  var body: some View {
    GeometryReader { geometry in
      Color.lunaHex(palette.background)
      if let image {
        image.resizable().scaledToFill()
          .frame(width: geometry.size.width, height: geometry.size.height)
          .clipped()
          .overlay(Color.lunaHex(palette.background).opacity(opacity))
      }
    }
  }
}

private struct LUNAWidgetRow: Identifiable {
  let days: [LUNAWidgetDay]
  var id: String { days.first?.date ?? "empty" }
}

// One pair of slots per week. Empty cells share the same date and service baselines.
private struct LUNAWeekLayout {
  let dateHeight, dateGap, spacing, first, second: CGFloat

  init(days: [LUNAWidgetDay], height: CGFloat, symbols: Bool) {
    var preferred: [CGFloat] = [0, 0]
    for day in days {
      let shifts = day.visibleShifts
      for index in 0..<2 {
        if index < shifts.count {
          let shift = shifts[index]
          let detailed = shift.displayLabel == nil || shift.detail?.isEmpty == false
          let desired: CGFloat = symbols ? 24 : (detailed ? 26 : 17)
          preferred[index] = max(preferred[index], desired)
        } else if index - shifts.count < (day.appointments?.count ?? 0) {
          preferred[index] = max(preferred[index], 13)
        }
      }
    }
    let dense = height < 73 && preferred[1] > 0
    dateHeight = dense ? min(17, floor(height * 0.26)) : LUNAWidgetLayout.dayHeight
    dateGap = days.contains { $0.overflow > 0 } ? 5 : (dense ? 2 : LUNAWidgetLayout.dateGap)
    spacing = preferred[1] > 0 ? 2 : 0
    let available = max(0, height - dateHeight - dateGap - spacing - 2)
    let scale = min(1, available / max(1, preferred[0] + preferred[1]))
    first = floor(preferred[0] * scale)
    second = floor(preferred[1] * scale)
  }
}

struct LUNACalendarContent: View {
  @Environment(\.widgetFamily) private var family
  let data: LUNAWidgetData
  let palette: LUNAWidgetPalette
  let dark, tinted, month: Bool
  private var small: Bool { family == .systemSmall }
  private var symbolMode: Bool { data.symbolMode == true }
  private var columns: Int { small && !month ? 3 : 7 }
  private var rowCount: Int { month ? max(1, (data.monthDays?.count ?? 35) / 7) : family == .systemLarge ? 4 : 2 }
  private var days: [LUNAWidgetDay] {
    month ? data.monthDays ?? [] : small ? Array(data.days.prefix(6)) : Array((data.weekDays ?? data.days).prefix(family == .systemLarge ? 28 : 14))
  }
  private var primary: Color { tinted ? .primary : .lunaHex(palette.text) }
  private var muted: Color { tinted ? .secondary : .lunaHex(palette.muted) }
  private var weekdayColor: Color { tinted ? .secondary : .lunaHex(palette.weekday ?? palette.muted) }
  private var weekendSurface: Color {
    if tinted { return Color.secondary.opacity(0.08) }
    if let weekend = palette.weekend { return .lunaHex(weekend) }
    return Color.lunaHex(palette.surface).opacity(0.18)
  }
  private var todayDate: String { data.todayDate ?? data.days.first?.date ?? "" }
  private var rows: [[LUNAWidgetDay]] {
    stride(from: 0, to: days.count, by: columns).map { Array(days[$0..<min($0 + columns, days.count)]) }
  }

  var body: some View {
    if data.state == "ready" && !days.isEmpty {
      GeometryReader { geometry in
        let titleHeight: CGFloat = month ? (symbolMode ? 14 : 18) : 0
        let weekdayHeight = columns == 7 ? LUNAWidgetLayout.weekdayHeight : 0
        let columnWidth = (geometry.size.width - 2 * CGFloat(columns - 1)) / CGFloat(columns)
        let height = max(1, (geometry.size.height - titleHeight - weekdayHeight) / CGFloat(rowCount))
        VStack(alignment: .leading, spacing: 0) {
          if month {
            Text(data.monthTitle ?? "Dieser Monat").font(.system(size: symbolMode ? 12 : LUNAWidgetLayout.dayFont, weight: .semibold))
              .foregroundStyle(primary).lineLimit(1).minimumScaleFactor(0.8).frame(height: titleHeight, alignment: .topLeading)
          }
          if columns == 7 { weekdayHeader }
          ForEach(rows.map { LUNAWidgetRow(days: $0) }) { item in
            let row = item.days
            let layout = LUNAWeekLayout(days: row, height: height, symbols: symbolMode)
            HStack(alignment: .top, spacing: 2) {
              ForEach(row) { day in
                if month { monthCell(day, width: columnWidth, height: height) }
                else {
                  Link(destination: URL(string: day.url) ?? data.destination) {
                    serviceCell(day, layout: layout)
                      .frame(width: columnWidth, height: height)
                  }.buttonStyle(.plain)
                }
              }
            }.frame(height: height, alignment: .top)
              .overlay(alignment: .bottom) {
                if row.last?.id != days.last?.id {
                  Rectangle().fill(tinted ? Color.secondary.opacity(0.15) : Color.lunaHex(palette.separator ?? palette.surface))
                    .frame(height: 0.5).accessibilityHidden(true)
                }
              }
          }
        }.frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
      }
    } else {
      VStack(spacing: 8) {
        Text("LUNA Shift").font(.headline)
        Text(data.state == "expired" ? "Kalender aktualisieren" : "Dein Dienstplan auf einen Blick")
          .font(.subheadline).multilineTextAlignment(.center)
      }.foregroundStyle(primary).frame(maxWidth: .infinity, maxHeight: .infinity)
    }
  }

  private var weekdayHeader: some View {
    let labels = ["M", "D", "M", "D", "F", "S", "S"]
    return HStack(spacing: 2) {
      ForEach(labels.indices, id: \.self) { index in
        Text(labels[index]).font(.system(size: 9))
          .foregroundStyle(weekdayColor)
          .frame(maxWidth: .infinity, minHeight: LUNAWidgetLayout.weekdayHeight)
          .background(index >= 5 ? weekendSurface : .clear)
      }
    }.accessibilityHidden(true)
  }

  private func dayNumber(_ day: LUNAWidgetDay, height: CGFloat) -> some View {
    let today = day.date == todayDate
    let outside = month && String(day.date.prefix(7)) != data.month
    let fontSize = month ? min(10, height - 0.5) : min(LUNAWidgetLayout.dayFont, height - 3)
    return Text(day.dayNumber)
      .font(.system(size: fontSize, weight: today ? .bold : .medium))
      .monospacedDigit()
      .lineLimit(1).minimumScaleFactor(month ? 0.7 : 0.8)
      .foregroundStyle(today && !tinted ? Color.lunaHex(palette.onToday) : (outside || isWeekend(day)) && !today ? muted : primary)
      .frame(width: month ? 14 : LUNAWidgetLayout.dayWidth, height: height)
      .background(today ? (tinted ? Color.primary.opacity(0.15) : Color.lunaHex(palette.today)) : .clear)
      .clipShape(RoundedRectangle(cornerRadius: LUNAWidgetLayout.dayRadius, style: .continuous))
  }
  private func isWeekend(_ day: LUNAWidgetDay) -> Bool {
    day.weekdayIndex.map { $0 >= 6 } ?? ["Sa", "So"].contains(day.weekday)
  }
  private func weekend(_ day: LUNAWidgetDay) -> Color {
    if let tint = day.tint {
      return tinted ? Color.secondary.opacity(0.08) : Color.lunaHex(dark ? tint.dark : tint.light)
    }
    return isWeekend(day) ? weekendSurface : .clear
  }
  private func serviceCell(_ day: LUNAWidgetDay, layout: LUNAWeekLayout) -> some View {
    let shifts = day.visibleShifts
    let appointments = day.appointments ?? []
    return VStack(spacing: 0) {
      dayNumber(day, height: layout.dateHeight)
      overflowDots(day).frame(height: layout.dateGap)
      VStack(spacing: layout.spacing) {
        ForEach(0..<2, id: \.self) { index in
          let slot = index == 0 ? layout.first : layout.second
          if slot > 0 {
            VStack(spacing: 0) {
              if index < shifts.count {
                let shift = shifts[index]
                if symbolMode {
                  shiftBadge(shift, diameter: min(24, slot))
                } else {
                  shiftChip(shift, height: slot)
                }
              } else if index - shifts.count < appointments.count {
                appointmentLabel(appointments[index - shifts.count], height: slot)
              } else {
                Color.clear
              }
            }.frame(maxWidth: .infinity).frame(height: slot, alignment: .top)
          }
        }
      }
    }.frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .center)
      .background(weekend(day)).clipShape(RoundedRectangle(cornerRadius: 2))
      .contentShape(Rectangle())
      .accessibilityElement(children: .ignore).accessibilityLabel(spokenLabel(day))
  }

  private func overflowDots(_ day: LUNAWidgetDay) -> some View {
    let hidden = day.visibleShifts.dropFirst(2).map { $0.light?.main ?? $0.color }
      + (day.hiddenSharedColors ?? [])
    return HStack(spacing: 1.5) {
      ForEach(0..<min(5, day.overflow), id: \.self) { index in
        Circle().fill(index < hidden.count && !tinted ? Color.lunaHex(hidden[index]) : muted)
          .frame(width: 3, height: 3)
      }
      if day.overflow > 5 {
        Text("…").font(.system(size: 6)).foregroundStyle(muted)
      }
    }.accessibilityHidden(true)
  }

  private func appointmentLabel(_ item: LUNAWidgetAppointment, height: CGFloat) -> some View {
    HStack(spacing: 1) {
      if let owner = item.ownerColor {
        Rectangle().fill(tinted ? primary : Color.lunaHex(owner)).frame(width: 3)
      }
      Circle().fill(muted).frame(width: 3, height: 3)
      Text(item.title).font(.system(size: min(11, height - 1)))
        .foregroundStyle(primary).lineLimit(1).truncationMode(.tail)
        .frame(maxWidth: .infinity, alignment: .leading)
    }.frame(height: min(height, 14))
      .background(item.ownerColor == nil ? Color.clear : primary.opacity(0.08))
      .clipShape(RoundedRectangle(cornerRadius: 2))
  }

  private func monthCell(_ day: LUNAWidgetDay, width: CGFloat, height: CGFloat) -> some View {
    let outside = String(day.date.prefix(7)) != data.month
    let shifts = Array(day.visibleShifts.prefix(2))
    let dot = day.appointments?.isEmpty == false || day.overflow > 0
    let dateHeight = min(symbolMode ? 11 : 15, floor(height * (symbolMode ? 0.48 : 0.60)))
    let markerHeight = min(12, max(1, floor(height - dateHeight - 1)))
    let count = CGFloat(max(1, shifts.count))
    let perShift = (width - (dot ? 4 : 0) - (count - 1)) / count
    let diameter = max(1, min(markerHeight, floor(perShift)))
    return VStack(spacing: 1) {
      dayNumber(day, height: dateHeight)
      HStack(spacing: 1) {
        ForEach(shifts.indices, id: \.self) { index in
          let shift = shifts[index]
          if symbolMode || shift.sickOutage == true {
            shiftBadge(shift, diameter: diameter)
          } else {
            let colors = dark ? shift.dark : shift.light
            let fill = shift.ownerColor == nil ? colors?.main : colors?.detail
            RoundedRectangle(cornerRadius: 1.5)
              .fill(tinted ? primary.opacity(shift.ownerColor == nil ? 1 : 0.35) : Color.lunaHex(fill ?? shift.color))
              .overlay(alignment: .leading) {
                if let ownerColor = shift.ownerColor {
                  Rectangle().fill(tinted ? primary : Color.lunaHex(ownerColor)).frame(width: 2)
                }
              }.clipShape(RoundedRectangle(cornerRadius: 1.5))
              .frame(width: min(10, max(1, perShift)), height: 3)
          }
        }
        if dot { Circle().fill(muted).frame(width: 3, height: 3) }
      }.frame(height: markerHeight)
        .opacity(outside ? (symbolMode ? 0.65 : 0.3) : 1)
    }.frame(width: width, height: height, alignment: .center)
      .background(weekend(day)).clipShape(RoundedRectangle(cornerRadius: 2))
      .accessibilityElement(children: .ignore).accessibilityLabel(spokenLabel(day))
  }

  private func shiftBadge(_ shift: LUNAWidgetShift, diameter: CGFloat) -> some View {
    let colors = dark ? shift.dark : shift.light
    let shared = shift.ownerColor != nil
    let fill = shared ? (colors?.detail ?? shift.color) : (shift.symbolColor ?? colors?.main ?? shift.color)
    let label = shift.symbolText ?? (shift.symbolId == nil && shift.symbol == nil ? shift.label : nil)
    let background = tinted ? primary.opacity(0.16) : Color.lunaHex(fill)
    let ink = shared ? Color.lunaHex(colors?.onDetail ?? shift.textColor) : Color.white
    let foreground = tinted ? primary : ink
    let size = min(21, shared ? diameter * 2 / 3 : max(1, diameter - (diameter < 13 ? 1 : 4)))
    let ringWidth = min(2, diameter / 12)
    return LUNAShiftGlyph(symbolID: shift.symbolId, label: label, systemName: shift.symbol, size: size)
      .foregroundStyle(foreground)
      .frame(width: diameter, height: diameter)
      .background(background, in: Circle())
      .overlay {
        if let ownerColor = shift.ownerColor {
          Circle().inset(by: ringWidth / 2)
            .stroke(tinted ? primary : Color.lunaHex(ownerColor),
                    style: StrokeStyle(lineWidth: ringWidth, dash: tinted ? [2, 1] : []))
        }
      }
      .accessibilityHidden(true)
  }
  private func shiftChip(_ shift: LUNAWidgetShift, height: CGFloat) -> some View {
    let colors = dark ? shift.dark : shift.light
    let detail = shift.displayLabel == nil ? (shift.start.isEmpty ? "GT" : shift.start) : shift.detail
    let showDetail = detail?.isEmpty == false
    let lineHeight = height / (showDetail ? 2 : 1)
    let size = min(CGFloat(data.chipStyle?.fontSize ?? 12), CGFloat(LUNAWidgetLayout.chipFont), max(7, lineHeight - 1))
    let ownForeground = data.pastelColors == true ? (colors?.onMain ?? shift.textColor) : (data.chipStyle?.textColor ?? "#FFFFFF")
    let shared = shift.ownerColor != nil
    let titleForeground = shared ? (colors?.onDetail ?? shift.textColor) : ownForeground
    let titleBackground = shared ? (colors?.detail ?? shift.color) : (colors?.main ?? shift.color)
    let shape = RoundedRectangle(cornerRadius: data.chipStyle?.radius ?? 2, style: .continuous)
    return HStack(spacing: 0) {
      if let ownerColor = shift.ownerColor {
        Rectangle().fill(tinted ? primary : Color.lunaHex(ownerColor)).frame(width: 4)
      }
      VStack(spacing: 0) {
        Group {
          if data.symbolMode == nil, let symbol = shift.symbol {
            Image(systemName: symbol).font(.system(size: size, weight: .medium))
          } else {
            Text(shift.displayLabel ?? shift.title).font(.system(size: size, weight: .medium))
              .lineLimit(1).minimumScaleFactor(0.7)
          }
        }.foregroundStyle(tinted ? primary : Color.lunaHex(titleForeground))
          .frame(maxWidth: .infinity).frame(height: lineHeight)
          .background(tinted ? primary.opacity(shared ? 0.08 : 0.20) : Color.lunaHex(titleBackground))
        if showDetail, let detail {
          Text(detail).font(.system(size: size)).monospacedDigit()
            .lineLimit(1).minimumScaleFactor(0.7)
            .foregroundStyle(tinted ? primary : Color.lunaHex(colors?.onDetail ?? shift.textColor))
            .frame(maxWidth: .infinity).frame(height: lineHeight)
            .background(tinted ? primary.opacity(0.08) : Color.lunaHex(colors?.detail ?? shift.color))
        }
      }
    }.frame(height: height).clipShape(shape)
      .overlay {
        if tinted {
          shape.strokeBorder(primary.opacity(0.35), lineWidth: 0.5).accessibilityHidden(true)
        }
      }
  }
  private func spokenLabel(_ day: LUNAWidgetDay) -> String {
    let shifts = day.visibleShifts.map { shift -> String in
      let owner = shift.ownerName.map { "\($0), nur ansehen, " } ?? "Dein Dienst, "
      let until = shift.end.isEmpty ? "" : " bis \(shift.end)\(shift.nextDay ? " am Folgetag" : "")"
      if shift.sickOutage == true {
        guard let plannedTitle = shift.plannedTitle else { return owner + shift.title }
        let time = shift.start.isEmpty ? ", ganztägig" : " ab \(shift.start)\(until)"
        return "\(owner)\(shift.title), geplant war \(plannedTitle)\(time)"
      }
      let time = shift.start.isEmpty ? "ganztägig" : "\(shift.start)\(until)"
      return "\(owner)\(shift.title), \(time)"
    }
    let appointments = (day.appointments ?? []).map { appointment in
      (appointment.ownerName.map { "\($0), nur ansehen, " } ?? "Termin, ") + appointment.title + (appointment.start.isEmpty ? ", ganztägig" : ", \(appointment.start)\(appointment.end.isEmpty ? "" : " bis \(appointment.end)")\(appointment.nextDay ? " am Folgetag" : "")")
    }
    let more = day.overflow > 0 ? ["\(day.overflow) weitere Einträge"] : []
    let entries = (Array((shifts + appointments).prefix(2)) + more).joined(separator: "; ")
    return "\(day.date == todayDate ? "Heute, " : "")\(day.weekday), \(day.shortDate), \(day.dayLabel.map { "\($0), " } ?? "")\(entries.isEmpty ? "kein Eintrag" : entries)"
  }
}

private extension Color {
  static func lunaHex(_ value: String) -> Color {
    var text = value.hasPrefix("#") ? String(value.dropFirst()) : value
    if text.count == 3 { text = text.map { "\($0)\($0)" }.joined() }
    guard (text.count == 6 || text.count == 8), let number = UInt64(text, radix: 16) else { return .primary }
    let rgb = text.count == 8 ? number >> 8 : number
    let alpha = text.count == 8 ? Double(number & 0xff) / 255 : 1
    return Color(.sRGB, red: Double((rgb >> 16) & 0xff) / 255,
                 green: Double((rgb >> 8) & 0xff) / 255, blue: Double(rgb & 0xff) / 255, opacity: alpha)
  }
}
