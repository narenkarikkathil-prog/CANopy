import SwiftUI
import UIKit

private enum HelpGroup: String, CaseIterable, Identifiable {
    case gettingStarted = "Getting started"
    case signalsAndCSV = "Signals and CSV"
    case safety = "Safety"
    case troubleshooting = "Troubleshooting"

    var id: String { rawValue }
}

private struct HelpTopic: Identifiable {
    let id = UUID()
    let group: HelpGroup
    let title: String
    let body: String
}

struct HelpView: View {
    let widgetStore: WidgetStore
    var onReplayTutorial: (() -> Void)? = nil
    var onReplayLaunchAnimation: (() -> Void)? = nil

    @State private var searchText = ""
    @State private var copiedExample = false

    @AppStorage("canopy_appearance_mode") private var appearanceRaw = AppearanceMode.system.rawValue
    @AppStorage("canopy_unit_preference") private var unitPrefRaw = UnitPreference.metric.rawValue

    private let topics: [HelpTopic] = [
        HelpTopic(
            group: .gettingStarted,
            title: "Connecting your adapter",
            body: "Plug your OBD-II (on-board diagnostics) adapter into the 16-pin port under the dash. Turn the ignition ON or start the car. Open Connection, tap Connect, and pick your adapter."
        ),
        HelpTopic(
            group: .gettingStarted,
            title: "Trying demo mode",
            body: "Turn on Simulate Adapter in Connection > Demo to test gauges, charts, and CSV recording indoors without a car."
        ),
        HelpTopic(
            group: .gettingStarted,
            title: "Polling rate",
            body: "Polling rate is how many times per second CANopy asks the car for data. Standard BLE ELM327 adapters default to 10 Hz, while faster BLE adapters can run up to 20 Hz."
        ),
        HelpTopic(
            group: .signalsAndCSV,
            title: "Custom PIDs and formulas",
            body: "A PID (Parameter ID) is a code that asks the car for one reading. Write math formulas using A, B, C, D for the response bytes and +, -, *, /, ( ). Example for Engine RPM: ((A*256)+B)/4."
        ),
        HelpTopic(
            group: .signalsAndCSV,
            title: "Recording live telemetry",
            body: "Tap Record in the Dashboard toolbar to save timestamped readings to disk. Tap Stop to export a CSV file through the iOS Share Sheet."
        ),
        HelpTopic(
            group: .signalsAndCSV,
            title: "UDP streaming over Wi-Fi",
            body: "Open Connection > UDP Stream to send live telemetry to Python, MATLAB, or Simulink on your Mac or PC. Enter your computer's Wi-Fi IP address, choose Binary (float64/float32 LE) or JSON, and copy the ready-to-run receiver script."
        ),
        HelpTopic(
            group: .safety,
            title: "Read-only safety guard",
            body: "CANopy only allows read-only OBD-II services (01, 02, 09, 19, 21, 22). Commands that change settings, reset modules, or clear trouble codes (10, 11, 14, 27, 2E, 2F, 31) are always blocked."
        ),
        HelpTopic(
            group: .troubleshooting,
            title: "Adapter not appearing",
            body: "Make sure Bluetooth is enabled in iOS Settings and the car ignition is ON. BLE (Bluetooth Low Energy) adapters connect directly inside CANopy—you do not pair them in iOS Settings first."
        ),
        HelpTopic(
            group: .troubleshooting,
            title: "Slow or dropped updates",
            body: "Lower the polling rate in Connection (for example from 20 Hz to 10 Hz) or remove unused widgets from the Dashboard so each remaining signal updates faster."
        ),
    ]

    private var query: String {
        searchText.trimmingCharacters(in: .whitespacesAndNewlines)
    }

    private func filteredTopics(for group: HelpGroup) -> [HelpTopic] {
        let inGroup = topics.filter { $0.group == group }
        guard !query.isEmpty else { return inGroup }
        return inGroup.filter {
            $0.title.localizedCaseInsensitiveContains(query) || $0.body.localizedCaseInsensitiveContains(query)
        }
    }

    private var showCSVFormatArticle: Bool {
        guard !query.isEmpty else { return true }
        return "CSV import format".localizedCaseInsensitiveContains(query)
            || Self.csvExampleSnippet.localizedCaseInsensitiveContains(query)
            || "VEHICLE_NAME COMMAND_NAME HEADER MODE_PID FORMULA UNITS MIN_VAL MAX_VAL".localizedCaseInsensitiveContains(query)
    }

    private var showSettingsSection: Bool {
        guard !query.isEmpty else { return true }
        let keywords = ["settings", "units", "metric", "imperial", "app color", "appearance", "theme", "dark", "light", "opening animation", "launch animation", "welcome tutorial"]
        return keywords.contains { $0.localizedCaseInsensitiveContains(query) || query.localizedCaseInsensitiveContains($0) }
    }

