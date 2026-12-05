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
    @State private var showFormulaHelp = false
    @State private var showFileImporter = false
    @State private var importNotice: String?
    @State private var importErrors: [CSVImportError] = []

    @State private var isMultiSelecting = false
    @State private var selectedCommandIds = Set<String>()

    @Environment(\.accessibilityReduceMotion) private var reduceMotion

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

    private var remainingDashboardSlots: Int {
        max(0, WidgetStore.maxWidgets - widgetStore.widgets.count)
    }

    var body: some View {
        List {
            Section {
                Picker("Source", selection: $segment) {
                    ForEach(CommandsSegment.allCases) { seg in
                        Text(seg.rawValue).tag(seg)
                    }
                }
                .pickerStyle(.segmented)
                .listRowInsets(EdgeInsets(top: 6, leading: 0, bottom: 6, trailing: 0))
                .listRowBackground(Color.clear)

                if categories.count > 1 {
                    categoryChipsRow
                        .listRowInsets(EdgeInsets(top: 0, leading: 0, bottom: 4, trailing: 0))
                        .listRowBackground(Color.clear)
                }
            }

            if segment == .csv {
                csvImportSection
                if !signalStore.importedFiles.isEmpty {
                    importedFilesSection
                }
            }

            if segment == .custom && baseCommands.isEmpty {
                Section {
                    customEmptyState
                        .listRowBackground(AppTheme.Colors.card)
                }
            } else if filteredCommands.isEmpty && segment != .csv {
                Section {
                    ContentUnavailableView.search(text: searchText)
                        .listRowBackground(Color.clear)
                }
            } else {
                Section {
                    ForEach(filteredCommands) { cmd in
                        commandRow(cmd)
                            .swipeActions(edge: .trailing) {
                                if !isOnDashboard(cmd) {
                                    Button {
                                        addToDashboard(cmd)
                                    } label: {
                                        Label("Add", systemImage: "plus.circle")
                                    }
                                    .tint(AppTheme.Colors.accent)
                                }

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
                } header: {
                    if !filteredCommands.isEmpty {
                        Text("\(filteredCommands.count) signals")
                            .font(.caption)
                            .foregroundStyle(AppTheme.Colors.textMuted)
                    }
                }
            }
        }
        .listStyle(.insetGrouped)
        .scrollContentBackground(.hidden)
        .background(AppTheme.Colors.background)
        .navigationTitle("Commands")
        .navigationBarTitleDisplayMode(.large)
        .searchable(text: $searchText, prompt: "Search signal or PID")
        .onChange(of: segment) { _, _ in
            selectedCategory = "All"
        }
        .toolbar {
            ToolbarItemGroup(placement: .topBarTrailing) {
                if !filteredCommands.isEmpty {
                    Button(isMultiSelecting ? "Done" : "Select") {
                        withAnimation(AppTheme.Motion.spring(reduceMotion: reduceMotion)) {
                            isMultiSelecting.toggle()
                            if !isMultiSelecting {
                                selectedCommandIds.removeAll()
                            }
                        }
                        Haptics.selection()
                    }
                    .frame(minHeight: 44)
                }

                Button {
                    showCustomBuilder = true
                } label: {
                    Image(systemName: "plus")
                        .frame(minWidth: 44, minHeight: 44)
                }
                .accessibilityLabel("Create custom PID command")
            }
        }
        .safeAreaInset(edge: .bottom) {
            if isMultiSelecting && !selectedCommandIds.isEmpty {
                multiSelectBar
            }
        }
        .sheet(isPresented: $showCustomBuilder) {
            CustomCommandSheet(vehicleName: signalStore.activeVehicleName) { newCmd in
                signalStore.addCustomCommand(newCmd)
                segment = .custom
                Haptics.notify(.success)
            }
        }
        .sheet(isPresented: $showFormulaHelp) {
            formulaSyntaxSheet
        }
        .fileImporter(isPresented: $showFileImporter, allowedContentTypes: [.commaSeparatedText, .plainText]) { result in
            handleCSVImport(result)
        }
    }

    private var csvImportSection: some View {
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
                    .foregroundStyle(importErrors.isEmpty ? AppTheme.Colors.textMuted : AppTheme.Colors.critical)
            }

            if !importErrors.isEmpty {
                VStack(alignment: .leading, spacing: AppTheme.Spacing.sm) {
                    ForEach(importErrors) { err in
                        HStack(alignment: .top, spacing: 6) {
                            Image(systemName: "exclamationmark.triangle.fill")
                                .font(.caption)
                                .foregroundStyle(AppTheme.Colors.critical)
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

    private var importedFilesSection: some View {
        Section("Imported Files") {
            ForEach(signalStore.importedFiles) { file in
                HStack {
                    VStack(alignment: .leading, spacing: 2) {
                        Text(file.fileName)
                            .font(.subheadline.weight(.medium))
                            .foregroundStyle(AppTheme.Colors.textPrimary)
                        Text("\(file.commandCount) signals")
                            .font(.caption)
                            .foregroundStyle(AppTheme.Colors.textMuted)
                    }
                    Spacer()
                    Button(role: .destructive) {
                        withAnimation(AppTheme.Motion.spring(reduceMotion: reduceMotion)) {
                            signalStore.deleteImportedFile(id: file.id)
                        }
                        Haptics.impact(.medium)
                    } label: {
                        Image(systemName: "trash")
                            .foregroundStyle(AppTheme.Colors.critical)
                            .frame(minWidth: 44, minHeight: 44)
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel("Delete \(file.fileName)")
                }
            }
            .onDelete { indexSet in
                for index in indexSet {
                    let file = signalStore.importedFiles[index]
                    signalStore.deleteImportedFile(id: file.id)
                }
                Haptics.impact(.medium)
            }
        }
    }

    private var customEmptyState: some View {
        VStack(spacing: AppTheme.Spacing.md) {
            Image(systemName: "slider.horizontal.3")
                .font(.largeTitle)
                .foregroundStyle(AppTheme.Colors.textMuted)

            Text("Create custom OBD-II signals with your own PIDs and math formulas.")
                .font(.subheadline)
                .foregroundStyle(AppTheme.Colors.textMuted)
                .multilineTextAlignment(.center)

            Button {
                Haptics.impact(.light)
                showCustomBuilder = true
            } label: {
                Label("Create custom signal", systemImage: "plus")
                    .font(.subheadline.weight(.semibold))
                    .foregroundStyle(AppTheme.Colors.accentForeground)
                    .padding(.horizontal, 16)
                    .padding(.vertical, 10)
                    .background(AppTheme.Colors.accent, in: Capsule())
            }
            .buttonStyle(.plain)
            .frame(minHeight: 44)

            Button("Formula syntax help") {
                showFormulaHelp = true
            }
            .font(.caption.weight(.medium))
            .foregroundStyle(AppTheme.Colors.accent)
            .frame(minHeight: 44)
        }
        .frame(maxWidth: .infinity)
        .padding(.vertical, AppTheme.Spacing.lg)
    }

    private var categoryChipsRow: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: AppTheme.Spacing.sm) {
                ForEach(categories, id: \.self) { cat in
                    let isSelected = selectedCategory == cat
                    Button {
                        Haptics.selection()
                        selectedCategory = cat
                    } label: {
                        Text(cat)
                            .font(.caption.weight(.medium))
                            .padding(.horizontal, 12)
                            .padding(.vertical, 7)
                            .background(isSelected ? AppTheme.Colors.accent : AppTheme.Colors.card, in: Capsule())
                            .foregroundStyle(isSelected ? AppTheme.Colors.accentForeground : AppTheme.Colors.textPrimary)
                    }
                    .buttonStyle(.plain)
                    .frame(minHeight: 44)
                }
            }
            .padding(.trailing, AppTheme.Spacing.lg)
        }
        .mask(
            LinearGradient(
                stops: [
                    .init(color: .black, location: 0),
                    .init(color: .black, location: 0.90),
                    .init(color: .clear, location: 1.0),
                ],
                startPoint: .leading,
                endPoint: .trailing
            )
        )
    }

    private func isOnDashboard(_ cmd: OBDCommand) -> Bool {
        widgetStore.widgets.contains(where: { $0.signalSourceId == cmd.id })
    }

    private func commandRow(_ cmd: OBDCommand) -> some View {
        let onDash = isOnDashboard(cmd)
        let isSelected = selectedCommandIds.contains(cmd.id)

        return HStack(spacing: AppTheme.Spacing.sm) {
            if isMultiSelecting {
                Image(systemName: isSelected ? "checkmark.circle.fill" : "circle")
                    .font(.title3)
                    .foregroundStyle(isSelected ? AppTheme.Colors.accent : AppTheme.Colors.textMuted)
                    .frame(minWidth: 28)
            }

            VStack(alignment: .leading, spacing: 4) {
                Text(cmd.commandName)
                    .font(.subheadline.weight(.medium))
                    .foregroundStyle(AppTheme.Colors.textPrimary)
                    .lineLimit(2)
                    .fixedSize(horizontal: false, vertical: true)

                HStack(spacing: 8) {
                    Text("\(cmd.header) · \(cmd.modePid)")
                        .font(AppTheme.Fonts.monoCaption)
                        .foregroundStyle(AppTheme.Colors.textMuted)

                    if let cat = cmd.category, !cat.isEmpty {
                        Text(cat)
                            .font(.caption2.weight(.medium))
                            .padding(.horizontal, 8)
                            .padding(.vertical, 2)
                            .background(AppTheme.Colors.accentSoft, in: Capsule())
                            .foregroundStyle(AppTheme.Colors.accent)
                            .lineLimit(1)
                    }
                }
            }

            Spacer(minLength: AppTheme.Spacing.sm)

            if !isMultiSelecting {
                if onDash {
                    Label("On Dashboard", systemImage: "checkmark.circle.fill")
                        .font(.caption2.weight(.semibold))
                        .foregroundStyle(AppTheme.Colors.ok)
                        .padding(.horizontal, 8)
                        .padding(.vertical, 4)
                        .background(AppTheme.Colors.ok.opacity(0.12), in: Capsule())
                        .accessibilityLabel("\(cmd.commandName) is on dashboard")
                } else {
                    Button {
                        addToDashboard(cmd)
                    } label: {
                        Image(systemName: "plus.circle.fill")
                            .font(.title3)
                            .foregroundStyle(AppTheme.Colors.accent)
                            .frame(minWidth: 44, minHeight: 44)
                    }
                    .buttonStyle(.plain)
                    .disabled(widgetStore.widgets.count >= WidgetStore.maxWidgets)
                    .accessibilityLabel("Add \(cmd.commandName) to dashboard")
                }
            }
        }
        .contentShape(Rectangle())
        .onTapGesture {
            guard isMultiSelecting, !onDash else { return }
            Haptics.selection()
            if selectedCommandIds.contains(cmd.id) {
                selectedCommandIds.remove(cmd.id)
            } else if selectedCommandIds.count < remainingDashboardSlots {
                selectedCommandIds.insert(cmd.id)
            }
        }
    }

    private var multiSelectBar: some View {
        HStack {
            Text("\(selectedCommandIds.count) selected")
                .font(.subheadline.weight(.medium))
                .foregroundStyle(AppTheme.Colors.textPrimary)
            Spacer()
            Button {
                addSelectedToDashboard()
            } label: {
                Text("Add \(selectedCommandIds.count) to Dashboard")
                    .font(.subheadline.weight(.semibold))
                    .foregroundStyle(AppTheme.Colors.accentForeground)
                    .padding(.horizontal, 16)
                    .padding(.vertical, 10)
                    .background(AppTheme.Colors.accent, in: Capsule())
            }
            .frame(minHeight: 44)
        }
        .padding(.horizontal, AppTheme.Spacing.md)
        .padding(.vertical, AppTheme.Spacing.sm)
        .background(.ultraThinMaterial)
    }

    private var formulaSyntaxSheet: some View {
        NavigationStack {
            List {
                Section("Formula Variables") {
                    Text("Use A, B, C, D… for response payload bytes.")
                    Text("Use +, -, *, /, and parentheses ( ).")
                }
                .font(.subheadline)

                Section("Examples") {
                    LabeledContent("Engine RPM (010C)", value: "((A*256)+B)/4")
                    LabeledContent("Coolant Temp (0105)", value: "A-40")
                    LabeledContent("Voltage (0142)", value: "((A*256)+B)/1000")
                }
                .font(AppTheme.Fonts.monoCaption)
            }
            .navigationTitle("Formula Syntax")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .confirmationAction) {
                    Button("Done") { showFormulaHelp = false }
                }
            }
        }
        .presentationDetents([.medium])
    }

    private func addToDashboard(_ cmd: OBDCommand) {
        withAnimation(AppTheme.Motion.spring(reduceMotion: reduceMotion)) {
            widgetStore.addWidget(for: cmd)
        }
        Haptics.notify(.success)
    }

    private func addSelectedToDashboard() {
        let toAdd = filteredCommands.filter { selectedCommandIds.contains($0.id) && !isOnDashboard($0) }
        withAnimation(AppTheme.Motion.spring(reduceMotion: reduceMotion)) {
            for cmd in toAdd.prefix(remainingDashboardSlots) {
                widgetStore.addWidget(for: cmd)
            }
            selectedCommandIds.removeAll()
            isMultiSelecting = false
        }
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
