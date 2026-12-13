import React, { useState } from 'react';
import {
  ArrowRight,
  Bluetooth,
  Cpu,
  Download,
  HelpCircle,
  Radio,
  Search,
  ShieldCheck,
  Usb,
} from 'lucide-react';

interface HelpViewProps {
  onNavigateToStream?: () => void;
}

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

export const HelpView: React.FC<HelpViewProps> = ({ onNavigateToStream }) => {
  const [search, setSearch] = useState('');
  const q = search.trim().toLowerCase();
  const matches = (text: string) => !q || text.toLowerCase().includes(q);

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
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Overview + Search */}
      <section className="connection-card">
        <div className="connection-card-header" style={{ marginBottom: 12 }}>
          <div>
            <h2 className="connection-title" style={{ fontSize: 16 }}>
              CANopy Help &amp; Reference
            </h2>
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
              Report a problem
            </button>
            <button type="button" className="btn-primary-cream" onClick={handleDownloadTemplate}>
              <Download size={14} strokeWidth={1.5} /> Download CSV Template
            </button>
          </div>
        </div>

        <div style={{ position: 'relative', maxWidth: 420 }}>
          <Search
            size={14}
            strokeWidth={1.5}
            style={{
              position: 'absolute',
              left: 10,
              top: '50%',
              transform: 'translateY(-50%)',
              color: 'var(--muted)',
              pointerEvents: 'none',
            }}
          />
          <input
            type="text"
            className="styled-input"
            style={{ width: '100%', paddingLeft: 32 }}
            placeholder="Search help topics (Bluetooth, UDP, Wi-Fi, Simulink, CSV, UDS, shortcuts)…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
      </section>

      {/* Developer Quickstart */}
      {matches('python matlab simulink udp json binary wifi ethernet local connected lan firewall websocket rest api stream developer') && (
        <section className="connection-card">
          <div className="connection-card-header" style={{ marginBottom: 8 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Radio size={17} strokeWidth={1.5} style={{ color: 'var(--accent)' }} />
              <h3 className="connection-title" style={{ fontSize: 15 }}>
                Python &amp; MATLAB/Simulink Real-Time Streaming
              </h3>
            </div>
            {onNavigateToStream && (
              <button type="button" className="btn-secondary-cream" onClick={onNavigateToStream}>
                Open Developer <ArrowRight size={14} strokeWidth={1.5} />
              </button>
            )}
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 14, fontSize: 12.5, color: 'var(--muted)', lineHeight: 1.55 }}>
            <div>
              <strong style={{ color: 'var(--text)' }}>UDP Binary vs. UDP JSON</strong>
              <p style={{ marginTop: 4 }}>
                UDP defaults to <code>Binary (float64 LE)</code>. If your Python script uses <code>json.loads(data.decode(&quot;utf-8&quot;))</code> and fails with <code>UnicodeDecodeError</code> (e.g. byte <code>0x8b</code>), switch <strong>UDP Format</strong> to <strong>JSON</strong> in <strong>Developer</strong>, or use the <strong>Python (UDP Binary)</strong> snippet with <code>struct.unpack</code>. For Simulink, use <code>UDP Receive</code> + <code>Byte Unpack</code>.
              </p>
            </div>
            <div>
              <strong style={{ color: 'var(--text)' }}>UDP Modes: Local vs. Connected (Ethernet / Wi-Fi)</strong>
              <p style={{ marginTop: 4 }}>
                In <strong>Developer → UDP Real-Time Stream</strong>, choose <strong>Local (Same Laptop)</strong> to default the target IP to <code>127.0.0.1</code> for Python, MATLAB, or Simulink running on this machine, or <strong>Connected (Ethernet / Wi-Fi)</strong> to default to a LAN IP (<code>192.168.1.100</code>) for streaming to another laptop. You can manually edit the <strong>Target IP</strong> at any time to match the receiving laptop&rsquo;s unicast IPv4 address (e.g. <code>192.168.1.42</code> on Wi-Fi or a static Ethernet IP—not <code>255.255.255.255</code>). On the receiver, bind to <code>0.0.0.0</code> on the same port (e.g. <code>5000</code>) and allow inbound UDP through the firewall.
              </p>
            </div>
            <div>
              <strong style={{ color: 'var(--text)' }}>WebSocket &amp; REST API (Python)</strong>
              <p style={{ marginTop: 4 }}>
                Connect to <code>ws://127.0.0.1:8765</code> for push JSON frames, or poll <code>GET http://127.0.0.1:8080/api/v1/latest</code>.
              </p>
            </div>
          </div>
        </section>
      )}

      {/* Transports */}
      {matches('bluetooth classic spp ble usb serial obdlink veepeak vlinker') && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 16 }}>
          <section className="connection-card">
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
              <Bluetooth size={17} strokeWidth={1.5} />
              <h3 className="connection-title" style={{ fontSize: 15 }}>Bluetooth Classic (SPP)</h3>
            </div>
            <p style={{ fontSize: 12.5, color: 'var(--muted)', lineHeight: 1.55 }}>
              Best for <strong>OBDLink MX+</strong> and <strong>OBDLink LX</strong>. Pair in Windows Settings first and select the <strong>Outgoing</strong> COM port.
            </p>
          </section>

          <section className="connection-card">
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
              <Bluetooth size={17} strokeWidth={1.5} />
              <h3 className="connection-title" style={{ fontSize: 15 }}>Bluetooth Low Energy (BLE)</h3>
            </div>
            <p style={{ fontSize: 12.5, color: 'var(--muted)', lineHeight: 1.55 }}>
              Best for <strong>OBDLink CX</strong>, <strong>Veepeak BLE+</strong>, and <strong>vLinker MC+</strong>. Connects directly without manual OS pairing.
            </p>
          </section>

          <section className="connection-card">
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
              <Usb size={17} strokeWidth={1.5} />
              <h3 className="connection-title" style={{ fontSize: 15 }}>USB Serial Cables</h3>
            </div>
            <p style={{ fontSize: 12.5, color: 'var(--muted)', lineHeight: 1.55 }}>
              Best for <strong>OBDLink EX</strong>, <strong>OBDLink SX</strong>, and FTDI/CH340/CP2102 cables. Auto-detects baud rates and switches STN chips to 1 Mbps.
            </p>
          </section>
        </div>
      )}

      {/* Keyboard Shortcuts & Safety */}
      {matches('shortcuts ctrl+k ctrl+j f11 safety read-only uds diagnostics dtc csv') && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 16 }}>
          <section className="connection-card">
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
              <Cpu size={17} strokeWidth={1.5} />
              <h3 className="connection-title" style={{ fontSize: 15 }}>Keyboard Shortcuts</h3>
            </div>
            <ul style={{ fontSize: 12.5, color: 'var(--muted)', paddingLeft: 18, lineHeight: 1.8 }}>
              <li><code>Ctrl+K</code> — Open Command Palette (jump, add signals, switch layouts)</li>
              <li><code>Ctrl+J</code> — Toggle global AT / STN Console drawer</li>
              <li><code>F11</code> — Toggle Fullscreen Dashboard</li>
            </ul>
          </section>

          <section className="connection-card">
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
              <ShieldCheck size={17} strokeWidth={1.5} />
              <h3 className="connection-title" style={{ fontSize: 15 }}>Read-Only Safety Guardrails</h3>
            </div>
            <p style={{ fontSize: 12.5, color: 'var(--muted)', lineHeight: 1.55 }}>
              CANopy enforces a strict read-only OBD-II/UDS allowlist (Modes <code>01</code>, <code>03</code>, <code>07</code>, <code>09</code>, <code>0A</code>, <code>22</code>). ECU-writing services remain blocked; clearing DTCs requires explicit confirmation.
            </p>
          </section>
        </div>
      )}

      {!matches('python matlab simulink udp json binary wifi lan firewall websocket rest api stream developer bluetooth classic spp ble usb serial obdlink veepeak vlinker shortcuts ctrl+k ctrl+j f11 safety read-only uds diagnostics dtc csv') && (
        <div className="empty-state-box">
          <HelpCircle size={22} strokeWidth={1.5} />
          <h3>No matching help topics</h3>
          <p style={{ fontSize: 12.5 }}>Try searching for Bluetooth, Simulink, CSV, UDS, or shortcuts.</p>
        </div>
      )}
    </div>
  );
};