    var body: some View {
        List {
            if showSettingsSection {
                Section("Settings") {
                    Picker("Units", selection: $unitPrefRaw) {
                        ForEach(UnitPreference.allCases) { pref in
                            Text(pref.label).tag(pref.rawValue)
                        }
                    }
                    .onChange(of: unitPrefRaw) { _, _ in
                        widgetStore.clearAllUnitOverrides()
                        Haptics.selection()
                    }

                    Picker("App Color", selection: $appearanceRaw) {
                        ForEach(AppearanceMode.allCases) { mode in
                            Text(mode.label).tag(mode.rawValue)
                        }
                    }
                    .onChange(of: appearanceRaw) { _, _ in
                        Haptics.selection()
                    }

                    if let onReplayLaunchAnimation {
                        Button {
                            Haptics.impact(.light)
                            onReplayLaunchAnimation()
                        } label: {
                            Label("Replay Opening Animation", systemImage: "play.circle")
                        }
                    }

                    if let onReplayTutorial {
                        Button {
                            Haptics.impact(.light)
                            onReplayTutorial()
                        } label: {
                            Label("Replay Welcome Tutorial", systemImage: "sparkles.rectangle.stack")
                        }
                    }
                }
            }

            ForEach(HelpGroup.allCases) { group in
                let groupTopics = filteredTopics(for: group)
                let includeCSV = (group == .signalsAndCSV && showCSVFormatArticle)

                if !groupTopics.isEmpty || includeCSV {
                    Section(group.rawValue) {
                        if includeCSV {
                            csvImportFormatDisclosure
                        }
                        ForEach(groupTopics) { topic in
                            DisclosureGroup(topic.title) {
                                Text(topic.body)
                                    .font(.subheadline)
                                    .foregroundStyle(AppTheme.Colors.textMuted)
                                    .padding(.vertical, 4)
                            }
                        }
                    }
                }
            }

            Section {
                ShareLink(item: diagnosticsReportText) {
                    Label("Report a problem", systemImage: "envelope")
                }
            } footer: {
                Text("Includes app version (\(appVersionString)) and iOS \(UIDevice.current.systemVersion).")
            }
        }
        .listStyle(.insetGrouped)
        .scrollContentBackground(.hidden)
        .background(AppTheme.Colors.background)
        .navigationTitle("Help")
        .searchable(text: $searchText, prompt: "Search help articles")
    }

    private var csvImportFormatDisclosure: some View {
        DisclosureGroup("CSV import format") {
            VStack(alignment: .leading, spacing: AppTheme.Spacing.sm) {
                Text("Import custom signals from a UTF-8 CSV file with 8 required columns:")
                    .font(.subheadline)
                    .foregroundStyle(AppTheme.Colors.textMuted)

                VStack(alignment: .leading, spacing: 4) {
                    Text("• VEHICLE_NAME: Vehicle label (defaults to Custom if empty).")
                    Text("• COMMAND_NAME: Required signal name shown on tiles.")
                    Text("• HEADER: Module ID in hex (defaults to 7E0).")
                    Text("• MODE_PID: Required read-only service + PID (01, 02, 09, 19, 21, 22).")
                    Text("• FORMULA: Math using bytes A–Z and +, -, *, /, ( ) (defaults to A).")
                    Text("• UNITS: Unit label such as RPM, %, V, or °C.")
                    Text("• MIN_VAL / MAX_VAL: Numeric range (defaults to 0 and 100).")
                }
                .font(.caption)
                .foregroundStyle(AppTheme.Colors.textMuted)

                Text("Examples (Standard PID, Custom Formula, Ford/Mach-E):")
                    .font(.caption.weight(.semibold))
                    .foregroundStyle(AppTheme.Colors.textPrimary)

                Text(Self.csvExampleSnippet)
                    .font(AppTheme.Fonts.monoCaption)
                    .foregroundStyle(AppTheme.Colors.textPrimary)
                    .padding(AppTheme.Spacing.sm)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .background(AppTheme.Colors.elevated, in: RoundedRectangle(cornerRadius: AppTheme.Radius.chip, style: .continuous))

                Text("Common mistakes: missing header names, empty COMMAND_NAME or MODE_PID, write services like 14 or 2E (blocked), or unsupported functions like signed() in FORMULA.")
                    .font(.caption)
                    .foregroundStyle(AppTheme.Colors.textMuted)

                HStack(spacing: AppTheme.Spacing.sm) {
                    if let url = CSVSignalImporter.bundledTemplateURL() {
                        ShareLink(item: url) {
                            Label("Download template", systemImage: "arrow.down.doc")
                        }
                        .buttonStyle(.borderedProminent)
                        .tint(AppTheme.Colors.accent)
                    }

                    Button {
                        UIPasteboard.general.string = Self.csvExampleSnippet
                        copiedExample = true
                        Haptics.notify(.success)
                    } label: {
                        Label(copiedExample ? "Copied" : "Copy example", systemImage: copiedExample ? "checkmark" : "doc.on.doc")
                    }
                    .buttonStyle(.bordered)
                }
                .font(.caption.weight(.medium))
            }
            .padding(.vertical, 6)
        }
    }

    private var appVersionString: String {
        let version = Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String ?? "1.0"
        let build = Bundle.main.infoDictionary?["CFBundleVersion"] as? String ?? "1"
        return "\(version) (\(build))"
    }

    private var diagnosticsReportText: String {
        """
        CANopy iOS Problem Report
        App Version: \(appVersionString)
        iOS Version: \(UIDevice.current.systemVersion)
        Device: \(UIDevice.current.model)

        Describe what happened:
        """
    }

    private static let csvExampleSnippet = """
    VEHICLE_NAME,COMMAND_NAME,HEADER,MODE_PID,FORMULA,UNITS,MIN_VAL,MAX_VAL
    Standard OBD-II (J1979),Engine RPM,7E0,010C,((A*256)+B)/4,RPM,0,8000
    Custom,Boost Pressure (PSI),7E0,010B,(A-101)*0.145038,psi,-15,35
    Ford Mustang Mach-E,HV Battery State of Charge,6F5,224801,((A*256)+B)*0.1,%,0,100
    """
}
