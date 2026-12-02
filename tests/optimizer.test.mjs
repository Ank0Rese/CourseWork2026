import test from 'node:test';
import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import {
  evaluateMaintenanceTask,
  buildOptimizedMaintenancePlan,
  clusterExpenseRecords,
  computeSilhouetteScore
} from '../src/utils/maintenanceOptimizer.js';

const REFERENCE_DATE = new Date('2026-11-19T00:00:00Z');

const FLEET_SCHEDULES = [
  {
    id: 1,
    vehicle_id: 1,
    vehicle_make: 'Toyota',
    vehicle_model: 'Camry',
    license_plate: 'ВС 1111 ОА',
    current_mileage: 80579,
    avg_monthly_mileage: 1100,
    category_name: 'Шиномонтаж та ходова частина',
    part_subtype_name: 'Сезонний шиномонтаж / комплект шин',
    task_name: 'Сезонний шиномонтаж / комплект шин',
    last_service_date: '2026-04-18',
    last_service_mileage: 72910,
    interval_km: 15000,
    interval_months: 6,
    estimated_cost: 1400,
    criticality_weight: 1.3
  },
  {
    id: 2,
    vehicle_id: 1,
    vehicle_make: 'Toyota',
    vehicle_model: 'Camry',
    license_plate: 'ВС 1111 ОА',
    current_mileage: 80579,
    avg_monthly_mileage: 1100,
    category_name: 'Фільтрувальні елементи',
    part_subtype_name: 'Повітряний фільтр двигуна',
    task_name: 'Повітряний фільтр двигуна',
    last_service_date: '2026-02-04',
    last_service_mileage: 70243,
    interval_km: 10000,
    interval_months: 12,
    estimated_cost: 700,
    criticality_weight: 1.2
  },
  {
    id: 3,
    vehicle_id: 1,
    vehicle_make: 'Toyota',
    vehicle_model: 'Camry',
    license_plate: 'ВС 1111 ОА',
    current_mileage: 80579,
    avg_monthly_mileage: 1100,
    category_name: 'Гальмівна система',
    part_subtype_name: 'Передні гальмівні колодки',
    task_name: 'Передні гальмівні колодки',
    last_service_date: '2026-07-22',
    last_service_mileage: 76380,
    interval_km: 30000,
    interval_months: 24,
    estimated_cost: 3600,
    criticality_weight: 1.9
  },
  {
    id: 4,
    vehicle_id: 2,
    vehicle_make: 'Toyota',
    vehicle_model: 'RAV4',
    license_plate: 'BC 7742 KX',
    current_mileage: 114800,
    avg_monthly_mileage: 1400,
    category_name: 'Шиномонтаж та ходова частина',
    part_subtype_name: 'Сезонний шиномонтаж / комплект шин',
    task_name: 'Сезонний шиномонтаж / комплект шин',
    last_service_date: '2026-04-20',
    last_service_mileage: 106100,
    interval_km: 15000,
    interval_months: 6,
    estimated_cost: 1500,
    criticality_weight: 1.3
  },
  {
    id: 5,
    vehicle_id: 2,
    vehicle_make: 'Toyota',
    vehicle_model: 'RAV4',
    license_plate: 'BC 7742 KX',
    current_mileage: 114800,
    avg_monthly_mileage: 1400,
    category_name: 'Моторна олива та змащування',
    part_subtype_name: 'Моторна олива ДВЗ',
    task_name: 'Моторна олива ДВЗ',
    last_service_date: '2026-03-10',
    last_service_mileage: 104200,
    interval_km: 10000,
    interval_months: 12,
    estimated_cost: 3650,
    criticality_weight: 1.5
  },
  {
    id: 6,
    vehicle_id: 2,
    vehicle_make: 'Toyota',
    vehicle_model: 'RAV4',
    license_plate: 'BC 7742 KX',
    current_mileage: 114800,
    avg_monthly_mileage: 1400,
    category_name: 'Механізм ГРМ',
    part_subtype_name: 'Ремінь / ланцюг ГРМ та ролики',
    task_name: 'Ремінь / ланцюг ГРМ та ролики',
    last_service_date: '2024-06-15',
    last_service_mileage: 72000,
    interval_km: 60000,
    interval_months: 48,
    estimated_cost: 11500,
    criticality_weight: 2.0
  }
];

test('Т1. Оцінка зносу деталі за лімітуючим фактором "Пробіг"', () => {
  const res = evaluateMaintenanceTask(FLEET_SCHEDULES[1], null, REFERENCE_DATE);
  assert.equal(res.passedKm, 10336);
  assert.equal(res.remainingKm, -336);
  assert.equal(res.limitingFactor, 'Пробіг');
  assert.equal(res.computedStatus, 'OVERDUE');
});

