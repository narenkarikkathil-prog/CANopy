import CoreBluetooth
import Foundation

@Observable
final class BLEManager: NSObject, OBDTransport, @unchecked Sendable {
    private(set) var status: BLEConnectionStatus = .disconnected
    private(set) var discoveredPeripherals: [DiscoveredPeripheral] = []
    private(set) var connectedDeviceName: String?
    private(set) var lastError: String?
    private(set) var bluetoothState: CBManagerState = .unknown

    private var central: CBCentralManager?
    private var peripheralsById: [UUID: CBPeripheral] = [:]
    private var activePeripheral: CBPeripheral?
    private var txCharacteristic: CBCharacteristic?
    private var rxCharacteristic: CBCharacteristic?

    private var receiveHandler: (@Sendable (String) -> Void)?
    private var disconnectHandler: (@Sendable () -> Void)?
    private var connectContinuation: CheckedContinuation<Void, Error>?
    private var discoveryContinuation: CheckedContinuation<Void, Error>?

    static var obdServiceUUIDs: [CBUUID] {
        [
            CBUUID(string: "0000FFF0-0000-1000-8000-00805F9B34FB"),
            CBUUID(string: "0000FFE0-0000-1000-8000-00805F9B34FB"),
            CBUUID(string: "6E400001-B5A3-F393-E0A9-E50E24DCCA9E"),
            CBUUID(string: "000018F0-0000-1000-8000-00805F9B34FB"),
            CBUUID(string: "0000FEE7-0000-1000-8000-00805F9B34FB"),
            CBUUID(string: "0000E781-0000-1000-8000-00805F9B34FB"),
            CBUUID(string: "49535343-FE7D-4AE5-8FA9-9FAFD205E455"),
        ]
    }

    var isConnected: Bool {
        status == .connected && activePeripheral?.state == .connected && txCharacteristic != nil
    }

    func checkConnected() async -> Bool {
        isConnected
    }

    var deviceName: String {
        connectedDeviceName ?? activePeripheral?.name ?? "OBD-II BLE Adapter"
    }

    override init() {
        super.init()
        central = CBCentralManager(delegate: self, queue: DispatchQueue(label: "com.canopy.ble", qos: .userInitiated))
    }

    func startScan() {
        guard let central, central.state == .poweredOn else {
            lastError = "Bluetooth is not powered on."
            return
        }
        discoveredPeripherals = []
        lastError = nil
        status = .scanning
        central.scanForPeripherals(withServices: nil, options: [CBCentralManagerScanOptionAllowDuplicatesKey: false])
    }

    func stopScan() {
        central?.stopScan()
        if status == .scanning {
            status = .disconnected
        }
    }

    func connect(to peripheralId: UUID) async throws {
        guard let central, let peripheral = peripheralsById[peripheralId] ?? central.retrievePeripherals(withIdentifiers: [peripheralId]).first else {
            throw NSError(domain: "CANopy.BLE", code: 1, userInfo: [NSLocalizedDescriptionKey: "OBD-II adapter not found."])
        }
        central.stopScan()
        peripheralsById[peripheralId] = peripheral
        activePeripheral = peripheral
        peripheral.delegate = self
        status = .connecting
        lastError = nil

        try await withCheckedThrowingContinuation { (cont: CheckedContinuation<Void, Error>) in
            self.connectContinuation = cont
            central.connect(peripheral, options: nil)
        }

        // Allow CoreBluetooth connection to settle before GATT discovery
        try await Task.sleep(for: .milliseconds(350))

        try await withCheckedThrowingContinuation { (cont: CheckedContinuation<Void, Error>) in
            self.discoveryContinuation = cont
            peripheral.discoverServices(nil)
        }

        connectedDeviceName = peripheral.name ?? "OBDLink MX+"
        status = .connected
        UserDefaults.standard.set(peripheralId.uuidString, forKey: "canopy_last_peripheral_uuid")
    }

    func reconnectLastKnown() async throws {
        guard let raw = UserDefaults.standard.string(forKey: "canopy_last_peripheral_uuid"),
              let uuid = UUID(uuidString: raw) else {
            throw NSError(domain: "CANopy.BLE", code: 2, userInfo: [NSLocalizedDescriptionKey: "No previously paired adapter."])
        }
        try await connect(to: uuid)
    }

    func write(_ data: Data) async throws {
        guard let peripheral = activePeripheral, let tx = txCharacteristic, peripheral.state == .connected else {
            throw NSError(domain: "CANopy.BLE", code: 3, userInfo: [NSLocalizedDescriptionKey: "Not connected to BLE adapter."])
        }
        let writeType: CBCharacteristicWriteType = tx.properties.contains(.writeWithoutResponse) ? .withoutResponse : .withResponse
        let chunkSize = 20
        var offset = 0
        while offset < data.count {
            let end = min(offset + chunkSize, data.count)
            peripheral.writeValue(data.subdata(in: offset..<end), for: tx, type: writeType)
            offset = end
        }
    }

