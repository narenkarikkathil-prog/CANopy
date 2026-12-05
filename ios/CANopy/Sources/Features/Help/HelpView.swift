import SwiftUI
import UIKit

private struct HelpTopic: Identifiable {
    let id = UUID()
    let title: String
    let body: String
}

struct HelpView: View {
    @State private var searchText = ""

    private let topics: [HelpTopic] = [
        HelpTopic(
            title: "Connecting OBDLink MX+ on iPhone",
            body: "Plug the OBDLink MX+ into your vehicle's 16-pin OBD-II port and turn the ignition to ON (or start the vehicle). Open the Connection tab, tap Connect, and pick OBDLink MX+ from the iOS CoreBluetooth scan sheet. No external browser or MFi pairing step is required."
        ),
        HelpTopic(
            title: "Simulate Adapter (Offline Demo)",
            body: "Enable Simulate Adapter on the Connection tab to test gauges, sparklines, and CSV recording indoors without a physical vehicle or OBD-II dongle."
        ),
        HelpTopic(
            title: "Polling Rate & STN2255 Auto-Tuning",
            body: "CANopy defaults to 10 Hz for standard ELM327 BLE adapters and up to 20 Hz when an STN2255 / OBDLink adapter is detected. Use the Hardware Profile & Benchmark disclosure to measure your adapter's round-trip latency."
        ),
        HelpTopic(
            title: "Read-Only Safety Guard",
            body: "CANopy enforces a strict read-only allowlist (Services 01, 02, 09, 19, 21, 22). Diagnostic session changes, ECU resets, DTC clearing, and actuator routines (10, 11, 14, 27, 2E, 2F, 31) are blocked."
        ),
        HelpTopic(
            title: "Custom PIDs & Formula Syntax",
            body: "Use variables A, B, C, D for response payload bytes with standard math operators (+, -, *, /, parentheses). Example for Engine RPM (010C): ((A*256)+B)/4."
        ),
        HelpTopic(
            title: "CSV Telemetry Recording",
            body: "Tap the red record button in the Dashboard toolbar to log timestamped samples incrementally to disk. Tap stop to export an RFC-4180 CSV via the iOS Share Sheet."
        ),
    ]

    @State private var copiedExample = false

    private var filteredTopics: [HelpTopic] {
        let q = searchText.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !q.isEmpty else { return topics }
        return topics.filter {
            $0.title.localizedCaseInsensitiveContains(q) || $0.body.localizedCaseInsensitiveContains(q)
        }
    }

    var body: some View {
        List {
            Section("CSV Import Format") {
                DisclosureGroup("CSV import format") {
                    VStack(alignment: .leading, spacing: 10) {
                        Text("Import custom OBD-II signals from a UTF-8 CSV file with 8 required columns:")
                            .font(.subheadline)
                            .foregroundStyle(AppTheme.Colors.textMuted)

                        VStack(alignment: .leading, spacing: 4) {
                            Text("• VEHICLE_NAME: Vehicle label (defaults to Custom if empty).")
                            Text("• COMMAND_NAME: Required display name shown on tiles.")
                            Text("• HEADER: CAN module ID in hex (defaults to 7E0).")
                            Text("• MODE_PID: Required read-only service + PID (01, 02, 09, 19, 21, 22).")
                            Text("• FORMULA: Math using bytes A–Z and +, -, *, /, ( ) (defaults to A).")
                            Text("• UNITS: Unit label like RPM, %, V, or °C.")
                            Text("• MIN_VAL / MAX_VAL: Numeric gauge range (defaults to 0 and 100).")
                        }
                        .font(.caption)
                        .foregroundStyle(AppTheme.Colors.textMuted)

                        Text("Examples (Standard PID, Custom Formula, Ford/Mach-E):")
                            .font(.caption.weight(.semibold))
                            .foregroundStyle(AppTheme.Colors.textPrimary)

                        Text(Self.csvExampleSnippet)
                            .font(AppTheme.Fonts.monoCaption)
                            .foregroundStyle(AppTheme.Colors.textPrimary)
                            .padding(8)
                            .frame(maxWidth: .infinity, alignment: .leading)
                            .background(AppTheme.Colors.elevated, in: RoundedRectangle(cornerRadius: 8))

                        Text("Common mistakes: missing header names, empty COMMAND_NAME or MODE_PID, write services like 14 or 2E (blocked), or unsupported functions like signed() in FORMULA.")
                            .font(.caption)
                            .foregroundStyle(AppTheme.Colors.textMuted)

                        HStack(spacing: 12) {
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

            ForEach(filteredTopics) { topic in
                DisclosureGroup(topic.title) {
                    Text(topic.body)
                        .font(.subheadline)
                        .foregroundStyle(AppTheme.Colors.textMuted)
                        .padding(.vertical, 4)
                }
            }
        }
        .listStyle(.insetGrouped)
        .scrollContentBackground(.hidden)
        .background(AppTheme.Colors.background)
        .navigationTitle("Help")
        .searchable(text: $searchText, prompt: "Search iPhone & OBD-II help")
    }

    private static let csvExampleSnippet = """
    VEHICLE_NAME,COMMAND_NAME,HEADER,MODE_PID,FORMULA,UNITS,MIN_VAL,MAX_VAL
    Standard OBD-II (J1979),Engine RPM,7E0,010C,((A*256)+B)/4,RPM,0,8000
    Custom,Boost Pressure (PSI),7E0,010B,(A-101)*0.145038,psi,-15,35
    Ford Mustang Mach-E,HV Battery State of Charge,6F5,224801,((A*256)+B)*0.1,%,0,100
    """
}
