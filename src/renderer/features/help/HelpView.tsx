import React from 'react';
import {
  IconBluetooth,
  IconCpu,
  IconDownload,
  IconHelp,
  IconShieldCheck,
  IconUsb,
} from '@tabler/icons-react';

function downloadCSV(csvContent: string, filename: string): void {
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export const HelpView: React.FC = () => {
  const handleDownloadTemplate = () => {
    const csvContent = [
      'VEHICLE_NAME,COMMAND_NAME,HEADER,MODE_PID,FORMULA,UNITS,MIN_VAL,MAX_VAL',
      '2022 Ford Mustang Mach-E,HV Battery State of Charge,7E4,224845,((A*256)+B)*0.002,%,0,100',
      '2022 Ford Mustang Mach-E,HV Battery Voltage,7E4,22480D,((A*256)+B)/100,V,250,450',
      '2022 Ford Mustang Mach-E,HV Battery Current,7E4,2248F9,signed(A*256+B)*0.1,A,-400,400',
    ].join('\n');
    downloadCSV(csvContent, 'canopy_template.csv');
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      {/* Overview */}
      <section className="connection-card">
        <div className="connection-card-header" style={{ marginBottom: 8 }}>
          <div>
            <h2 className="connection-title">CANopy for Windows 10/11 — Help &amp; Guide</h2>
            <p className="connection-subtitle">
              Native desktop OBD-II &amp; CAN telemetry over Bluetooth LE, Bluetooth Classic SPP, and USB Serial
            </p>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn-secondary-cream"
              onClick={() => void window.canopy?.reportProblem()}
            >
              Report a Problem
            </button>
            <button type="button" className="btn-primary-tan" onClick={handleDownloadTemplate}>
              <IconDownload size={15} /> Download CSV Template
            </button>
          </div>
        </div>
        <p style={{ fontSize: 13.5, color: 'var(--text)', lineHeight: 1.6 }}>
          All hardware I/O runs natively in the CANopy Windows desktop process. Your vehicle data,
          logs, custom commands, and profiles stay 100% local on your PC with zero telemetry or
          cloud accounts.
        </p>
      </section>

      {/* Supported Transports on Windows */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 16 }}>
        <section className="connection-card">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
            <IconBluetooth size={18} />
            <h3 className="connection-title" style={{ fontSize: 17 }}>
              Bluetooth Classic (SPP)
            </h3>
          </div>
          <p style={{ fontSize: 13, color: 'var(--muted)', lineHeight: 1.55 }}>
            Best for <strong>OBDLink MX+</strong> and <strong>OBDLink LX</strong>. Pair the
            adapter in <strong>Windows Settings → Bluetooth &amp; devices</strong> first. Windows
            creates two virtual COM ports — select the <strong>Outgoing</strong> port in CANopy.
          </p>
        </section>

        <section className="connection-card">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
            <IconBluetooth size={18} />
            <h3 className="connection-title" style={{ fontSize: 17 }}>
              Bluetooth Low Energy (BLE)
            </h3>
          </div>
          <p style={{ fontSize: 13, color: 'var(--muted)', lineHeight: 1.55 }}>
            Best for <strong>OBDLink CX</strong>, <strong>Veepeak BLE+</strong>,{' '}
            <strong>vLinker MC+</strong>, and <strong>Vgate iCar Pro</strong>. Uses Windows WinRT
            BLE directly — no manual Windows Settings pairing required.
          </p>
        </section>

        <section className="connection-card">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
            <IconUsb size={18} />
            <h3 className="connection-title" style={{ fontSize: 17 }}>
              USB Serial Cables
            </h3>
          </div>
          <p style={{ fontSize: 13, color: 'var(--muted)', lineHeight: 1.55 }}>
            Best for <strong>OBDLink EX</strong>, <strong>OBDLink SX</strong>, and FTDI/CH340/CP2102
            cables. CANopy auto-detects baud rates (115200–1M+) and switches STN chips to 1 Mbps via{' '}
            <code>STBR</code>.
          </p>
        </section>
      </div>

      {/* Adapter Compatibility Table */}
      <section className="connection-card">
        <div className="connection-card-header" style={{ marginBottom: 8 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <IconCpu size={18} />
            <h3 className="connection-title" style={{ fontSize: 18 }}>
              Recommended Adapters &amp; Compatibility
            </h3>
          </div>
        </div>
        <table style={{ width: '100%', fontSize: 13, borderCollapse: 'collapse' }}>
          <thead>
            <tr style={{ textAlign: 'left', color: 'var(--muted)', borderBottom: '1px solid var(--track)' }}>
              <th style={{ padding: '8px 6px' }}>Adapter</th>
              <th>Chipset</th>
              <th>Windows Transport</th>
              <th>Typical Rate</th>
            </tr>
          </thead>
          <tbody>
            <tr style={{ borderBottom: '1px solid var(--track)' }}>
              <td style={{ padding: '8px 6px', fontWeight: 600 }}>OBDLink MX+</td>
              <td>STN2255</td>
              <td>Classic SPP (COM) or BLE</td>
              <td>20–35 Hz</td>
            </tr>
            <tr style={{ borderBottom: '1px solid var(--track)' }}>
              <td style={{ padding: '8px 6px', fontWeight: 600 }}>OBDLink EX / SX</td>
              <td>STN2230 / STN1130</td>
              <td>USB Serial (1 Mbps STBR)</td>
              <td>30–60 Hz</td>
            </tr>
            <tr style={{ borderBottom: '1px solid var(--track)' }}>
              <td style={{ padding: '8px 6px', fontWeight: 600 }}>OBDLink CX / vLinker MC+</td>
              <td>STN2255 / MIC3322</td>
              <td>BLE (WinRT)</td>
              <td>15–25 Hz</td>
            </tr>
            <tr>
              <td style={{ padding: '8px 6px', fontWeight: 600 }}>Veepeak BLE+ / Vgate iCar Pro</td>
              <td>ELM327 Compatible</td>
              <td>BLE (WinRT)</td>
              <td>8–12 Hz</td>
            </tr>
          </tbody>
        </table>
      </section>

      {/* Troubleshooting & Safety */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 16 }}>
        <section className="connection-card">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
            <IconHelp size={18} />
            <h3 className="connection-title" style={{ fontSize: 18 }}>
              Windows Troubleshooting
            </h3>
          </div>
          <ul style={{ paddingLeft: 18, fontSize: 13, color: 'var(--text)', lineHeight: 1.65 }}>
            <li>
              <strong>COM Port Busy / Access Denied:</strong> Close FORScan, OBDwiz, or terminal
              apps holding the COM port.
            </li>
            <li>
              <strong>Bluetooth Classic Timeout:</strong> Windows creates two COM ports when pairing
              MX+. Pick the <strong>Outgoing</strong> port in Connection.
            </li>
            <li>
              <strong>BLE Not Finding Adapter:</strong> Ensure your phone&apos;s OBD app isn&apos;t
              currently connected to the dongle.
            </li>
          </ul>
        </section>

        <section className="connection-card">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
            <IconShieldCheck size={18} />
            <h3 className="connection-title" style={{ fontSize: 18 }}>
              Read-Only ECU Safety
            </h3>
          </div>
          <p style={{ fontSize: 13, color: 'var(--muted)', lineHeight: 1.6 }}>
            CANopy enforces a read-only service allowlist (<code>01</code>, <code>02</code>,{' '}
            <code>09</code>, <code>19</code>, <code>21</code>, <code>22</code>). ECU-writing and
            actuator services (<code>0x2E</code>, <code>0x2F</code>, <code>0x31</code>,{' '}
            <code>0x11</code>) are blocked, and clearing DTCs (Mode <code>04</code>) requires typing{' '}
            <code>CLEAR</code> in a confirmation dialog.
          </p>
        </section>
      </div>
    </div>
  );
};
