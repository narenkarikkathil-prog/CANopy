import React, { useMemo, useRef, useState } from 'react';
import {
  IconAdjustmentsHorizontal,
  IconCircle,
  IconCircleCheckFilled,
  IconCirclePlusFilled,
  IconDownload,
  IconFilePlus,
  IconPlus,
  IconSearch,
  IconTrash,
  IconAlertTriangleFilled,
} from '@tabler/icons-react';
import { useVehicle } from '../../context/VehicleContext';
import { useWidgets } from '../../context/WidgetContext';
import { CustomCommandSheet } from './CustomCommandSheet';
import { generateCsvTemplate } from '../../services/csvEngine';
import type { OBDCommand } from '../../types/telemetry';

type CommandsSegment = 'library' | 'custom' | 'csv';

export const CommandsView: React.FC = () => {
  const {
    activeVehicleName,
    availableCommands,
    addCustomCommand,
    deleteCommand,
    uploadedCsvFiles,
    deleteUploadedCsv,
    importCSVText,
  } = useVehicle();
  const { widgets, maxWidgets, addWidgetForCommand } = useWidgets();

  const [segment, setSegment] = useState<CommandsSegment>('library');
  const [searchText, setSearchText] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [showCustomBuilder, setShowCustomBuilder] = useState(false);
  const [showFormulaHelp, setShowFormulaHelp] = useState(false);
  const [isMultiSelecting, setIsMultiSelecting] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [importNotice, setImportNotice] = useState<string | null>(null);
  const [importErrors, setImportErrors] = useState<string[]>([]);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const baseCommands = useMemo(() => {
    if (segment === 'library') return availableCommands.filter((c) => !c.isCustom);
    if (segment === 'custom') return availableCommands.filter((c) => c.isCustom && !c.sourceCsvId);
    return availableCommands.filter((c) => Boolean(c.sourceCsvId));
  }, [availableCommands, segment]);

  const categories = useMemo(() => {
    const set = new Set<string>();
    baseCommands.forEach((c) => {
      if (c.category && c.category.trim()) set.add(c.category);
    });
    return ['All', ...Array.from(set).sort()];
  }, [baseCommands]);

  const filteredCommands = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return baseCommands.filter((cmd) => {
      const catOK = selectedCategory === 'All' || cmd.category === selectedCategory;
      const searchOK =
        !q ||
        cmd.commandName.toLowerCase().includes(q) ||
        cmd.modePid.toLowerCase().includes(q) ||
        cmd.header.toLowerCase().includes(q);
      return catOK && searchOK;
    });
  }, [baseCommands, selectedCategory, searchText]);

  const dashboardIds = useMemo(
    () => new Set(widgets.map((w) => w.signalSourceId)),
    [widgets]
  );

  const remainingSlots = Math.max(0, maxWidgets - widgets.length);

  const handleCSVUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setImportErrors([]);
    try {
      const text = await file.text();
      const res = await importCSVText(text, file.name);
      const errs = res.errors.map((err) => `Row ${err.row}: ${err.message}`);
      const importedCount = Object.values(res.groupedByVehicle).reduce(
        (sum, arr) => sum + arr.length,
        0
      );
      setImportErrors(errs);
      if (!res.success || importedCount === 0) {
        setImportNotice(`Import failed for ${file.name}.`);
      } else if (errs.length > 0) {
        setImportNotice(
          `Imported ${importedCount} signals with ${errs.length} skipped row(s).`
        );
      } else {
        setImportNotice(`Imported ${importedCount} signals from ${file.name}.`);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Could not read CSV file.';
      setImportNotice(msg);
    }
  };

  const handleDownloadTemplate = () => {
    const csv = generateCsvTemplate();
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'canopy_obd_template.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const toggleSelectId = (cmd: OBDCommand) => {
    if (!isMultiSelecting || dashboardIds.has(cmd.id)) return;
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(cmd.id)) {
        next.delete(cmd.id);
      } else if (next.size < remainingSlots) {
        next.add(cmd.id);
      }
      return next;
    });
  };

  const addSelectedToDashboard = async () => {
    const toAdd = filteredCommands.filter(
      (c) => selectedIds.has(c.id) && !dashboardIds.has(c.id)
    );
    for (const cmd of toAdd.slice(0, remainingSlots)) {
      await addWidgetForCommand(cmd);
    }
    setSelectedIds(new Set());
    setIsMultiSelecting(false);
  };

  return (
    <div>
      {/* Sticky Navigation Header */}
      <header className="canopy-navbar">
        <div className="canopy-navbar-inner">
          <h1 style={{ margin: 0, fontSize: 20, fontWeight: 700 }}>Commands</h1>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            {filteredCommands.length > 0 && (
              <button
                onClick={() => {
                  setIsMultiSelecting((prev) => {
                    if (prev) setSelectedIds(new Set());
                    return !prev;
                  });
                }}
                style={{
                  border: 'none',
                  background: 'transparent',
                  color: 'var(--accent)',
                  fontSize: 15,
                  fontWeight: 500,
                  minHeight: 36,
                  padding: '0 8px',
                  cursor: 'pointer',
                }}
              >
                {isMultiSelecting ? 'Done' : 'Select'}
              </button>
            )}
            <button
              onClick={() => setShowCustomBuilder(true)}
              aria-label="Create custom PID command"
              style={{
                border: 'none',
                background: 'transparent',
                color: 'var(--accent)',
                minWidth: 36,
                minHeight: 36,
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
              }}
            >
              <IconPlus size={22} />
            </button>
          </div>
        </div>
      </header>

      <div className="canopy-page canopy-page--narrow" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        {/* Search Bar */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            backgroundColor: 'var(--elevated)',
            borderRadius: 12,
            padding: '9px 12px',
          }}
        >
          <IconSearch size={17} color="var(--text-muted)" />
          <input
            type="search"
            placeholder="Search signal or PID"
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
            style={{
              flex: 1,
              border: 'none',
              background: 'transparent',
              color: 'var(--text-primary)',
              fontSize: 15,
              outline: 'none',
            }}
          />
        </div>

        {/* Segmented Control: Library | Custom | CSV */}
        <div className="ios-segmented">
          {(['library', 'custom', 'csv'] as CommandsSegment[]).map((seg) => (
            <button
              key={seg}
              onClick={() => {
                setSegment(seg);
                setSelectedCategory('All');
              }}
              className={`ios-segmented-btn ${segment === seg ? 'is-active' : ''}`}
            >
              {seg === 'library' ? 'Library' : seg === 'custom' ? 'Custom' : 'CSV'}
            </button>
          ))}
        </div>

        {/* Category Filter Chips */}
        {categories.length > 1 && (
          <div className="chips-scroll">
            {categories.map((cat) => {
              const active = selectedCategory === cat;
              return (
                <button
                  key={cat}
                  onClick={() => setSelectedCategory(cat)}
                  style={{
                    border: '1px solid var(--border)',
                    borderRadius: 999,
                    padding: '7px 14px',
                    fontSize: 12,
                    fontWeight: 500,
                    backgroundColor: active ? 'var(--accent)' : 'var(--card)',
                    color: active ? 'var(--accent-fg)' : 'var(--text-primary)',
                    cursor: 'pointer',
                    whiteSpace: 'nowrap',
                    flexShrink: 0,
                  }}
                >
                  {cat}
                </button>
              );
            })}
          </div>
        )}

        {/* CSV Import Card */}
        {segment === 'csv' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div className="ios-card-group">
              <button
                onClick={() => fileInputRef.current?.click()}
                className="ios-row"
                style={{
                  width: '100%',
                  borderLeft: 'none',
                  borderRight: 'none',
                  borderTop: 'none',
                  background: 'transparent',
                  cursor: 'pointer',
                  color: 'var(--accent)',
                  fontSize: 15,
                  fontWeight: 500,
                  justifyContent: 'flex-start',
                }}
              >
                <IconFilePlus size={19} />
                <span>Import OBD-II CSV File</span>
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept=".csv,text/csv,text/plain"
                onChange={handleCSVUpload}
                style={{ display: 'none' }}
              />

              <div className="ios-row" style={{ fontSize: 12, color: 'var(--text-muted)', lineHeight: 1.4 }}>
                Requires 8 columns: VEHICLE_NAME, COMMAND_NAME, HEADER, MODE_PID, FORMULA, UNITS,
                MIN_VAL, MAX_VAL.
              </div>

              <button
                onClick={handleDownloadTemplate}
                className="ios-row"
                style={{
                  width: '100%',
                  borderLeft: 'none',
                  borderRight: 'none',
                  borderTop: 'none',
                  background: 'transparent',
                  cursor: 'pointer',
                  color: 'var(--accent)',
                  fontSize: 14,
                  justifyContent: 'flex-start',
                }}
              >
                <IconDownload size={18} />
                <span>Download template</span>
              </button>

              {importNotice && (
                <div
                  className="ios-row"
                  style={{
                    fontSize: 12,
                    color: importErrors.length > 0 ? 'var(--critical)' : 'var(--text-muted)',
                  }}
                >
                  {importNotice}
                </div>
              )}

              {importErrors.length > 0 && (
                <div className="ios-row" style={{ flexDirection: 'column', alignItems: 'flex-start', gap: 6 }}>
                  {importErrors.slice(0, 8).map((err, i) => (
                    <div
                      key={i}
                      style={{ display: 'flex', alignItems: 'flex-start', gap: 6, fontSize: 12 }}
                    >
                      <IconAlertTriangleFilled size={14} color="var(--critical)" style={{ marginTop: 2 }} />
                      <span style={{ color: 'var(--text-muted)' }}>{err}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {uploadedCsvFiles.length > 0 && (
              <div>
                <div className="ios-section-header">Imported Files</div>
                <div className="ios-card-group">
                  {uploadedCsvFiles.map((file) => (
                    <div key={file.id} className="ios-row">
                      <div>
                        <div style={{ fontSize: 14, fontWeight: 500 }}>{file.fileName}</div>
                        <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                          {file.commandCount} signals
                        </div>
                      </div>
                      <button
                        onClick={() => deleteUploadedCsv(file.id)}
                        aria-label={`Delete ${file.fileName}`}
                        style={{
                          border: 'none',
                          background: 'transparent',
                          color: 'var(--critical)',
                          cursor: 'pointer',
                          padding: 6,
                        }}
                      >
                        <IconTrash size={18} />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Custom Empty State */}
        {segment === 'custom' && baseCommands.length === 0 ? (
          <div
            className="ios-card-group"
            style={{
              padding: '32px 20px',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              textAlign: 'center',
              gap: 14,
            }}
          >
            <IconAdjustmentsHorizontal size={36} color="var(--text-muted)" />
            <div style={{ fontSize: 14, color: 'var(--text-muted)', maxWidth: 320 }}>
              Create custom OBD-II signals with your own PIDs and math formulas.
            </div>
            <button
              onClick={() => setShowCustomBuilder(true)}
              style={{
                border: 'none',
                backgroundColor: 'var(--accent)',
                color: 'var(--accent-fg)',
                fontSize: 14,
                fontWeight: 600,
                padding: '10px 18px',
                borderRadius: 999,
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                cursor: 'pointer',
              }}
            >
              <IconPlus size={16} />
              Create custom signal
            </button>
            <button
              onClick={() => setShowFormulaHelp(true)}
              style={{
                border: 'none',
                background: 'transparent',
                color: 'var(--accent)',
                fontSize: 13,
                fontWeight: 500,
                cursor: 'pointer',
              }}
            >
              Formula syntax help
            </button>
          </div>
        ) : filteredCommands.length === 0 && segment !== 'csv' ? (
          <div style={{ textAlign: 'center', padding: 40, color: 'var(--text-muted)', fontSize: 14 }}>
            No matching signals for &ldquo;{searchText}&rdquo;
          </div>
        ) : (
          filteredCommands.length > 0 && (
            <div>
              <div className="ios-section-header" style={{ paddingTop: 4 }}>
                {filteredCommands.length} signals
              </div>
              <div className="ios-card-group">
                {filteredCommands.map((cmd) => {
                  const onDash = dashboardIds.has(cmd.id);
                  const isSelected = selectedIds.has(cmd.id);
                  return (
                    <div
                      key={cmd.id}
                      onClick={() => toggleSelectId(cmd)}
                      className="ios-row"
                      style={{ cursor: isMultiSelecting && !onDash ? 'pointer' : 'default' }}
                    >
                      {isMultiSelecting && (
                        <div style={{ flexShrink: 0 }}>
                          {isSelected ? (
                            <IconCircleCheckFilled size={22} color="var(--accent)" />
                          ) : (
                            <IconCircle size={22} color="var(--text-muted)" />
                          )}
                        </div>
                      )}

                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: 14, fontWeight: 500, lineHeight: 1.3 }}>
                          {cmd.commandName}
                        </div>
                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: 8,
                            marginTop: 4,
                            flexWrap: 'wrap',
                          }}
                        >
                          <span className="mono" style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                            {cmd.header} · {cmd.modePid}
                          </span>
                          {cmd.category && (
                            <span
                              style={{
                                fontSize: 11,
                                fontWeight: 500,
                                padding: '2px 8px',
                                borderRadius: 999,
                                backgroundColor: 'var(--accent-soft)',
                                color: 'var(--accent)',
                              }}
                            >
                              {cmd.category}
                            </span>
                          )}
                        </div>
                      </div>

                      {!isMultiSelecting && (
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
                          {onDash ? (
                            <span
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 4,
                                fontSize: 11,
                                fontWeight: 600,
                                color: 'var(--ok)',
                                backgroundColor: 'var(--ok-soft)',
                                padding: '4px 9px',
                                borderRadius: 999,
                              }}
                            >
                              <IconCircleCheckFilled size={13} />
                              On Dashboard
                            </span>
                          ) : (
                            <button
                              onClick={() => addWidgetForCommand(cmd)}
                              disabled={widgets.length >= maxWidgets}
                              aria-label={`Add ${cmd.commandName} to dashboard`}
                              style={{
                                border: 'none',
                                background: 'transparent',
                                color: 'var(--accent)',
                                opacity: widgets.length >= maxWidgets ? 0.35 : 1,
                                cursor: widgets.length >= maxWidgets ? 'not-allowed' : 'pointer',
                                padding: 4,
                                display: 'inline-flex',
                              }}
                            >
                              <IconCirclePlusFilled size={24} />
                            </button>
                          )}

                          {cmd.isCustom && (
                            <button
                              onClick={() => deleteCommand(cmd.id)}
                              aria-label={`Delete ${cmd.commandName}`}
                              style={{
                                border: 'none',
                                background: 'transparent',
                                color: 'var(--critical)',
                                cursor: 'pointer',
                                padding: 4,
                                display: 'inline-flex',
                              }}
                            >
                              <IconTrash size={17} />
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )
        )}
      </div>

      {/* Multi-select Sticky Bottom Bar */}
      {isMultiSelecting && selectedIds.size > 0 && (
        <div
          style={{
            position: 'sticky',
            bottom: 64,
            zIndex: 35,
            backgroundColor: 'var(--bar-bg)',
            backdropFilter: 'blur(18px)',
            borderTop: '1px solid var(--border)',
            padding: '10px 16px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <span style={{ fontSize: 14, fontWeight: 500 }}>{selectedIds.size} selected</span>
          <button
            onClick={addSelectedToDashboard}
            style={{
              border: 'none',
              backgroundColor: 'var(--accent)',
              color: 'var(--accent-fg)',
              fontSize: 14,
              fontWeight: 600,
              padding: '9px 16px',
              borderRadius: 999,
              cursor: 'pointer',
            }}
          >
            Add {selectedIds.size} to Dashboard
          </button>
        </div>
      )}

      {showCustomBuilder && (
        <CustomCommandSheet
          vehicleName={activeVehicleName}
          onSave={async (cmd) => {
            await addCustomCommand(cmd);
            setSegment('custom');
          }}
          onClose={() => setShowCustomBuilder(false)}
        />
      )}

      {showFormulaHelp && (
        <div className="ios-sheet-backdrop" onClick={() => setShowFormulaHelp(false)}>
          <div className="ios-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="ios-sheet-header">
              <span style={{ width: 48 }} />
              <span style={{ fontSize: 16, fontWeight: 600 }}>Formula Syntax</span>
              <button
                onClick={() => setShowFormulaHelp(false)}
                style={{
                  border: 'none',
                  background: 'transparent',
                  color: 'var(--accent)',
                  fontSize: 15,
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                Done
              </button>
            </div>
            <div className="ios-sheet-body">
              <div className="ios-section-header" style={{ paddingTop: 0 }}>
                Formula Variables
              </div>
              <div className="ios-card-group" style={{ marginBottom: 16 }}>
                <div className="ios-row" style={{ fontSize: 14 }}>
                  Use A, B, C, D… for response payload bytes.
                </div>
                <div className="ios-row" style={{ fontSize: 14 }}>
                  Use +, -, *, /, and parentheses ( ).
                </div>
              </div>

              <div className="ios-section-header">Examples</div>
              <div className="ios-card-group mono" style={{ fontSize: 12 }}>
                <div className="ios-row">
                  <span>Engine RPM (010C)</span>
                  <span style={{ color: 'var(--text-muted)' }}>((A*256)+B)/4</span>
                </div>
                <div className="ios-row">
                  <span>Coolant Temp (0105)</span>
                  <span style={{ color: 'var(--text-muted)' }}>A-40</span>
                </div>
                <div className="ios-row">
                  <span>Voltage (0142)</span>
                  <span style={{ color: 'var(--text-muted)' }}>((A*256)+B)/1000</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
