import SwiftUI
import UniformTypeIdentifiers

enum CommandsSegment: String, CaseIterable, Identifiable {
    case library = "Library"
    case custom = "Custom"
    case csv = "CSV"
    var id: String { rawValue }
}

struct CommandsView: View {
    let signalStore: SignalStore
    let widgetStore: WidgetStore

    @State private var segment: CommandsSegment = .library
    @State private var searchText = ""
    @State private var selectedCategory = "All"
    @State private var showCustomBuilder = false
    @State private var showFileImporter = false
    @State private var importNotice: String?
    @State private var importErrors: [CSVImportError] = []

    private var baseCommands: [OBDCommand] {
        switch segment {
        case .library: return signalStore.libraryCommands
        case .custom: return signalStore.customCommands.filter { $0.sourceCsvId == nil }
        case .csv: return signalStore.customCommands.filter { $0.sourceCsvId != nil }
        }
    }

    private var categories: [String] {
        let raw = Set(baseCommands.compactMap(\.category).filter { !$0.isEmpty })
        return ["All"] + raw.sorted()
    }

    private var filteredCommands: [OBDCommand] {
        baseCommands.filter { cmd in
            let catOK = selectedCategory == "All" || cmd.category == selectedCategory
            let query = searchText.trimmingCharacters(in: .whitespacesAndNewlines)
            let searchOK = query.isEmpty
                || cmd.commandName.localizedCaseInsensitiveContains(query)
                || cmd.modePid.localizedCaseInsensitiveContains(query)
                || cmd.header.localizedCaseInsensitiveContains(query)
            return catOK && searchOK
        }
    }

    var body: some View {
        VStack(spacing: 0) {
            Picker("Source", selection: $segment) {
                ForEach(CommandsSegment.allCases) { seg in
                    Text(seg.rawValue).tag(seg)
                }
            }
            .pickerStyle(.segmented)
            .padding(.horizontal, AppTheme.Spacing.lg)
            .padding(.vertical, AppTheme.Spacing.sm)

            if categories.count > 1 {
                categoryChipsRow
            }

            List {
                if segment == .csv {
                    Section {
                        Button {
                            showFileImporter = true
                        } label: {
                            Label("Import OBD-II CSV File", systemImage: "doc.badge.plus")
                        }

                        Text("Requires 8 columns: VEHICLE_NAME, COMMAND_NAME, HEADER, MODE_PID, FORMULA, UNITS, MIN_VAL, MAX_VAL.")
                            .font(.caption)
                            .foregroundStyle(AppTheme.Colors.textMuted)

                        if let templateURL = CSVSignalImporter.bundledTemplateURL() {
                            ShareLink(item: templateURL) {
                                Label("Download template", systemImage: "arrow.down.doc")
                                    .font(.subheadline)
                            }
                        }

                        if let importNotice {
                            Text(importNotice)
                                .font(.caption)
                                .foregroundStyle(importErrors.isEmpty ? AppTheme.Colors.textMuted : AppTheme.Colors.error)
                        }

                        if !importErrors.isEmpty {
                            VStack(alignment: .leading, spacing: 6) {
                                ForEach(importErrors) { err in
                                    HStack(alignment: .top, spacing: 6) {
                                        Image(systemName: "exclamationmark.triangle.fill")
                                            .font(.caption)
                                            .foregroundStyle(AppTheme.Colors.error)
                                        VStack(alignment: .leading, spacing: 2) {
                                            if let row = err.row {
                                                Text("Row \(row)\(err.column.map { " · \($0)" } ?? "")")
                                                    .font(.caption.weight(.semibold))
                                                    .foregroundStyle(AppTheme.Colors.textPrimary)
                                            }
                                            Text(err.message)
                                                .font(.caption)
                                                .foregroundStyle(AppTheme.Colors.textMuted)
                                        }
                                    }
                                }
                            }
                            .padding(.vertical, 4)
                        }
                    }
                }

                ForEach(filteredCommands) { cmd in
                    commandRow(cmd)
                        .swipeActions(edge: .trailing) {
                            Button {
                                addToDashboard(cmd)
                            } label: {
                                Label("Add", systemImage: "plus.circle")
                            }
                            .tint(AppTheme.Colors.accent)

                            if cmd.isCustom {
                                Button(role: .destructive) {
                                    signalStore.deleteCustomCommand(id: cmd.id)
                                    Haptics.impact(.medium)
                                } label: {
                                    Label("Delete", systemImage: "trash")
                                }
                            }
                        }
                }
            }
            .listStyle(.insetGrouped)
            .scrollContentBackground(.hidden)
            .background(AppTheme.Colors.background)
        }
        .background(AppTheme.Colors.background)
        .navigationTitle("Commands")
        .searchable(text: $searchText, prompt: "Search signal or PID")
        .toolbar {
            ToolbarItem(placement: .topBarTrailing) {
                Button {
                    showCustomBuilder = true
                } label: {
                    Image(systemName: "plus")
                        .frame(minWidth: 44, minHeight: 44)
                }
                .accessibilityLabel("Create custom PID command")
            }
        }
        .sheet(isPresented: $showCustomBuilder) {
            CustomCommandSheet(vehicleName: signalStore.activeVehicleName) { newCmd in
                signalStore.addCustomCommand(newCmd)
                segment = .custom
                Haptics.notify(.success)
            }
        }
        .fileImporter(isPresented: $showFileImporter, allowedContentTypes: [.commaSeparatedText, .plainText]) { result in
            handleCSVImport(result)
        }
    }

