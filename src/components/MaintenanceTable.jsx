import React, { useMemo, useState } from 'react';
import { IpcService } from '../services/IpcService';
import { formatDateUA } from '../utils/dateFormat';

export default function MaintenanceTable({
  records,
  categories,
  editingRecordId,
  onEditRecord,
  onRecordDeleted
}) {
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);

  const filteredRecords = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return records.filter((rec) => {
      const matchesCat = categoryFilter === 'ALL' || String(rec.category_id) === categoryFilter;
      if (!matchesCat) return false;
      if (!q) return true;
      const haystack = [
        rec.operation_title,
        rec.category_name,
        rec.part_subtype_name,
        rec.oil_spec,
        rec.filter_type,
        rec.tire_specs,
        rec.service_station,
        rec.notes
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [records, categoryFilter, searchQuery]);

  const totals = useMemo(() => {
    return filteredRecords.reduce(
      (acc, r) => ({
        parts: acc.parts + (Number(r.parts_cost) || 0),
        labor: acc.labor + (Number(r.labor_cost) || 0),
        total: acc.total + (Number(r.total_cost) || 0)
      }),
      { parts: 0, labor: 0, total: 0 }
    );
  }, [filteredRecords]);

  const handleDelete = async (recordId) => {
    await IpcService.deleteMaintenanceRecord(recordId);
    setConfirmDeleteId(null);
    await onRecordDeleted();
  };

  return (
    <div className="card">
      <div className="table-header-bar">
        <h2 className="section-title" style={{ marginBottom: 0 }}>
          Журнал технічного обслуговування ({filteredRecords.length})
        </h2>
        <div className="table-filters">
          <select
            className="input-control"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
          >
            <option value="ALL">Усі категорії</option>
            {categories.map((c) => (
              <option key={c.id} value={String(c.id)}>
                {c.name}
              </option>
            ))}
          </select>
          <input
            type="text"
            className="input-control"
            placeholder="Пошук за назвою, деталлю, оливою, шинами..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
        </div>
      </div>

      <div className="kpi-strip">
        <div className="kpi-box">
          <span className="kpi-label">Кількість операцій</span>
          <span className="kpi-value">{filteredRecords.length}</span>
        </div>
        <div className="kpi-box">
          <span className="kpi-label">Запчастини</span>
          <span className="kpi-value">{totals.parts.toLocaleString('uk-UA', { minimumFractionDigits: 2 })} грн</span>
        </div>
        <div className="kpi-box">
          <span className="kpi-label">Роботи СТО</span>
          <span className="kpi-value">{totals.labor.toLocaleString('uk-UA', { minimumFractionDigits: 2 })} грн</span>
        </div>
        <div className="kpi-box kpi-accent">
          <span className="kpi-label">Разом витрат</span>
          <span className="kpi-value">{totals.total.toLocaleString('uk-UA', { minimumFractionDigits: 2 })} грн</span>
        </div>
      </div>

      {filteredRecords.length === 0 ? (
        <p className="empty-state">Записів технічного обслуговування за обраним фільтром немає.</p>
      ) : (
        <div className="table-wrapper">
          <table className="data-table">
            <thead>
              <tr>
                <th>Дата</th>
                <th>Пробіг</th>
                <th>Категорія</th>
                <th>Операція та технічні специфікації</th>
                <th>Запчастини</th>
                <th>Роботи</th>
                <th>Разом</th>
                <th>Дії</th>
              </tr>
            </thead>
            <tbody>
              {filteredRecords.map((rec) => (
                <tr key={rec.id} className={editingRecordId === rec.id ? 'row-highlight' : ''}>
                  <td className="nowrap">{formatDateUA(rec.service_date)}</td>
                  <td className="nowrap">{Number(rec.mileage_at_service).toLocaleString('uk-UA')} км</td>
                  <td>{rec.category_name}</td>
                  <td>
                    <div className="op-title">{rec.operation_title}</div>
                    <div className="spec-tags">
                      {rec.part_subtype_name && <span className="spec-tag spec-part">Деталь: {rec.part_subtype_name}</span>}
                      {rec.oil_spec && <span className="spec-tag">Олива: {rec.oil_spec}</span>}
                      {rec.filter_type && <span className="spec-tag">Фільтри: {rec.filter_type}</span>}
                      {rec.tire_specs && <span className="spec-tag">Шини: {rec.tire_specs}</span>}
                      {rec.service_station && <span className="spec-tag spec-muted">СТО: {rec.service_station}</span>}
                    </div>
                    {rec.notes && <div className="op-notes">{rec.notes}</div>}
                  </td>
                  <td className="nowrap">{Number(rec.parts_cost).toFixed(2)} грн</td>
                  <td className="nowrap">{Number(rec.labor_cost).toFixed(2)} грн</td>
                  <td className="nowrap"><strong>{Number(rec.total_cost).toFixed(2)} грн</strong></td>
                  <td className="nowrap">
                    {confirmDeleteId === rec.id ? (
                      <div className="inline-group">
                        <button
                          type="button"
                          className="btn btn-danger btn-sm"
                          onClick={() => handleDelete(rec.id)}
                        >
                          Так
                        </button>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => setConfirmDeleteId(null)}
                        >
                          Ні
                        </button>
                      </div>
                    ) : (
                      <div className="inline-group">
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => onEditRecord(rec)}
                        >
                          Ред.
                        </button>
                        <button
                          type="button"
                          className="btn btn-danger-outline btn-sm"
                          onClick={() => setConfirmDeleteId(rec.id)}
                        >
                          Видалити
                        </button>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}