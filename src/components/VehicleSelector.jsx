import React, { useState, useEffect } from 'react';
import { IpcService } from '../services/IpcService';

const ENGINE_TYPES = ['Бензин', 'Дизель', 'Гібрид', 'Газ/Бензин', 'Електро'];

const INITIAL_FORM = {
  make: '',
  model: '',
  year: new Date().getFullYear() - 5,
  license_plate: '',
  vin_code: '',
  engine_type: 'Бензин',
  current_mileage: '',
  avg_monthly_mileage: 1000
};

export default function VehicleSelector({
  vehicles,
  selectedVehicle,
  onSelectVehicle,
  onDataChanged
}) {
  const [showAddForm, setShowAddForm] = useState(false);
  const [form, setForm] = useState(INITIAL_FORM);
  const [mileageInput, setMileageInput] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);
  const [feedback, setFeedback] = useState(null);

  useEffect(() => {
    if (selectedVehicle) {
      setMileageInput(String(selectedVehicle.current_mileage));
    } else {
      setMileageInput('');
    }
    setConfirmDeleteId(null);
  }, [selectedVehicle]);

  const handleAddVehicle = async (e) => {
    e.preventDefault();
    setFeedback(null);

    if (!form.make.trim() || !form.model.trim() || !form.license_plate.trim()) {
      setFeedback({ type: 'error', text: 'Заповніть обов’язкові поля: марка, модель та держномер.' });
      return;
    }

    try {
      const created = await IpcService.addVehicle({
        ...form,
        year: Number(form.year),
        current_mileage: Number(form.current_mileage) || 0,
        avg_monthly_mileage: Number(form.avg_monthly_mileage) || 1000
      });
      setForm((prev) => ({
        ...INITIAL_FORM,
        make: prev.make.trim(),
        engine_type: prev.engine_type,
        avg_monthly_mileage: prev.avg_monthly_mileage
      }));
      setShowAddForm(false);
      setFeedback({ type: 'ok', text: `Автомобіль ${created.make} ${created.model} додано.` });
      await onDataChanged(created.id);
    } catch (err) {
      setFeedback({ type: 'error', text: `Помилка збереження: ${err.message}` });
    }
  };

  const handleMileageUpdate = async (e) => {
    e.preventDefault();
    if (!selectedVehicle) return;
    setFeedback(null);

    const newMileage = Number(mileageInput);
    if (Number.isNaN(newMileage) || newMileage < selectedVehicle.current_mileage) {
      setFeedback({
        type: 'error',
        text: `Новий пробіг не може бути меншим за поточний (${selectedVehicle.current_mileage} км).`
      });
      return;
    }

    try {
      await IpcService.updateVehicleMileage(selectedVehicle.id, newMileage);
      setFeedback({ type: 'ok', text: `Пробіг оновлено до ${newMileage.toLocaleString('uk-UA')} км.` });
      await onDataChanged(selectedVehicle.id);
    } catch (err) {
      setFeedback({ type: 'error', text: `Помилка оновлення пробігу: ${err.message}` });
    }
  };

  const handleDeleteVehicle = async (vehicleId) => {
    try {
      await IpcService.deleteVehicle(vehicleId);
      setConfirmDeleteId(null);
      setFeedback({ type: 'ok', text: 'Автомобіль та пов’язані записи видалено.' });
      await onDataChanged(null);
    } catch (err) {
      setFeedback({ type: 'error', text: `Помилка видалення: ${err.message}` });
    }
  };

  return (
    <div className="card">
      <div className="toolbar-row">
        <div className="vehicle-picker">
          <label htmlFor="vehicle-select" className="field-label">
            Активний транспортний засіб
          </label>
          <select
            id="vehicle-select"
            className="input-control"
            value={selectedVehicle ? selectedVehicle.id : ''}
            onChange={(e) => onSelectVehicle(Number(e.target.value))}
            disabled={vehicles.length === 0}
          >
            {vehicles.length === 0 ? (
              <option value="">— Автомобілів не додано —</option>
            ) : (
              vehicles.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.make} {v.model} ({v.year}) — {v.license_plate} [{v.current_mileage.toLocaleString('uk-UA')} км]
                </option>
              ))
            )}
          </select>
        </div>

        {selectedVehicle && (
          <form className="mileage-form" onSubmit={handleMileageUpdate}>
            <label htmlFor="mileage-update" className="field-label">
              Поточний пробіг (км)
            </label>
            <div className="inline-group">
              <input
                id="mileage-update"
                type="number"
                min={selectedVehicle.current_mileage}
                className="input-control"
                value={mileageInput}
                onChange={(e) => setMileageInput(e.target.value)}
              />
              <button type="submit" className="btn btn-secondary">
                Оновити
              </button>
            </div>
          </form>
        )}

        <div className="toolbar-actions">
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              setShowAddForm((prev) => !prev);
              setFeedback(null);
            }}
          >
            {showAddForm ? 'Скасувати' : '+ Додати авто'}
          </button>

          {selectedVehicle && confirmDeleteId !== selectedVehicle.id && (
            <button
              type="button"
              className="btn btn-danger-outline"
              onClick={() => setConfirmDeleteId(selectedVehicle.id)}
            >
              Видалити авто
            </button>
          )}

          {selectedVehicle && confirmDeleteId === selectedVehicle.id && (
            <div className="inline-group">
              <button
                type="button"
                className="btn btn-danger"
                onClick={() => handleDeleteVehicle(selectedVehicle.id)}
              >
                Підтвердити видалення
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setConfirmDeleteId(null)}
              >
                Ні
              </button>
            </div>
          )}
        </div>
      </div>

      {selectedVehicle && (
        <div className="vehicle-meta">
          <span><strong>Двигун:</strong> {selectedVehicle.engine_type}</span>
          <span><strong>Сер. пробіг/міс:</strong> {selectedVehicle.avg_monthly_mileage} км</span>
          {selectedVehicle.vin_code && <span><strong>VIN:</strong> {selectedVehicle.vin_code}</span>}
        </div>
      )}

      {feedback && (
        <div className={`alert ${feedback.type === 'error' ? 'alert-error' : 'alert-ok'}`}>
          {feedback.text}
        </div>
      )}

      {showAddForm && (
        <form className="subform-panel" onSubmit={handleAddVehicle}>
          <h3 className="subform-title">Реєстрація нового автомобіля</h3>
          <div className="form-grid-4">
            <div>
              <label className="field-label">Марка *</label>
              <input
                type="text"
                className="input-control"
                placeholder="Напр., Toyota"
                value={form.make}
                onChange={(e) => setForm({ ...form, make: e.target.value })}
                required
              />
            </div>
            <div>
              <label className="field-label">Модель *</label>
              <input
                type="text"
                className="input-control"
                placeholder="Напр., Camry"
                value={form.model}
                onChange={(e) => setForm({ ...form, model: e.target.value })}
                required
              />
            </div>
            <div>
              <label className="field-label">Рік випуску *</label>
              <input
                type="number"
                min="1950"
                max="2030"
                className="input-control"
                value={form.year}
                onChange={(e) => setForm({ ...form, year: e.target.value })}
                required
              />
            </div>
            <div>
              <label className="field-label">Держномер *</label>
              <input
                type="text"
                className="input-control"
                placeholder="BC 1234 AA"
                value={form.license_plate}
                onChange={(e) => setForm({ ...form, license_plate: e.target.value })}
                required
              />
            </div>
            <div>
              <label className="field-label">Тип двигуна *</label>
              <select
                className="input-control"
                value={form.engine_type}
                onChange={(e) => setForm({ ...form, engine_type: e.target.value })}
              >
                {ENGINE_TYPES.map((t) => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="field-label">Поточний пробіг (км) *</label>
              <input
                type="number"
                min="0"
                className="input-control"
                placeholder="145000"
                value={form.current_mileage}
                onChange={(e) => setForm({ ...form, current_mileage: e.target.value })}
                required
              />
            </div>
            <div>
              <label className="field-label">Сер. пробіг/міс (км)</label>
              <input
                type="number"
                min="100"
                className="input-control"
                value={form.avg_monthly_mileage}
                onChange={(e) => setForm({ ...form, avg_monthly_mileage: e.target.value })}
              />
            </div>
            <div>
              <label className="field-label">VIN-код (опційно)</label>
              <input
                type="text"
                maxLength={17}
                className="input-control"
                placeholder="17 символів"
                value={form.vin_code}
                onChange={(e) => setForm({ ...form, vin_code: e.target.value })}
              />
            </div>
          </div>
          <div className="form-actions">
            <button type="submit" className="btn btn-primary">Зберегти автомобіль</button>
          </div>
        </form>
      )}
    </div>
  );
}