    func setReceiveHandler(_ handler: @escaping @Sendable (String) -> Void) async {
        receiveHandler = handler
    }

    func setDisconnectHandler(_ handler: @escaping @Sendable () -> Void) async {
        disconnectHandler = handler
    }

    func disconnect() async {
        if let peripheral = activePeripheral {
            central?.cancelPeripheralConnection(peripheral)
        }
        cleanupConnection()
    }

    private func cleanupConnection() {
        txCharacteristic = nil
        rxCharacteristic = nil
        activePeripheral = nil
        connectedDeviceName = nil
        status = .disconnected
    }
}

extension BLEManager: CBCentralManagerDelegate {
    func centralManagerDidUpdateState(_ central: CBCentralManager) {
        bluetoothState = central.state
        if central.state != .poweredOn && status != .disconnected {
            cleanupConnection()
        }
    }

    func centralManager(_ central: CBCentralManager, didDiscover peripheral: CBPeripheral, advertisementData: [String: Any], rssi RSSI: NSNumber) {
        let name = peripheral.name ?? (advertisementData[CBAdvertisementDataLocalNameKey] as? String) ?? ""
        guard !name.isEmpty else { return }
        peripheralsById[peripheral.identifier] = peripheral
        let entry = DiscoveredPeripheral(id: peripheral.identifier, name: name, rssi: RSSI.intValue)
        if let idx = discoveredPeripherals.firstIndex(where: { $0.id == entry.id }) {
            discoveredPeripherals[idx] = entry
        } else {
            discoveredPeripherals.append(entry)
            discoveredPeripherals.sort { $0.rssi > $1.rssi }
        }
    }

    func centralManager(_ central: CBCentralManager, didConnect peripheral: CBPeripheral) {
        connectContinuation?.resume()
        connectContinuation = nil
    }

    func centralManager(_ central: CBCentralManager, didFailToConnect peripheral: CBPeripheral, error: Error?) {
        let err = error ?? NSError(domain: "CANopy.BLE", code: 4, userInfo: [NSLocalizedDescriptionKey: "Failed to connect."])
        lastError = err.localizedDescription
        cleanupConnection()
        connectContinuation?.resume(throwing: err)
        connectContinuation = nil
    }

    func centralManager(_ central: CBCentralManager, didDisconnectPeripheral peripheral: CBPeripheral, error: Error?) {
        let handler = disconnectHandler
        cleanupConnection()
        handler?()
    }
}

extension BLEManager: CBPeripheralDelegate {
    func peripheral(_ peripheral: CBPeripheral, didDiscoverServices error: Error?) {
        if let error {
            discoveryContinuation?.resume(throwing: error)
            discoveryContinuation = nil
            return
        }
        guard let services = peripheral.services, !services.isEmpty else {
            let err = NSError(domain: "CANopy.BLE", code: 5, userInfo: [NSLocalizedDescriptionKey: "No GATT services found."])
            discoveryContinuation?.resume(throwing: err)
            discoveryContinuation = nil
            return
        }
        let target = services.first(where: { Self.obdServiceUUIDs.contains($0.uuid) }) ?? services[0]
        peripheral.discoverCharacteristics(nil, for: target)
    }

    func peripheral(_ peripheral: CBPeripheral, didDiscoverCharacteristicsFor service: CBService, error: Error?) {
        if let error {
            discoveryContinuation?.resume(throwing: error)
            discoveryContinuation = nil
            return
        }
        let chars = service.characteristics ?? []
        txCharacteristic = chars.first { $0.properties.contains(.write) || $0.properties.contains(.writeWithoutResponse) }
        rxCharacteristic = chars.first { $0.properties.contains(.notify) || $0.properties.contains(.indicate) }
        guard let rx = rxCharacteristic, txCharacteristic != nil else {
            let err = NSError(domain: "CANopy.BLE", code: 6, userInfo: [NSLocalizedDescriptionKey: "Missing OBD TX/RX GATT characteristics."])
            discoveryContinuation?.resume(throwing: err)
            discoveryContinuation = nil
            return
        }
        peripheral.setNotifyValue(true, for: rx)
        discoveryContinuation?.resume()
        discoveryContinuation = nil
    }

    func peripheral(_ peripheral: CBPeripheral, didUpdateValueFor characteristic: CBCharacteristic, error: Error?) {
        guard error == nil, let data = characteristic.value, let text = String(data: data, encoding: .utf8) else { return }
        receiveHandler?(text)
    }
}
