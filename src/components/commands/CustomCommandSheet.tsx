import React, { useState } from 'react';
import { validateCommandSafety } from '../../services/obdbParser';
import type { OBDCommand } from '../../types/telemetry';

interface CustomCommandSheetProps {
  vehicleName: string;
  onSave: (cmd: Omit<OBDCommand, 'id'>) => Promise<void> | void;
  onClose: () => void;
}

export const CustomCommandSheet: React.FC<CustomCommandSheetProps> = ({
  vehicleName,
  onSave,
  onClose,
}) => {
  const [name, setName] = useState('');
  const [header, setHeader] = useState('7E0');
  const [modePid, setModePid] = useState('010C');
  const [formula, setFormula] = useState('((A*256)+B)/4');
  const [units, setUnits] = useState('RPM');
  const [minVal, setMinVal] = useState('0');
  const [maxVal, setMaxVal] = useState('8000');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleSave = async () => {
    const cleanName = name.trim();
    const cleanPid = modePid.trim().toUpperCase();
    if (!cleanName || !cleanPid) {
      setErrorMessage('Name and Mode/PID are required.');
      return;
    }
    const safety = validateCommandSafety(cleanPid);
    if (!safety.allowed) {
      setErrorMessage(safety.reason || 'Unsafe command blocked.');
      return;
    }

    await onSave({
      vehicleName,
      commandName: cleanName,
      header: header.trim().toUpperCase() || '7E0',
      modePid: cleanPid,
      formula: formula.trim() || 'A',
      units: units.trim(),
      minVal: Number(minVal) || 0,
      maxVal: Number(maxVal) || 100,
      isCustom: true,
      category: 'Custom',
    });
    onClose();
  };

  return (
    <div className="ios-sheet-backdrop" onClick={onClose}>
      <div className="ios-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="ios-sheet-header">
          <button
            onClick={onClose}
            style={{
              border: 'none',
              background: 'transparent',
              color: 'var(--accent)',
              fontSize: 15,
              cursor: 'pointer',
            }}
          >
            Cancel
          </button>
          <span style={{ fontSize: 16, fontWeight: 600 }}>Custom PID</span>
          <button
            onClick={handleSave}
            style={{
              border: 'none',
              background: 'transparent',
              color: 'var(--accent)',
              fontSize: 15,
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            Save
          </button>
        </div>

        <div className="ios-sheet-body">
          <div className="ios-section-header" style={{ paddingTop: 0 }}>
            Signal
          </div>
          <div className="ios-card-group" style={{ marginBottom: 16 }}>
            <div className="ios-row">
              <input
                type="text"
                placeholder="Name (e.g. Engine RPM)"
                value={name}
                onChange={(e) => setName(e.target.value)}
                style={inputStyle}
              />
            </div>
            <div className="ios-row">
              <input
                type="text"
                placeholder="CAN Header (e.g. 7E0)"
                value={header}
                onChange={(e) => setHeader(e.target.value.toUpperCase())}
                className="mono"
                style={inputStyle}
              />
            </div>
            <div className="ios-row">
              <input
                type="text"
                placeholder="Mode + PID (e.g. 010C)"
                value={modePid}
                onChange={(e) => setModePid(e.target.value.toUpperCase())}
                className="mono"
                style={inputStyle}
              />
            </div>
          </div>

          <div className="ios-section-header">Scaling</div>
          <div className="ios-card-group" style={{ marginBottom: 16 }}>
            <div className="ios-row">
              <input
                type="text"
                placeholder="Formula (e.g. ((A*256)+B)/4)"
                value={formula}
                onChange={(e) => setFormula(e.target.value)}
                className="mono"
                style={inputStyle}
              />
            </div>
            <div className="ios-row">
              <input
                type="text"
                placeholder="Units (e.g. RPM, %, V)"
                value={units}
                onChange={(e) => setUnits(e.target.value)}
                style={inputStyle}
              />
            </div>
            <div className="ios-row" style={{ gap: 16 }}>
              <input
                type="number"
                placeholder="Min"
                value={minVal}
                onChange={(e) => setMinVal(e.target.value)}
                style={inputStyle}
              />
              <div style={{ width: 1, height: 22, background: 'var(--border)' }} />
              <input
                type="number"
                placeholder="Max"
                value={maxVal}
                onChange={(e) => setMaxVal(e.target.value)}
                style={inputStyle}
              />
            </div>
          </div>

          {errorMessage && (
            <div
              className="ios-card-group"
              style={{ padding: '12px 16px', color: 'var(--critical)', fontSize: 13 }}
            >
              {errorMessage}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

const inputStyle: React.CSSProperties = {
  width: '100%',
  border: 'none',
  background: 'transparent',
  color: 'var(--text-primary)',
  fontSize: 15,
  outline: 'none',
};
