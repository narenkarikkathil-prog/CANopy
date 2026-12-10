import React, { useMemo, useState } from 'react';
import { useVehicle } from '../../context/VehicleContext';
import { CsvUploader } from './CsvUploader';
import { CommandLibraryTable } from './CommandLibraryTable';
import { CustomCommandBuilder } from './CustomCommandBuilder';

export const CommandsView: React.FC = () => {
  const { availableCommands } = useVehicle();
  const [subTab, setSubTab] = useState<'library' | 'custom' | 'builder' | 'csv'>('library');
  const customCount = useMemo(
    () => availableCommands.filter((c) => c.isCustom).length,
    [availableCommands]
  );

  return (
    <div className="commands-view-container">
      {/* Sub-navigation tabs */}
      <div className="sub-nav-bar">
        <div className="segmented-control">
          <button
            type="button"
            className={subTab === 'library' ? 'active' : ''}
            onClick={() => setSubTab('library')}
          >
            Signal Library
          </button>
          <button
            type="button"
            className={subTab === 'custom' ? 'active' : ''}
            onClick={() => setSubTab('custom')}
          >
            Custom Commands ({customCount})
          </button>
          <button
            type="button"
            className={subTab === 'builder' ? 'active' : ''}
            onClick={() => setSubTab('builder')}
          >
            Custom Builder
          </button>
          <button
            type="button"
            className={subTab === 'csv' ? 'active' : ''}
            onClick={() => setSubTab('csv')}
          >
            CSV Import
          </button>
        </div>
      </div>

      <div className="sub-view-content">
        {subTab === 'library' && <CommandLibraryTable />}
        {subTab === 'custom' && (
          <CommandLibraryTable customOnly onOpenBuilder={() => setSubTab('builder')} />
        )}
        {subTab === 'builder' && <CustomCommandBuilder />}
        {subTab === 'csv' && <CsvUploader />}
      </div>
    </div>
  );
};
