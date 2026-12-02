import React, { useState, useEffect } from 'react';
import { IpcService } from '../services/IpcService';
import PartSubtypeSelector from './PartSubtypeSelector';

const getTodayIso = () => new Date().toISOString().split('T')[0];

export default function ExpenseForm({
  vehicle,
  categories,
  partSubtypes,
  editingRecord,
  onCancelEdit,
  onRecordAdded
}) {
  const [form, setForm] = useState({
    category_id: '',
    part_subtype_id: '',
    service_date: getTodayIso(),
    mileage_at_service: '',
    operation_title: '',
    parts_cost: '',
    labor_cost: '',
    oil_spec: '',
    filter_type: '',
    tire_specs: '',
    service_station: '',
    notes: ''
  });
  const [feedback, setFeedback] = useState(null);

  // Заповнення форми під час переходу в режим редагування
  useEffect(() => {
    if (editingRecord) {
      setFeedback(null);
      setForm({
        category_id: String(editingRecord.category_id),
        part_subtype_id: editingRecord.part_subtype_id ? String(editingRecord.part_subtype_id) : '',
        service_date: editingRecord.service_date || getTodayIso(),
        mileage_at_service: String(editingRecord.mileage_at_service ?? ''),
        operation_title: editingRecord.operation_title || '',
        parts_cost: editingRecord.parts_cost !== null && editingRecord.parts_cost !== undefined ? String(editingRecord.parts_cost) : '',
        labor_cost: editingRecord.labor_cost !== null && editingRecord.labor_cost !== undefined ? String(editingRecord.labor_cost) : '',
        oil_spec: editingRecord.oil_spec || '',
        filter_type: editingRecord.filter_type || '',
        tire_specs: editingRecord.tire_specs || '',
        service_station: editingRecord.service_station || '',
        notes: editingRecord.notes || ''
      });
    }
  }, [editingRecord]);

  // Початкова ініціалізація для режиму додавання
  useEffect(() => {
    if (editingRecord || categories.length === 0) return;
    setForm((prev) => {
      const catId = prev.category_id || String(categories[0].id);
      const firstSub = partSubtypes.find((s) => String(s.category_id) === String(catId));
      const subId = prev.part_subtype_id || (firstSub ? String(firstSub.id) : '');
      return {
        ...prev,
        category_id: catId,
        part_subtype_id: subId,
        mileage_at_service: vehicle ? String(vehicle.current_mileage) : prev.mileage_at_service
      };
    });
  }, [vehicle, categories, partSubtypes, editingRecord]);

  const resetToNewMode = (keepContext = true, lastMileage = null) => {
    const defaultCatId = categories[0] ? String(categories[0].id) : '';
    const firstSub = partSubtypes.find((s) => String(s.category_id) === defaultCatId);

    setForm((prev) => ({
      category_id: keepContext ? prev.category_id : defaultCatId,
      part_subtype_id: keepContext ? prev.part_subtype_id : firstSub ? String(firstSub.id) : '',
      service_date: keepContext ? prev.service_date : getTodayIso(),
      mileage_at_service:
        lastMileage !== null
          ? String(lastMileage)
          : vehicle
            ? String(vehicle.current_mileage)
            : '',
      operation_title: '',
      parts_cost: '',
      labor_cost: '',
      oil_spec: '',
      filter_type: '',
      tire_specs: '',
      service_station: keepContext ? prev.service_station : '',
      notes: ''
    }));
  };

  const handleSelectCategory = (cat) => {
    const firstSub = partSubtypes.find((s) => s.category_id === cat.id);
    setForm((prev) => {
      const shouldAutoTitle = !editingRecord && (!prev.operation_title || prev.operation_title.startsWith('Заміна: '));
      return {
        ...prev,
        category_id: String(cat.id),
        part_subtype_id: firstSub ? String(firstSub.id) : '',
        operation_title: shouldAutoTitle && firstSub ? `Заміна: ${firstSub.name}` : prev.operation_title
      };
    });
  };

  const handleSelectSubtype = (sub) => {
    setForm((prev) => {
      const shouldAutoTitle = !editingRecord && (!prev.operation_title || prev.operation_title.startsWith('Заміна: '));
      return {
        ...prev,
        part_subtype_id: String(sub.id),
        operation_title: shouldAutoTitle ? `Заміна: ${sub.name}` : prev.operation_title
      };
    });
  };

  const handleCancel = () => {
    setFeedback(null);
    resetToNewMode(false);
    onCancelEdit();
  };

  const totalPreview = (Number(form.parts_cost) || 0) + (Number(form.labor_cost) || 0);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!vehicle) return;
    setFeedback(null);

    if (!form.operation_title.trim() || !form.category_id) {
      setFeedback({ type: 'error', text: 'Оберіть категорію та вкажіть назву виконаної операції.' });
      return;
    }

    const usedMileage = Number(form.mileage_at_service) || vehicle.current_mileage;
    const payload = {
      vehicle_id: vehicle.id,
      category_id: Number(form.category_id),
      part_subtype_id: form.part_subtype_id ? Number(form.part_subtype_id) : null,
      service_date: form.service_date,
      mileage_at_service: usedMileage,
      operation_title: form.operation_title.trim(),
      parts_cost: Number(form.parts_cost) || 0,
      labor_cost: Number(form.labor_cost) || 0,
      oil_spec: form.oil_spec.trim() || null,
      filter_type: form.filter_type.trim() || null,
      tire_specs: form.tire_specs.trim() || null,
      service_station: form.service_station.trim() || null,
      notes: form.notes.trim() || null
    };

    try {
      if (editingRecord) {
        await IpcService.updateMaintenanceRecord({ id: editingRecord.id, ...payload });
        resetToNewMode(false);
        onCancelEdit();
        setFeedback({ type: 'ok', text: 'Зміни у записі ТО успішно збережено.' });
      } else {
        await IpcService.addMaintenanceRecord(payload);
        resetToNewMode(true, Math.max(vehicle.current_mileage, usedMileage));
        setFeedback({ type: 'ok', text: 'Запис ТО збережено. Дата, пробіг та СТО залишені для наступного запису.' });
      }
      await onRecordAdded();
    } catch (err) {
      setFeedback({ type: 'error', text: `Помилка збереження запису: ${err.message}` });
    }
  };

  return (
    <div className={`card ${editingRecord ? 'card-editing' : ''}`}>
      <div className="table-header-bar" style={{ marginBottom: '12px' }}>
        <h2 className="section-title" style={{ marginBottom: 0 }}>
          {editingRecord
            ? `Редагування запису ТО #${editingRecord.id} — ${vehicle.make} ${vehicle.model}`
            : `Реєстрація виконаного ТО та витрат — ${vehicle.make} ${vehicle.model} (${vehicle.license_plate})`}
        </h2>
        {editingRecord && (
          <button type="button" className="btn btn-secondary btn-sm" onClick={handleCancel}>
            Скасувати редагування
          </button>
        )}
      </div>

      {feedback && (
        <div className={`alert ${feedback.type === 'error' ? 'alert-error' : 'alert-ok'}`}>
          {feedback.text}
        </div>
      )}

      <form onSubmit={handleSubmit}>
        <PartSubtypeSelector
          categories={categories}
          partSubtypes={partSubtypes}
          selectedCategoryId={form.category_id}
          selectedSubtypeId={form.part_subtype_id}
          onSelectCategory={handleSelectCategory}
          onSelectSubtype={handleSelectSubtype}
          namePrefix="expense"
        />

        <div className="form-grid-3" style={{ marginTop: '12px' }}>
          <div>
            <label className="field-label">Дата обслуговування *</label>
            <input
              type="date"
              className="input-control"
              value={form.service_date}
              onChange={(e) => setForm({ ...form, service_date: e.target.value })}
              required
            />
          </div>
          <div>
            <label className="field-label">Пробіг на момент ТО (км) *</label>
            <input
              type="number"
              min="0"
              className="input-control"
              value={form.mileage_at_service}
              onChange={(e) => setForm({ ...form, mileage_at_service: e.target.value })}
              required
            />
          </div>
          <div>
            <label className="field-label">СТО / Виконавець</label>
            <input
              type="text"
              className="input-control"
              placeholder="Напр., Bosch Car Service"
              value={form.service_station}
              onChange={(e) => setForm({ ...form, service_station: e.target.value })}
            />
          </div>
        </div>

        <div className="form-grid-3" style={{ marginTop: '12px' }}>
          <div>
            <label className="field-label">Назва операції *</label>
            <input
              type="text"
              className="input-control"
              placeholder="Напр., Заміна передніх гальмівних колодок"
              value={form.operation_title}
              onChange={(e) => setForm({ ...form, operation_title: e.target.value })}
              required
            />
          </div>
          <div>
            <label className="field-label">Вартість запчастин (грн)</label>
            <input
              type="number"
              min="0"
              step="0.01"
              className="input-control"
              placeholder="0.00"
              value={form.parts_cost}
              onChange={(e) => setForm({ ...form, parts_cost: e.target.value })}
            />
          </div>
          <div>
            <label className="field-label">Вартість робіт (грн)</label>
            <input
              type="number"
              min="0"
              step="0.01"
              className="input-control"
              placeholder="0.00"
              value={form.labor_cost}
              onChange={(e) => setForm({ ...form, labor_cost: e.target.value })}
            />
          </div>
        </div>

        <div className="form-grid-3" style={{ marginTop: '12px' }}>
          <div>
            <label className="field-label">Специфікація оливи</label>
            <input
              type="text"
              className="input-control"
              placeholder="SAE 0W-20, API SP, 4.5 л"
              value={form.oil_spec}
              onChange={(e) => setForm({ ...form, oil_spec: e.target.value })}
            />
          </div>
          <div>
            <label className="field-label">Замінені фільтри</label>
            <input
              type="text"
              className="input-control"
              placeholder="Масляний, повітряний, салону"
              value={form.filter_type}
              onChange={(e) => setForm({ ...form, filter_type: e.target.value })}
            />
          </div>
          <div>
            <label className="field-label">Параметри шин</label>
            <input
              type="text"
              className="input-control"
              placeholder="235/45 R18, Зимові, 2.3 Bar"
              value={form.tire_specs}
              onChange={(e) => setForm({ ...form, tire_specs: e.target.value })}
            />
          </div>
        </div>

        <div style={{ marginTop: '12px' }}>
          <label className="field-label">Примітки</label>
          <input
            type="text"
            className="input-control"
            placeholder="Додаткові технічні деталі або артикули запчастин"
            value={form.notes}
            onChange={(e) => setForm({ ...form, notes: e.target.value })}
          />
        </div>

        <div className="form-footer">
          <div className="total-preview">
            Загальна сума витрат: <strong>{totalPreview.toLocaleString('uk-UA', { minimumFractionDigits: 2 })} грн</strong>
          </div>
          <div className="inline-group">
            {editingRecord && (
              <button type="button" className="btn btn-secondary" onClick={handleCancel}>
                Скасувати
              </button>
            )}
            <button type="submit" className="btn btn-primary">
              {editingRecord ? 'Зберегти зміни' : 'Додати запис ТО'}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}