    private var categoryChipsRow: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: AppTheme.Spacing.sm) {
                ForEach(categories, id: \.self) { cat in
                    Button {
                        Haptics.selection()
                        selectedCategory = cat
                    } label: {
                        Text(cat)
                            .font(.caption.weight(.medium))
                            .padding(.horizontal, 12)
                            .padding(.vertical, 6)
                            .background(selectedCategory == cat ? AppTheme.Colors.accent : AppTheme.Colors.card, in: Capsule())
                            .foregroundStyle(selectedCategory == cat ? .white : AppTheme.Colors.textPrimary)
                    }
                    .frame(minHeight: 36)
                }
            }
            .padding(.horizontal, AppTheme.Spacing.lg)
            .padding(.bottom, AppTheme.Spacing.sm)
        }
    }

    private func commandRow(_ cmd: OBDCommand) -> some View {
        let onDash = widgetStore.widgets.contains(where: { $0.signalSourceId == cmd.id })
        return HStack(spacing: AppTheme.Spacing.sm) {
            VStack(alignment: .leading, spacing: 3) {
                Text(cmd.commandName)
                    .font(.subheadline.weight(.medium))
                    .foregroundStyle(AppTheme.Colors.textPrimary)
                    .lineLimit(1)

                HStack(spacing: 6) {
                    Text("\(cmd.header) · \(cmd.modePid)")
                        .font(AppTheme.Fonts.monoCaption)
                        .foregroundStyle(AppTheme.Colors.textMuted)
                    if let cat = cmd.category, !cat.isEmpty {
                        Text(cat)
                            .font(.caption2)
                            .padding(.horizontal, 6)
                            .padding(.vertical, 2)
                            .background(AppTheme.Colors.accentSoft, in: Capsule())
                            .foregroundStyle(AppTheme.Colors.accent)
                            .lineLimit(1)
                    }
                }
            }
            Spacer()
            Button {
                addToDashboard(cmd)
            } label: {
                Image(systemName: onDash ? "checkmark.circle.fill" : "plus.circle")
                    .font(.title3)
                    .foregroundStyle(onDash ? AppTheme.Colors.success : AppTheme.Colors.accent)
                    .frame(minWidth: 44, minHeight: 44)
            }
            .buttonStyle(.plain)
            .disabled(onDash || widgetStore.widgets.count >= WidgetStore.maxWidgets)
            .accessibilityLabel(onDash ? "Already on dashboard" : "Add \(cmd.commandName) to dashboard")
        }
    }

    private func addToDashboard(_ cmd: OBDCommand) {
        widgetStore.addWidget(for: cmd)
        Haptics.notify(.success)
    }

    private func handleCSVImport(_ result: Result<URL, Error>) {
        importErrors = []
        switch result {
        case .failure(let error):
            importNotice = "Could not open file: \(error.localizedDescription)"
        case .success(let url):
            let scoped = url.startAccessingSecurityScopedResource()
            defer { if scoped { url.stopAccessingSecurityScopedResource() } }
            guard let text = try? String(contentsOf: url, encoding: .utf8) else {
                importNotice = "Could not read CSV file as UTF-8 text."
                return
            }
            let parsed = signalStore.importCSV(text: text, fileName: url.lastPathComponent)
            importErrors = parsed.structuredErrors
            if parsed.commands.isEmpty {
                importNotice = "Import failed for \(url.lastPathComponent)."
            } else if !parsed.structuredErrors.isEmpty {
                importNotice = "Imported \(parsed.commands.count) signals with \(parsed.structuredErrors.count) skipped row(s)."
                Haptics.notify(.warning)
            } else {
                importNotice = "Imported \(parsed.commands.count) signals from \(url.lastPathComponent)."
                Haptics.notify(.success)
            }
        }
    }
}