test('Т2. Оцінка зносу деталі за лімітуючим фактором "Час"', () => {
  const res = evaluateMaintenanceTask(FLEET_SCHEDULES[0], null, REFERENCE_DATE);
  assert.equal(res.limitingFactor, 'Час');
  assert.equal(res.computedStatus, 'OVERDUE');
  assert.ok(res.wearPercent >= 115);
});

test('Т3. Кластеризація K-Means++ для автопарку (2 авто) та детермінованість', () => {
  const planA = buildOptimizedMaintenancePlan(FLEET_SCHEDULES, { referenceDate: REFERENCE_DATE, seed: 42 });
  const planB = buildOptimizedMaintenancePlan(FLEET_SCHEDULES, { referenceDate: REFERENCE_DATE, seed: 42 });

  assert.equal(planA.metrics.totalTasks, 6);
  assert.ok(planA.metrics.optimizedVisits >= 2 && planA.metrics.optimizedVisits <= 4);
  assert.ok(planA.metrics.silhouetteScore > 0.4);
  assert.deepEqual(planA.metrics, planB.metrics);
});

test('Т4. Формування зведеної відомості закупівлі для Термінового ТО', () => {
  const plan = buildOptimizedMaintenancePlan(FLEET_SCHEDULES, { referenceDate: REFERENCE_DATE, seed: 42 });
  const tiresItem = plan.urgentProcurement.items.find(
    (i) => i.partName === 'Сезонний шиномонтаж / комплект шин'
  );

  assert.ok(tiresItem, 'Очікується наявність позиції шиномонтажу у відомості закупівлі');
  assert.equal(tiresItem.quantity, 2);
  assert.equal(tiresItem.totalEstimatedCost, 2900);
  assert.equal(plan.urgentProcurement.summary.affectedVehicles, 2);
});

test('Т5. Обробка граничних випадків (порожня вибірка та 1 деталь)', () => {
  const empty = buildOptimizedMaintenancePlan([]);
  assert.equal(empty.metrics.totalTasks, 0);
  assert.equal(empty.urgentProcurement.items.length, 0);

  const single = buildOptimizedMaintenancePlan([FLEET_SCHEDULES[0]], { referenceDate: REFERENCE_DATE });
  assert.equal(single.metrics.optimizedVisits, 1);
  assert.equal(computeSilhouetteScore([[0, 0]], [0], 1), 0);
});

test('Т6. Кластеризація історичних витрат для вибірки авто', () => {
  const mockRecords = [
    { id: 1, total_cost: 3350, mileage_at_service: 70243 },
    { id: 2, total_cost: 1750, mileage_at_service: 70243 },
    { id: 3, total_cost: 1200, mileage_at_service: 72910 },
    { id: 4, total_cost: 4700, mileage_at_service: 76380 },
    { id: 5, total_cost: 3650, mileage_at_service: 104200 },
    { id: 6, total_cost: 5050, mileage_at_service: 108500 }
  ];
  const res = clusterExpenseRecords(mockRecords, { maxK: 3, seed: 42 });
  assert.ok(res.optimalK >= 2);
  assert.ok(res.silhouetteScore >= -1 && res.silhouetteScore <= 1);
});

test('Т7. Бенчмарк швидкодії та споживання пам’яті K-Means++ (N = 6..500)', () => {
  const sizes = [6, 50, 200, 500];
  const report = [];

  for (const n of sizes) {
    const synthetic = Array.from({ length: n }, (_, i) => {
      const base = FLEET_SCHEDULES[i % FLEET_SCHEDULES.length];
      return {
        ...base,
        id: i + 1,
        last_service_mileage: Math.max(0, base.last_service_mileage - (i % 7) * 800)
      };
    });

    const memBefore = process.memoryUsage().heapUsed;
    const t0 = performance.now();
    const res = buildOptimizedMaintenancePlan(synthetic, {
      referenceDate: REFERENCE_DATE,
      maxK: 4,
      seed: 42
    });
    const elapsedMs = performance.now() - t0;
    const memAfter = process.memoryUsage().heapUsed;

    report.push({
      'Деталей (N)': n,
      'Оптим. K': res.metrics.optimizedVisits,
      'Silhouette': res.metrics.silhouetteScore,
      'Час (мс)': Number(elapsedMs.toFixed(3)),
      'Приріст Heap (КБ)': Number(((memAfter - memBefore) / 1024).toFixed(1))
    });

    assert.ok(elapsedMs < 2000, `Перевищено поріг часу для N=${n}: ${elapsedMs} мс`);
  }

  console.log('\n=== РЕЗУЛЬТАТИ БЕНЧМАРКУ ПРОДУКТИВНОСТІ K-MEANS++ ===');
  console.table(report);
});