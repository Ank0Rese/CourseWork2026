import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Chart as ChartJS,
  LinearScale,
  PointElement,
  Tooltip,
  Legend,
  Title
} from 'chart.js';
import { Scatter } from 'react-chartjs-2';
import { IpcService } from '../services/IpcService';
import { buildOptimizedMaintenancePlan } from '../utils/maintenanceOptimizer';
import { formatDateUA } from '../utils/dateFormat';
import PartSubtypeSelector from './PartSubtypeSelector';
import VehicleMultiSelect from './VehicleMultiSelect';

ChartJS.register(LinearScale, PointElement, Tooltip, Legend, Title);

const CLUSTER_COLORS = [
  { bg: 'rgba(220, 38, 38, 0.78)', border: '#b91c1c' },
  { bg: 'rgba(217, 119, 6, 0.78)', border: '#b45309' },
  { bg: 'rgba(37, 99, 235, 0.78)', border: '#1d4ed8' },
  { bg: 'rgba(22, 163, 74, 0.78)', border: '#15803d' }
];

const getTodayIso = () => new Date().toISOString().split('T')[0];

const STATUS_LABELS = {
  OVERDUE: { text: 'Прострочено', className: 'badge-overdue' },
  DUE_SOON: { text: 'Скоро ТО', className: 'badge-soon' },
  PLANNED: { text: 'Планово', className: 'badge-planned' }
};

