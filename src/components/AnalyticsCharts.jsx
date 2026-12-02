import React, { useMemo } from 'react';
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  BarElement,
  ArcElement,
  PointElement,
  Title,
  Tooltip,
  Legend
} from 'chart.js';
import { Bar, Doughnut, Scatter } from 'react-chartjs-2';
import { clusterExpenseRecords } from '../utils/maintenanceOptimizer';
import VehicleMultiSelect from './VehicleMultiSelect';
import { formatMonthUA } from '../utils/dateFormat';

ChartJS.register(
  CategoryScale,
  LinearScale,
  BarElement,
  ArcElement,
  PointElement,
  Title,
  Tooltip,
  Legend
);

const PALETTE = ['#2563eb', '#16a34a', '#d97706', '#dc2626', '#7c3aed', '#0891b2'];

export default function AnalyticsCharts({
  vehicles,
  activeVehicleId,
  selectedVehicleIds,
  onChangeSelectedVehicles,
  records
}) {
  const categoryStats = useMemo(() => {
    const map = new Map();
    for (const r of records) {
      const name = r.category_name || 'Інше';
      map.set(name, (map.get(name) || 0) + (Number(r.total_cost) || 0));
    }
    return { labels: Array.from(map.keys()), values: Array.from(map.values()) };
  }, [records]);

  const monthlyStats = useMemo(() => {
    const map = new Map();
    for (const r of records) {
      const monthKey = (r.service_date || '').slice(0, 7) || 'Невідомо';
      const entry = map.get(monthKey) || { parts: 0, labor: 0 };
      entry.parts += Number(r.parts_cost) || 0;
      entry.labor += Number(r.labor_cost) || 0;
      map.set(monthKey, entry);
    }
    const sortedKeys = Array.from(map.keys()).sort();
    return {
      labels: sortedKeys.map(formatMonthUA),
      parts: sortedKeys.map((k) => map.get(k).parts),
      labor: sortedKeys.map((k) => map.get(k).labor)
    };
  }, [records]);

  // Розрахунок економіки з поавтомобільним сумуванням пробігу (коректно для 1..N авто)
  const summary = useMemo(() => {
    const total = records.reduce((s, r) => s + (Number(r.total_cost) || 0), 0);
    const parts = records.reduce((s, r) => s + (Number(r.parts_cost) || 0), 0);
    const labor = records.reduce((s, r) => s + (Number(r.labor_cost) || 0), 0);
    const avgCheck = records.length > 0 ? total / records.length : 0;

    const byVehicle = new Map();
    for (const r of records) {
      const list = byVehicle.get(r.vehicle_id) || [];
      list.push(r);
      byVehicle.set(r.vehicle_id, list);
    }

    let totalSpanKm = 0;
    for (const [, vRecords] of byVehicle.entries()) {
      const mileages = vRecords.map((r) => Number(r.mileage_at_service) || 0);
      const currentKm = Number(vRecords[0]?.current_mileage) || 0;
      const maxKm = Math.max(...mileages, currentKm);
      const minKm = Math.min(...mileages);
      if (maxKm > minKm) totalSpanKm += maxKm - minKm;
    }

    return {
      total,
      partsShare: total > 0 ? ((parts / total) * 100).toFixed(1) : '0.0',
      laborShare: total > 0 ? ((labor / total) * 100).toFixed(1) : '0.0',
      avgCheck,
      costPerKm: totalSpanKm > 0 ? total / totalSpanKm : 0
    };
  }, [records]);

  const expenseClusters = useMemo(() => {
    return clusterExpenseRecords(records, { maxK: 3, seed: 42 });
  }, [records]);

  const selectedVehiclesLabel = useMemo(() => {
    const chosen = vehicles.filter((v) => selectedVehicleIds.includes(v.id));
    if (chosen.length === 1) return `${chosen[0].make} ${chosen[0].model}`;
    return `Вибірка з ${chosen.length} авто`;
  }, [vehicles, selectedVehicleIds]);

  const doughnutData = {
    labels: categoryStats.labels,
    datasets: [
      {
        data: categoryStats.values,
        backgroundColor: categoryStats.labels.map((_, idx) => PALETTE[idx % PALETTE.length]),
        borderWidth: 1
      }
    ]
  };

  const barData = {
    labels: monthlyStats.labels,
    datasets: [
      { label: 'Запчастини (грн)', data: monthlyStats.parts, backgroundColor: '#2563eb' },
      { label: 'Роботи СТО (грн)', data: monthlyStats.labor, backgroundColor: '#0ea5e9' }
    ]
  };

  const barOptions = {
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: { position: 'bottom' },
      title: { display: true, text: 'Помісячна динаміка витрат на ТО (грн)' }
    },
    scales: {
      x: { stacked: true },
      y: { stacked: true, beginAtZero: true }
    }
  };

  const expenseScatterData = {
    datasets: expenseClusters.clusters.map((cluster, idx) => ({
      label: `Кластер витрат #${idx + 1} (${cluster.items.length} оп.)`,
      data: cluster.items.map((item) => ({
        x: Number(item.mileage_at_service) || 0,
        y: Number(item.total_cost) || 0,
        title: item.operation_title,
        vehicle: item.vehicle_make ? `${item.vehicle_make} ${item.vehicle_model}` : ''
      })),
      backgroundColor: PALETTE[idx % PALETTE.length],
      pointRadius: 7
    }))
  };

  const expenseScatterOptions = {
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: { position: 'bottom' },
      title: {
        display: true,
        text: `Кластеризація історичних витрат (K=${expenseClusters.optimalK}, Silhouette=${expenseClusters.silhouetteScore})`
      },
      tooltip: {
        callbacks: {
          label: (ctx) => {
            const p = ctx.raw;
            const prefix = p.vehicle ? `[${p.vehicle}] ` : '';
            return `${prefix}${p.title}: ${p.x.toLocaleString('uk-UA')} км — ${p.y} грн`;
          }
        }
      }
    },
    scales: {
      x: { title: { display: true, text: 'Пробіг на момент ТО (км)' } },
      y: { beginAtZero: true, title: { display: true, text: 'Загальна вартість операції (грн)' } }
    }
  };

  return (
    <div>
      <VehicleMultiSelect
        vehicles={vehicles}
        selectedIds={selectedVehicleIds}
        activeVehicleId={activeVehicleId}
        onChange={onChangeSelectedVehicles}
        title="Автомобілі у вибірці фінансової аналітики та кластеризації витрат"
      />

      {records.length === 0 ? (
        <div className="card">
          <h2 className="section-title">Аналітика витрат — {selectedVehiclesLabel}</h2>
          <p className="empty-state">
            Для обраних автомобілів немає записів ТО. Додайте записи на вкладці «Журнал ТО та витрат».
          </p>
        </div>
      ) : (
        <>
          <div className="card">
            <h2 className="section-title">Зведена економіка експлуатації — {selectedVehiclesLabel}</h2>
            <div className="kpi-strip">
              <div className="kpi-box kpi-accent">
                <span className="kpi-label">Загальні витрати</span>
                <span className="kpi-value">
                  {summary.total.toLocaleString('uk-UA', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} грн
                </span>
              </div>
              <div className="kpi-box">
                <span className="kpi-label">Середній чек ТО</span>
                <span className="kpi-value">
                  {summary.avgCheck.toLocaleString('uk-UA', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} грн
                </span>
              </div>
              <div className="kpi-box">
                <span className="kpi-label">Співвідношення Запчастини / Роботи</span>
                <span className="kpi-value">{summary.partsShare}% / {summary.laborShare}%</span>
              </div>
              <div className="kpi-box">
                <span className="kpi-label">Питома вартість ТО (грн/км)</span>
                <span className="kpi-value">{summary.costPerKm.toFixed(2)} грн/км</span>
              </div>
            </div>

            <div className="charts-grid-2">
              <div className="chart-box">
                <Doughnut
                  data={doughnutData}
                  options={{
                    responsive: true,
                    maintainAspectRatio: false,
                    plugins: {
                      legend: { position: 'bottom' },
                      title: { display: true, text: 'Структура витрат за категоріями ТО (грн)' }
                    }
                  }}
                />
              </div>
              <div className="chart-box">
                <Bar data={barData} options={barOptions} />
              </div>
            </div>
          </div>

          <div className="card">
            <h2 className="section-title">Кластерний аналіз історичних витрат (K-Means++)</h2>
            <p className="subtitle" style={{ marginBottom: '12px' }}>
              Сегментація виконаних операцій за ознаками «Пробіг» та «Загальна вартість» (WCSS: {expenseClusters.wcss}, Silhouette Score: {expenseClusters.silhouetteScore})
            </p>
            <div className="chart-box">
              <Scatter data={expenseScatterData} options={expenseScatterOptions} />
            </div>
          </div>
        </>
      )}
    </div>
  );
}