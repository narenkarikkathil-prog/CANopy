import SwiftUI

struct CustomCommandSheet: View {
    let vehicleName: String
    let onSave: (OBDCommand) -> Void

    @Environment(\.dismiss) private var dismiss
    @State private var name = ""
    @State private var header = "7E0"
    @State private var modePid = "010C"
    @State private var formula = "((A*256)+B)/4"
    @State private var units = "RPM"
    @State private var minVal = "0"
    @State private var maxVal = "8000"
    @State private var errorMessage: String?

    var body: some View {
        NavigationStack {
            Form {
                Section("Signal") {
                    TextField("Name (e.g. Engine RPM)", text: $name)
                    TextField("CAN Header (e.g. 7E0)", text: $header)
                        .textInputAutocapitalization(.characters)
                    TextField("Mode + PID (e.g. 010C)", text: $modePid)
                        .textInputAutocapitalization(.characters)
                }

                Section("Scaling") {
                    TextField("Formula (e.g. ((A*256)+B)/4)", text: $formula)
                        .font(AppTheme.Fonts.monoBody)
                    TextField("Units (e.g. RPM, %, V)", text: $units)
                    HStack {
                        TextField("Min", text: $minVal)
                            .keyboardType(.decimalPad)
                        TextField("Max", text: $maxVal)
                            .keyboardType(.decimalPad)
                    }
                }

                if let errorMessage {
                    Section {
                        Text(errorMessage)
                            .font(.caption)
                            .foregroundStyle(AppTheme.Colors.error)
                    }
                }
            }
            .navigationTitle("Custom PID")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancel") { dismiss() }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Save") { save() }
                }
            }
        }
        .presentationDetents([.medium, .large])
    }

    private func save() {
        let cleanName = name.trimmingCharacters(in: .whitespacesAndNewlines)
        let cleanPid = modePid.trimmingCharacters(in: .whitespacesAndNewlines).uppercased()
        guard !cleanName.isEmpty, !cleanPid.isEmpty else {
            errorMessage = "Name and Mode/PID are required."
            return
        }
        let safety = ELMClient.validateCommandSafety(cleanPid)
        guard safety.allowed else {
            errorMessage = safety.reason
            return
        }
        let cmd = OBDCommand(
            id: "custom_\(UUID().uuidString)",
            vehicleName: vehicleName,
            commandName: cleanName,
            header: header.trimmingCharacters(in: .whitespacesAndNewlines).uppercased(),
            modePid: cleanPid,
            formula: formula.trimmingCharacters(in: .whitespacesAndNewlines),
            units: units.trimmingCharacters(in: .whitespacesAndNewlines),
            minVal: Double(minVal) ?? 0,
            maxVal: Double(maxVal) ?? 100,
            isCustom: true,
            category: "Custom"
        )
        onSave(cmd)
        dismiss()
    }
}
