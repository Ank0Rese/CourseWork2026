import React from 'react';

export default function VehicleMultiSelect({
  vehicles,
  selectedIds,
  activeVehicleId,
  onChange,
  title = 'Вибірка автомобілів для аналізу'
}) {
  if (!vehicles || vehicles.length === 0) return null;

  const toggleVehicle = (vehicleId) => {
    const exists = selectedIds.includes(vehicleId);
    if (exists && selectedIds.length === 1) return;
    const nextIds = exists
      ? selectedIds.filter((id) => id !== vehicleId)
      : [...selectedIds, vehicleId];
    onChange(nextIds);
  };

  const selectAll = () => onChange(vehicles.map((v) => v.id));
  const selectActiveOnly = () => {
    const targetId = activeVehicleId || vehicles[0].id;
    onChange([targetId]);
  };

  return (
    <div className="card multiselect-card">
      <div className="multiselect-header">
        <div>
          <span className="field-label" style={{ marginBottom: 0 }}>
            {title} (обрано {selectedIds.length} з {vehicles.length})
          </span>
        </div>
        <div className="inline-group">
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={selectAll}
            disabled={selectedIds.length === vehicles.length}
          >
            Обрати всі ({vehicles.length})
          </button>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={selectActiveOnly}
            disabled={selectedIds.length === 1 && selectedIds[0] === activeVehicleId}
          >
            Лише активне
          </button>
        </div>
      </div>

      <div className="checkbox-pills">
        {vehicles.map((v) => {
          const isSelected = selectedIds.includes(v.id);
          return (
            <label
              key={v.id}
              className={`checkbox-pill ${isSelected ? 'checkbox-pill-active' : ''}`}
            >
              <input
                type="checkbox"
                checked={isSelected}
                onChange={() => toggleVehicle(v.id)}
              />
              <span>
                {v.make} {v.model} ({v.license_plate})
              </span>
            </label>
          );
        })}
      </div>
    </div>
  );
}