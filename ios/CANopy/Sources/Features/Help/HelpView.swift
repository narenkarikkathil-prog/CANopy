import SwiftUI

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

    private var filteredTopics: [HelpTopic] {
        let q = searchText.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !q.isEmpty else { return topics }
        return topics.filter {
            $0.title.localizedCaseInsensitiveContains(q) || $0.body.localizedCaseInsensitiveContains(q)
        }
    }

    var body: some View {
        List {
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
}
