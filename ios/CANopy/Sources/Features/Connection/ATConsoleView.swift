import SwiftUI

struct ATConsoleView: View {
    let engine: TelemetryEngine
    @State private var commandInput = ""

    var body: some View {
        VStack(spacing: 0) {
            ScrollViewReader { proxy in
                ScrollView {
                    LazyVStack(alignment: .leading, spacing: 6) {
                        ForEach(engine.atLogs) { entry in
                            HStack(alignment: .top, spacing: 8) {
                                Text(entry.timestamp)
                                    .foregroundStyle(AppTheme.Colors.textMuted)
                                Text(prefix(for: entry.direction))
                                    .foregroundStyle(color(for: entry.direction))
                                Text(entry.text)
                                    .foregroundStyle(AppTheme.Colors.textPrimary)
                                    .textSelection(.enabled)
                            }
                            .font(AppTheme.Fonts.monoCaption)
                            .id(entry.id)
                        }
                    }
                    .padding(AppTheme.Spacing.md)
                }
                .onChange(of: engine.atLogs.count) { _, _ in
                    if let last = engine.atLogs.last {
                        proxy.scrollTo(last.id, anchor: .bottom)
                    }
                }
            }

            Divider()

            HStack(spacing: AppTheme.Spacing.sm) {
                TextField("Send AT or OBD command (e.g. ATI)", text: $commandInput)
                    .font(AppTheme.Fonts.monoBody)
                    .textInputAutocapitalization(.characters)
                    .autocorrectionDisabled()
                    .submitLabel(.send)
                    .onSubmit(send)

                Button("Send", action: send)
                    .buttonStyle(.borderedProminent)
                    .tint(AppTheme.Colors.accent)
                    .disabled(commandInput.trimmingCharacters(in: .whitespaces).isEmpty)
            }
            .padding(AppTheme.Spacing.md)
            .background(AppTheme.Colors.card)
        }
        .background(AppTheme.Colors.background)
        .navigationTitle("AT Console")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .topBarTrailing) {
                Button("Clear") { engine.clearLogs() }
            }
        }
    }

    private func send() {
        let cmd = commandInput.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !cmd.isEmpty else { return }
        commandInput = ""
        Task { _ = await engine.sendManualCommand(cmd) }
    }

    private func prefix(for dir: ATLogDirection) -> String {
        switch dir {
        case .tx: return "TX>"
        case .rx: return "RX<"
        case .info: return "INF"
        case .error: return "ERR"
        }
    }

    private func color(for dir: ATLogDirection) -> Color {
        switch dir {
        case .tx: return AppTheme.Colors.accent
        case .rx: return AppTheme.Colors.success
        case .info: return AppTheme.Colors.textMuted
        case .error: return AppTheme.Colors.error
        }
    }
}