export default function MaintenancePlan({
  vehicle,
  vehicleRecords,
  vehicles,
  selectedVehicleIds,
  onChangeSelectedVehicles,
  categories,
  partSubtypes,
  schedules,
  onSchedulesChanged
}) {
  const formCardRef = useRef(null);
  const [selectedKMode, setSelectedKMode] = useState('auto');
  const [editingSchedule, setEditingSchedule] = useState(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);
  const [feedback, setFeedback] = useState(null);
  const [form, setForm] = useState({
    category_id: '',
    part_subtype_id: '',
    task_name: '',
    last_service_date: getTodayIso(),
    last_service_mileage: '',
    interval_km: 10000,
    interval_months: 12,
    estimated_cost: ''
  });

  const applySubtypeDefaults = (sub, prevForm) => {
    if (!sub) return prevForm;
    const matchedRecord =
      vehicleRecords.find((r) => r.part_subtype_id === sub.id) ||
      vehicleRecords.find((r) => r.category_id === sub.category_id && !r.part_subtype_id);

    const resolvedCost =
      matchedRecord && Number(matchedRecord.total_cost) > 0
        ? matchedRecord.total_cost
        : sub.default_estimated_cost;

    return {
      ...prevForm,
      category_id: String(sub.category_id),
      part_subtype_id: String(sub.id),
      task_name: sub.name,
      interval_km: sub.default_interval_km,
      interval_months: sub.default_interval_months,
      estimated_cost: String(resolvedCost),
      last_service_date: matchedRecord ? matchedRecord.service_date : prevForm.last_service_date,
      last_service_mileage: matchedRecord
        ? String(matchedRecord.mileage_at_service)
        : vehicle
          ? String(vehicle.current_mileage)
          : prevForm.last_service_mileage
    };
  };

  useEffect(() => {
    if (editingSchedule || categories.length === 0 || partSubtypes.length === 0) return;
    if (!form.category_id) {
      const firstSub = partSubtypes.find((s) => s.category_id === categories[0].id);
      if (firstSub) {
        setForm((prev) => applySubtypeDefaults(firstSub, prev));
      }
    }
  }, [categories, partSubtypes, editingSchedule]);

  useEffect(() => {
    if (editingSchedule || !vehicle) return;
    const activeSub = partSubtypes.find((s) => String(s.id) === String(form.part_subtype_id));
    if (activeSub) {
      setForm((prev) => applySubtypeDefaults(activeSub, prev));
    } else {
      setForm((prev) => ({ ...prev, last_service_mileage: String(vehicle.current_mileage) }));
    }
  }, [vehicle?.id]);

  const handleSelectCategory = (cat) => {
    const firstSub = partSubtypes.find((s) => s.category_id === cat.id);
    if (editingSchedule) {
      setForm((prev) => ({
        ...prev,
        category_id: String(cat.id),
        part_subtype_id: firstSub ? String(firstSub.id) : ''
      }));
      return;
    }

    if (firstSub) {
      setForm((prev) => applySubtypeDefaults(firstSub, prev));
    } else {
      setForm((prev) => ({
        ...prev,
        category_id: String(cat.id),
        part_subtype_id: '',
        interval_km: cat.default_interval_km || prev.interval_km,
        interval_months: cat.default_interval_months || prev.interval_months
      }));
    }
  };

  const handleSelectSubtype = (sub) => {
    if (editingSchedule) {
      setForm((prev) => ({
        ...prev,
        category_id: String(sub.category_id),
        part_subtype_id: String(sub.id)
      }));
      return;
    }
    setForm((prev) => applySubtypeDefaults(sub, prev));
  };

  const handleStartEdit = (task) => {
    setFeedback(null);
    setConfirmDeleteId(null);
    setEditingSchedule(task);
    setForm({
      category_id: String(task.category_id),
      part_subtype_id: task.part_subtype_id ? String(task.part_subtype_id) : '',
      task_name: task.task_name || '',
      last_service_date: task.last_service_date || getTodayIso(),
      last_service_mileage: String(task.last_service_mileage ?? 0),
      interval_km: task.interval_km || 10000,
      interval_months: task.interval_months || 12,
      estimated_cost: String(task.estimated_cost ?? 0)
    });
    formCardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleCancelEdit = () => {
    setEditingSchedule(null);
    setFeedback(null);
    if (categories.length > 0 && partSubtypes.length > 0) {
      const firstSub = partSubtypes.find((s) => s.category_id === categories[0].id);
      if (firstSub) {
        setForm((prev) => applySubtypeDefaults(firstSub, prev));
      }
    }
  };

  const handleSubmitSchedule = async (e) => {
    e.preventDefault();
    if (!vehicle) return;
    setFeedback(null);

    if (!form.task_name.trim() || !form.category_id) {
      setFeedback({ type: 'error', text: 'Оберіть категорію, підтип деталі та назву роботи.' });
      return;
    }

    const payload = {
      category_id: Number(form.category_id),
      part_subtype_id: form.part_subtype_id ? Number(form.part_subtype_id) : null,
      task_name: form.task_name.trim(),
      last_service_date: form.last_service_date,
      last_service_mileage: Number(form.last_service_mileage) || 0,
      interval_km: Number(form.interval_km) || 10000,
      interval_months: Number(form.interval_months) || 12,
      estimated_cost: Number(form.estimated_cost) || 0
    };

    try {
      if (editingSchedule) {
        await IpcService.updateMaintenanceSchedule({ id: editingSchedule.id, ...payload });
        setEditingSchedule(null);
        setFeedback({
          type: 'ok',
          text: `Регламент «${payload.task_name}» оновлено. Кластеризацію перераховано.`
        });
      } else {
        await IpcService.saveMaintenanceSchedule({ vehicle_id: vehicle.id, ...payload });
        setFeedback({
          type: 'ok',
          text: `Деталь «${payload.task_name}» додано для ${vehicle.make} ${vehicle.model}. Кластеризацію перераховано.`
        });
      }
      await onSchedulesChanged();
    } catch (err) {
      setFeedback({ type: 'error', text: `Помилка збереження регламенту: ${err.message}` });
    }
  };

  const handleDeleteSchedule = async (scheduleId) => {
    try {
      await IpcService.deleteMaintenanceSchedule(scheduleId);
      setConfirmDeleteId(null);
      if (editingSchedule?.id === scheduleId) setEditingSchedule(null);
      await onSchedulesChanged();
    } catch (err) {
      setFeedback({ type: 'error', text: `Помилка видалення: ${err.message}` });
    }
  };

  const plan = useMemo(() => {
    const fixedK = selectedKMode === 'auto' ? null : Number(selectedKMode);
    return buildOptimizedMaintenancePlan(schedules, {
      fixedK,
      maxK: 4,
      seed: 42
    });
  }, [schedules, selectedKMode]);

  const scatterData = useMemo(() => {
    return {
      datasets: plan.visitClusters.map((cluster, idx) => {
        const palette = CLUSTER_COLORS[idx % CLUSTER_COLORS.length];
        return {
          label: `${cluster.label} (${cluster.tasks.length} дет.)`,
          data: cluster.tasks.map((task) => ({
            x: task.remainingDays,
            y: task.wearPercent,
            partLabel: task.partLabel,
            vehicleLabel: task.vehicleLabel,
            cost: task.estimated_cost
          })),
          backgroundColor: palette.bg,
          borderColor: palette.border,
          pointRadius: 7,
          pointHoverRadius: 9
        };
      })
    };
  }, [plan.visitClusters]);

  const scatterOptions = useMemo(
    () => ({
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { position: 'bottom' },
        title: {
          display: true,
          text: 'Простір ознак кластеризації деталей K-Means++ (Залишок днів vs Знос %)'
        },
        tooltip: {
          callbacks: {
            label: (ctx) => {
              const p = ctx.raw;
              return `[${p.vehicleLabel}] ${p.partLabel}: залишок ${p.x} дн., знос ${p.y}%, бюджет ${Number(p.cost || 0).toFixed(0)} грн`;
            }
          }
        }
      },
      scales: {
        x: { title: { display: true, text: 'Прогнозований залишок часу до заміни (дні)' } },
        y: { beginAtZero: true, title: { display: true, text: 'Інтегральний індекс зносу (%)' } }
      }
    }),
    []
  );

  const isMultiVehicle = selectedVehicleIds.length > 1;

  return (
    <div>
      <VehicleMultiSelect
        vehicles={vehicles}
        selectedIds={selectedVehicleIds}
        activeVehicleId={vehicle?.id}
        onChange={onChangeSelectedVehicles}
        title="Автомобілі у вибірці кластеризації деталей та закупівлі"
      />

      {/* Форма додавання / редагування регламентної деталі */}
      <div ref={formCardRef} className={`card ${editingSchedule ? 'card-editing' : ''}`}>
        <div className="table-header-bar" style={{ marginBottom: '12px' }}>
          <h2 className="section-title" style={{ marginBottom: 0 }}>
            {editingSchedule
              ? `Редагування регламентної деталі #${editingSchedule.id} — ${editingSchedule.vehicleLabel}`
              : `Додавання деталі до плану ТО — ${vehicle.make} ${vehicle.model} (${vehicle.license_plate})`}
          </h2>
          {editingSchedule && (
            <button type="button" className="btn btn-secondary btn-sm" onClick={handleCancelEdit}>
              Скасувати редагування
            </button>
          )}
        </div>

        {feedback && (
          <div className={`alert ${feedback.type === 'error' ? 'alert-error' : 'alert-ok'}`}>
            {feedback.text}
          </div>
        )}

        <form onSubmit={handleSubmitSchedule}>
          <PartSubtypeSelector
            categories={categories}
            partSubtypes={partSubtypes}
            selectedCategoryId={form.category_id}
            selectedSubtypeId={form.part_subtype_id}
            onSelectCategory={handleSelectCategory}
            onSelectSubtype={handleSelectSubtype}
            namePrefix="schedule"
          />

          <div className="form-grid-4" style={{ marginTop: '12px' }}>
            <div style={{ gridColumn: 'span 3' }}>
              <label className="field-label">Назва деталі / регламентної операції *</label>
              <input
                type="text"
                className="input-control"
                value={form.task_name}
                onChange={(e) => setForm({ ...form, task_name: e.target.value })}
                required
              />
            </div>
            <div>
              <label className="field-label">Орієнтовний бюджет (грн)</label>
              <input
                type="number"
                min="0"
                step="50"
                className="input-control"
                value={form.estimated_cost}
                onChange={(e) => setForm({ ...form, estimated_cost: e.target.value })}
              />
            </div>
          </div>

          <div className="form-grid-4" style={{ marginTop: '12px' }}>
            <div>
              <label className="field-label">Дата останньої заміни *</label>
              <input
                type="date"
                className="input-control"
                value={form.last_service_date}
                onChange={(e) => setForm({ ...form, last_service_date: e.target.value })}
                required
              />
            </div>
            <div>
              <label className="field-label">Пробіг останньої заміни (км) *</label>
              <input
                type="number"
                min="0"
                className="input-control"
                value={form.last_service_mileage}
                onChange={(e) => setForm({ ...form, last_service_mileage: e.target.value })}
                required
              />
            </div>
            <div>
              <label className="field-label">Регламентний інтервал (км) *</label>
              <input
                type="number"
                min="500"
                className="input-control"
                value={form.interval_km}
                onChange={(e) => setForm({ ...form, interval_km: e.target.value })}
                required
              />
            </div>
            <div>
              <label className="field-label">Регламентний інтервал (міс.) *</label>
              <input
                type="number"
                min="1"
                className="input-control"
                value={form.interval_months}
                onChange={(e) => setForm({ ...form, interval_months: e.target.value })}
                required
              />
            </div>
          </div>

          <div className="form-actions">
            <div className="inline-group">
              {editingSchedule && (
                <button type="button" className="btn btn-secondary" onClick={handleCancelEdit}>
                  Скасувати
                </button>
              )}
              <button type="submit" className="btn btn-primary">
                {editingSchedule ? 'Зберегти зміни' : '+ Додати деталь до плану ТО'}
              </button>
            </div>
          </div>
        </form>
      </div>

      {/* Панель метрик та візуалізації K-Means++ */}
      <div className="card">
        <div className="table-header-bar">
          <div>
            <h2 className="section-title" style={{ marginBottom: '2px' }}>
              Кластеризація деталей ТО (Алгоритм K-Means++)
            </h2>
            <p className="subtitle">
              Вектор ознак: залишок днів до заміни, інтегральний індекс зносу, коефіцієнт критичності деталі
            </p>
          </div>
          <div className="inline-group">
            <label htmlFor="k-selector" className="field-label" style={{ marginBottom: 0 }}>
              Кількість кластерів K:
            </label>
            <select
              id="k-selector"
              className="input-control"
              style={{ width: 'auto' }}
              value={selectedKMode}
              onChange={(e) => setSelectedKMode(e.target.value)}
            >
              <option value="auto">Авто (макс. Silhouette)</option>
              <option value="2">K = 2 кластери</option>
              <option value="3">K = 3 кластери</option>
              <option value="4">K = 4 кластери</option>
            </select>
          </div>
        </div>

        <div className="kpi-strip kpi-strip-5">
          <div className="kpi-box">
            <span className="kpi-label">Деталей у вибірці</span>
            <span className="kpi-value">{plan.metrics.totalTasks}</span>
          </div>
          <div className="kpi-box kpi-accent">
            <span className="kpi-label">Оптимальних кластерів (K)</span>
            <span className="kpi-value">{plan.metrics.optimizedVisits}</span>
          </div>
          <div className="kpi-box kpi-success">
            <span className="kpi-label">Консолідація звернень</span>
            <span className="kpi-value">
              −{plan.metrics.estimatedSavedVisits} ({plan.metrics.visitReductionPercent}%)
            </span>
          </div>
          <div className="kpi-box">
            <span className="kpi-label">Silhouette Score</span>
            <span className="kpi-value">{plan.metrics.silhouetteScore}</span>
          </div>
          <div className="kpi-box">
            <span className="kpi-label">WCSS (SSE)</span>
            <span className="kpi-value">{plan.metrics.wcss}</span>
          </div>
        </div>

        {plan.visitClusters.length === 0 ? (
          <p className="empty-state">
            Додайте деталі для обраних автомобілів вище, щоб сформувати кластери ТО та відомість закупівлі.
          </p>
        ) : (
          <div className="charts-grid-2">
            <div className="chart-box">
              <Scatter data={scatterData} options={scatterOptions} />
            </div>
            <div>
              <h3 className="subform-title">Оцінка оптимальної кількості кластерів (K)</h3>
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Кількість кластерів (K)</th>
                    <th>Silhouette Score [-1; 1]</th>
                    <th>WCSS (Дисперсія)</th>
                    <th>Статус</th>
                  </tr>
                </thead>
                <tbody>
                  {plan.kEvaluations.map((ev) => {
                    const isActive = ev.k === plan.metrics.optimizedVisits;
                    return (
                      <tr key={ev.k} className={isActive ? 'row-highlight' : ''}>
                        <td><strong>K = {ev.k}</strong></td>
                        <td>{ev.silhouetteScore}</td>
                        <td>{ev.wcss}</td>
                        <td>
                          {isActive ? (
                            <span className="status-badge status-ok">Обрано</span>
                          ) : (
                            <span className="subtitle">Альтернатива</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              <p className="op-notes" style={{ marginTop: '10px' }}>
                Значення Silhouette Score ближче до 1.0 вказує на високу щільність деталей усередині кластерів та чітке розділення черговості закупівель.
              </p>
            </div>
          </div>
        )}
      </div>

      {/* Зведена відомість закупівлі деталей для кластера «Термінове ТО» */}
      {plan.urgentProcurement.items.length > 0 && (
        <div className="card procurement-card">
          <div className="table-header-bar">
            <div>
              <h2 className="section-title" style={{ marginBottom: '2px', color: '#991b1b' }}>
                Відомість закупівлі деталей для автомобілів із Терміновим ТО
              </h2>
              <p className="subtitle">
                Автоматична агрегація комплектуючих, віднесених алгоритмом K-Means++ до термінового кластера
              </p>
            </div>
            <div className="procurement-totals">
              <span>Позицій: <strong>{plan.urgentProcurement.summary.uniquePartTypes}</strong></span>
              <span>Одиниць: <strong>{plan.urgentProcurement.summary.totalUnits}</strong></span>
              <span>Авто: <strong>{plan.urgentProcurement.summary.affectedVehicles}</strong></span>
              <span className="procurement-budget">
                Бюджет: <strong>{plan.urgentProcurement.summary.totalBudget.toLocaleString('uk-UA')} грн</strong>
              </span>
            </div>
          </div>

          <div className="table-wrapper">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Підтип деталі до закупівлі</th>
                  <th>Категорія</th>
                  <th>К-сть</th>
                  <th>Для яких автомобілів (знос)</th>
                  <th>Орієнтовна сума</th>
                </tr>
              </thead>
              <tbody>
                {plan.urgentProcurement.items.map((item) => (
                  <tr key={`${item.categoryName}-${item.partName}`}>
                    <td><strong>{item.partName}</strong></td>
                    <td>{item.categoryName}</td>
                    <td className="nowrap">
                      <span className="qty-badge">{item.quantity} шт.</span>
                    </td>
                    <td>
                      <div className="spec-tags">
                        {item.vehicles.map((v, i) => (
                          <span key={`${v.vehicleLabel}-${i}`} className="spec-tag spec-urgent">
                            {v.vehicleLabel} ({v.wearPercent}%)
                          </span>
                        ))}
                      </div>
                    </td>
                    <td className="nowrap">
                      <strong>{item.totalEstimatedCost.toLocaleString('uk-UA')} грн</strong>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Картки сформованих кластерів */}
      {plan.visitClusters.length > 0 && (
        <div className="clusters-grid">
          {plan.visitClusters.map((cluster) => (
            <div
              key={cluster.visitNumber}
              className={`card cluster-card cluster-${cluster.urgencyLevel.toLowerCase()}`}
            >
              <div className="cluster-header">
                <div>
                  <h3 className="cluster-title">{cluster.label}</h3>
                  <p className="subtitle">
                    Рекомендована дата: <strong>{formatDateUA(cluster.recommendedDate)}</strong> (залишок:{' '}
                    {cluster.minRemainingDays >= 0
                      ? `${cluster.minRemainingDays} дн.`
                      : `прострочено на ${Math.abs(cluster.minRemainingDays)} дн.`}
                    )
                  </p>
                </div>
                <div className="cluster-budget">
                  <span className="kpi-label">Бюджет кластера</span>
                  <strong>{cluster.totalEstimatedCost.toLocaleString('uk-UA')} грн</strong>
                </div>
              </div>

              <div className="cluster-tasks">
                {cluster.tasks.map((task) => {
                  const statusMeta = STATUS_LABELS[task.computedStatus] || STATUS_LABELS.PLANNED;
                  const barWidth = Math.min(100, Math.max(4, task.wearPercent));
                  return (
                    <div
                      key={task.id}
                      className={`cluster-task-item ${editingSchedule?.id === task.id ? 'row-highlight' : ''}`}
                    >
                      <div className="task-item-top">
                        <div>
                          {isMultiVehicle && (
                            <span className="vehicle-tag">{task.vehicleLabel}</span>
                          )}
                          <span className="op-title">{task.partLabel}</span>
                          {task.part_subtype_name && task.task_name !== task.part_subtype_name && (
                            <span className="subtitle" style={{ marginLeft: '6px' }}>
                              ({task.task_name})
                            </span>
                          )}
                          <span className={`mini-badge ${statusMeta.className}`}>
                            {statusMeta.text}
                          </span>
                        </div>
                        <div className="inline-group">
                          <span className="nowrap">
                            <strong>{Number(task.estimated_cost || 0).toLocaleString('uk-UA')} грн</strong>
                          </span>
                          {confirmDeleteId === task.id ? (
                            <>
                              <button
                                type="button"
                                className="btn btn-danger btn-sm"
                                onClick={() => handleDeleteSchedule(task.id)}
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
                            </>
                          ) : (
                            <>
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                onClick={() => handleStartEdit(task)}
                              >
                                Ред.
                              </button>
                              <button
                                type="button"
                                className="btn btn-danger-outline btn-sm"
                                onClick={() => setConfirmDeleteId(task.id)}
                              >
                                ×
                              </button>
                            </>
                          )}
                        </div>
                      </div>

                      <div className="wear-bar-track">
                        <div
                          className={`wear-bar-fill fill-${task.computedStatus.toLowerCase()}`}
                          style={{ width: `${barWidth}%` }}
                        />
                      </div>

                      <div className="task-item-meta">
                        <span>Категорія: <strong>{task.category_name}</strong></span>
                        <span>Остання заміна: <strong>{formatDateUA(task.last_service_date)}</strong></span>
                        <span>Знос: <strong>{task.wearPercent}%</strong> ({task.limitingFactor})</span>
                        <span>Залишок: <strong>{task.remainingKm.toLocaleString('uk-UA')} км</strong> / <strong>{task.remainingDays} дн.</strong></span>
                        <span>Пріоритет: <strong>{task.priorityScore}</strong></span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}