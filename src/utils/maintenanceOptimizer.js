const DAYS_PER_MONTH = 30.4375;

/**
 * Детермінований генератор псевдовипадкових чисел (Mulberry32)
 * Забезпечує відтворюваність ініціалізації K-Means++ під час тестування.
 */
function createSeededRandom(seed = 42) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Евклідова відстань між двома векторами ознак
 */
export function euclideanDistance(vecA, vecB) {
  let sumSq = 0;
  for (let i = 0; i < vecA.length; i += 1) {
    const diff = vecA[i] - vecB[i];
    sumSq += diff * diff;
  }
  return Math.sqrt(sumSq);
}

/**
 * Min-Max нормалізація матриці ознак у діапазон [0; 1] з урахуванням ваг
 */
export function normalizeFeatureMatrix(rawVectors, weights = null) {
  if (!rawVectors.length) return { normalized: [], bounds: [] };

  const dims = rawVectors[0].length;
  const bounds = Array.from({ length: dims }, (_, d) => {
    let min = Infinity;
    let max = -Infinity;
    for (const vec of rawVectors) {
      if (vec[d] < min) min = vec[d];
      if (vec[d] > max) max = vec[d];
    }
    return { min, max, range: max - min };
  });

  const normalized = rawVectors.map((vec) =>
    vec.map((val, d) => {
      const weight = weights && weights[d] !== undefined ? weights[d] : 1.0;
      const scaled = bounds[d].range === 0 ? 0 : (val - bounds[d].min) / bounds[d].range;
      return scaled * weight;
    })
  );

  return { normalized, bounds };
}

/**
 * Ініціалізація центроїдів методом K-Means++ (ймовірність пропорційна D(x)^2)
 */
function initCentroidsKMeansPP(vectors, k, rand) {
  const n = vectors.length;
  const firstIdx = Math.floor(rand() * n);
  const centroids = [[...vectors[firstIdx]]];

  while (centroids.length < k) {
    const distSqList = vectors.map((vec) => {
      let minDistSq = Infinity;
      for (const centroid of centroids) {
        const d = euclideanDistance(vec, centroid);
        const dSq = d * d;
        if (dSq < minDistSq) minDistSq = dSq;
      }
      return minDistSq;
    });

    const totalDistSq = distSqList.reduce((acc, v) => acc + v, 0);

    if (totalDistSq === 0) {
      centroids.push([...vectors[centroids.length % n]]);
      continue;
    }

    let threshold = rand() * totalDistSq;
    let chosenIdx = n - 1;
    for (let i = 0; i < n; i += 1) {
      threshold -= distSqList[i];
      if (threshold <= 0) {
        chosenIdx = i;
        break;
      }
    }
    centroids.push([...vectors[chosenIdx]]);
  }

  return centroids;
}

/**
 * Алгоритм кластеризації K-Means++
 */
export function runKMeansPlusPlus(vectors, { k = 2, maxIterations = 100, seed = 42 } = {}) {
  const n = vectors.length;
  const dims = vectors[0].length;
  const rand = createSeededRandom(seed);

  let centroids = initCentroidsKMeansPP(vectors, k, rand);
  let assignments = new Array(n).fill(-1);
  let iterations = 0;

  for (let iter = 0; iter < maxIterations; iter += 1) {
    iterations = iter + 1;
    let changed = false;

    for (let i = 0; i < n; i += 1) {
      let bestCluster = 0;
      let bestDist = Infinity;
      for (let c = 0; c < k; c += 1) {
        const dist = euclideanDistance(vectors[i], centroids[c]);
        if (dist < bestDist) {
          bestDist = dist;
          bestCluster = c;
        }
      }
      if (assignments[i] !== bestCluster) {
        assignments[i] = bestCluster;
        changed = true;
      }
    }

    if (!changed) break;

    const sums = Array.from({ length: k }, () => new Array(dims).fill(0));
    const counts = new Array(k).fill(0);

    for (let i = 0; i < n; i += 1) {
      const c = assignments[i];
      counts[c] += 1;
      for (let d = 0; d < dims; d += 1) {
        sums[c][d] += vectors[i][d];
      }
    }

    for (let c = 0; c < k; c += 1) {
      if (counts[c] > 0) {
        centroids[c] = sums[c].map((val) => val / counts[c]);
      } else {
        let farthestIdx = 0;
        let maxDist = -1;
        for (let i = 0; i < n; i += 1) {
          const dist = euclideanDistance(vectors[i], centroids[assignments[i]]);
          if (dist > maxDist) {
            maxDist = dist;
            farthestIdx = i;
          }
        }
        centroids[c] = [...vectors[farthestIdx]];
      }
    }
  }

  let wcss = 0;
  for (let i = 0; i < n; i += 1) {
    const dist = euclideanDistance(vectors[i], centroids[assignments[i]]);
    wcss += dist * dist;
  }

  return {
    assignments,
    centroids,
    wcss: Number(wcss.toFixed(4)),
    iterations
  };
}

/**
 * Коефіцієнт силуету (Silhouette Score) для оцінки якості розбиття [-1; 1]
 */
export function computeSilhouetteScore(vectors, assignments, k) {
  const n = vectors.length;
  if (k <= 1 || n <= 2) return 0;

  const clusterMembers = Array.from({ length: k }, () => []);
  for (let i = 0; i < n; i += 1) {
    clusterMembers[assignments[i]].push(i);
  }

  let totalScore = 0;

  for (let i = 0; i < n; i += 1) {
    const ownClusterId = assignments[i];
    const ownMembers = clusterMembers[ownClusterId];

    if (ownMembers.length <= 1) {
      totalScore += 0;
      continue;
    }

    let sumOwnDist = 0;
    for (const j of ownMembers) {
      if (j !== i) sumOwnDist += euclideanDistance(vectors[i], vectors[j]);
    }
    const a = sumOwnDist / (ownMembers.length - 1);

    let b = Infinity;
    for (let c = 0; c < k; c += 1) {
      if (c === ownClusterId || clusterMembers[c].length === 0) continue;
      let sumOtherDist = 0;
      for (const j of clusterMembers[c]) {
        sumOtherDist += euclideanDistance(vectors[i], vectors[j]);
      }
      const meanOtherDist = sumOtherDist / clusterMembers[c].length;
      if (meanOtherDist < b) b = meanOtherDist;
    }

    if (b === Infinity) {
      totalScore += 0;
    } else {
      const denom = Math.max(a, b);
      totalScore += denom === 0 ? 0 : (b - a) / denom;
    }
  }

  return Number((totalScore / n).toFixed(4));
}

/**
 * Базова функція кластеризації методом K-Means++ з автоматичним вибором K за Silhouette Score
 */
export function clusterWithKMeans(
  items,
  { featureExtractor, weights = null, fixedK = null, maxK = 5, seed = 42 }
) {
  if (!Array.isArray(items) || items.length === 0) {
    return {
      optimalK: 0,
      silhouetteScore: 0,
      wcss: 0,
      kEvaluations: [],
      clusters: []
    };
  }

  const rawVectors = items.map(featureExtractor);
  const { normalized } = normalizeFeatureMatrix(rawVectors, weights);

  if (items.length === 1 || fixedK === 1) {
    return {
      optimalK: 1,
      silhouetteScore: 0,
      wcss: 0,
      kEvaluations: [{ k: 1, silhouetteScore: 0, wcss: 0 }],
      clusters: [
        {
          clusterIndex: 0,
          centroid: normalized[0],
          items: items.map((item, idx) => ({
            ...item,
            featureVector: rawVectors[idx],
            normalizedVector: normalized[idx],
            clusterIndex: 0
          }))
        }
      ]
    };
  }

  const upperK = Math.min(maxK, items.length - 1);
  const candidateKs =
    fixedK !== null
      ? [Math.max(1, Math.min(fixedK, items.length))]
      : items.length === 2
        ? [1, 2]
        : Array.from({ length: Math.max(1, upperK - 1) }, (_, idx) => idx + 2);

  let bestResult = null;
  const kEvaluations = [];

  for (const k of candidateKs) {
    if (k === 1) {
      const centroid = normalized[0].map(
        (_, d) => normalized.reduce((s, v) => s + v[d], 0) / normalized.length
      );
      const wcss = normalized.reduce((s, v) => s + euclideanDistance(v, centroid) ** 2, 0);
      const evalEntry = { k: 1, silhouetteScore: 0, wcss: Number(wcss.toFixed(4)) };
      kEvaluations.push(evalEntry);
      if (!bestResult) {
        bestResult = {
          k: 1,
          assignments: new Array(items.length).fill(0),
          centroids: [centroid],
          wcss: evalEntry.wcss,
          silhouetteScore: 0
        };
      }
      continue;
    }

    const res = runKMeansPlusPlus(normalized, { k, seed });
    const silhouetteScore = computeSilhouetteScore(normalized, res.assignments, k);
    kEvaluations.push({ k, silhouetteScore, wcss: res.wcss });

    if (
      !bestResult ||
      silhouetteScore > bestResult.silhouetteScore ||
      (silhouetteScore === bestResult.silhouetteScore && res.wcss < bestResult.wcss)
    ) {
      bestResult = { k, ...res, silhouetteScore };
    }
  }

  const grouped = Array.from({ length: bestResult.k }, (_, idx) => ({
    clusterIndex: idx,
    centroid: bestResult.centroids[idx],
    items: []
  }));

  items.forEach((item, idx) => {
    const cId = bestResult.assignments[idx];
    grouped[cId].items.push({
      ...item,
      featureVector: rawVectors[idx],
      normalizedVector: normalized[idx],
      clusterIndex: cId
    });
  });

  const nonEmptyClusters = grouped.filter((g) => g.items.length > 0);

  return {
    optimalK: nonEmptyClusters.length,
    silhouetteScore: bestResult.silhouetteScore,
    wcss: bestResult.wcss,
    kEvaluations,
    clusters: nonEmptyClusters
  };
}

// ============================================================================
// ДОМЕННА ЛОГІКА ТО: ЗНОС ДЕТАЛЕЙ, КЛАСТЕРИЗАЦІЯ ТА ВІДОМІСТЬ ЗАКУПІВЛІ
// ============================================================================

export function daysBetween(startDateStr, endDate = new Date()) {
  const start = new Date(startDateStr);
  if (Number.isNaN(start.getTime())) return 0;
  return Math.max(0, (endDate.getTime() - start.getTime()) / (1000 * 60 * 60 * 24));
}

function addDaysToIso(baseDate, daysToAdd) {
  const result = new Date(baseDate.getTime() + daysToAdd * 24 * 60 * 60 * 1000);
  return result.toISOString().split('T')[0];
}

/**
 * Оцінка фізичного зносу конкретної деталі / вузла для її автомобіля
 */
export function evaluateMaintenanceTask(schedule, vehicleOverride = null, referenceDate = new Date()) {
  const currentMileage =
    Number(vehicleOverride?.current_mileage ?? schedule.current_mileage) || 0;
  const avgMonthlyMileage = Math.max(
    100,
    Number(vehicleOverride?.avg_monthly_mileage ?? schedule.avg_monthly_mileage) || 1000
  );
  const avgDailyMileage = avgMonthlyMileage / DAYS_PER_MONTH;

  const lastMileage = Number(schedule.last_service_mileage) || 0;
  const intervalKm = Math.max(1, Number(schedule.interval_km));
  const intervalMonths = Math.max(1, Number(schedule.interval_months));
  const criticality = Number(schedule.criticality_weight) || 1.0;

  const passedKm = Math.max(0, currentMileage - lastMileage);
  const wearByKm = passedKm / intervalKm;
  const remainingKm = Math.round(intervalKm - passedKm);

  const passedDays = daysBetween(schedule.last_service_date, referenceDate);
  const intervalDays = intervalMonths * DAYS_PER_MONTH;
  const wearByTime = passedDays / intervalDays;
  const remainingDaysByTime = Math.round(intervalDays - passedDays);
  const remainingDaysByMileage = Math.round(remainingKm / avgDailyMileage);

  const wearIndex = Math.max(wearByKm, wearByTime);
  const wearPercent = Math.round(wearIndex * 100);
  const effectiveRemainingDays = Math.min(remainingDaysByTime, remainingDaysByMileage);
  const limitingFactor = wearByKm >= wearByTime ? 'Пробіг' : 'Час';
  const priorityScore = Number((wearIndex * criticality).toFixed(3));

  let computedStatus = 'PLANNED';
  if (wearIndex >= 1.0) {
    computedStatus = 'OVERDUE';
  } else if (wearIndex >= 0.85 || effectiveRemainingDays <= 30) {
    computedStatus = 'DUE_SOON';
  }

  const make = vehicleOverride?.make ?? schedule.vehicle_make ?? '';
  const model = vehicleOverride?.model ?? schedule.vehicle_model ?? '';
  const plate = vehicleOverride?.license_plate ?? schedule.license_plate ?? '';
  const vehicleLabel = make
    ? `${make} ${model}${plate ? ` (${plate})` : ''}`
    : `Авто #${schedule.vehicle_id}`;

  const partLabel = schedule.part_subtype_name || schedule.task_name;

  return {
    ...schedule,
    vehicleLabel,
    partLabel,
    passedKm,
    remainingKm,
    remainingDays: effectiveRemainingDays,
    predictedDueDate: addDaysToIso(referenceDate, effectiveRemainingDays),
    wearByKm: Number(wearByKm.toFixed(3)),
    wearByTime: Number(wearByTime.toFixed(3)),
    wearIndex: Number(wearIndex.toFixed(3)),
    wearPercent,
    priorityScore,
    limitingFactor,
    computedStatus
  };
}

/**
 * Формування зведеної відомості закупівлі деталей для кластерів із «Терміновим ТО»
 */
function buildUrgentProcurementList(visitClusters) {
  const urgentTasks = visitClusters
    .filter((c) => c.urgencyLevel === 'HIGH')
    .flatMap((c) => c.tasks);

  if (urgentTasks.length === 0) {
    return {
      items: [],
      summary: { uniquePartTypes: 0, totalUnits: 0, totalBudget: 0, affectedVehicles: 0 }
    };
  }

  const groupedByPart = new Map();
  const vehicleSet = new Set();

  for (const task of urgentTasks) {
    const key = `${task.category_name}::${task.partLabel}`;
    vehicleSet.add(task.vehicleLabel);

    const existing = groupedByPart.get(key) || {
      partName: task.partLabel,
      categoryName: task.category_name,
      quantity: 0,
      totalEstimatedCost: 0,
      vehicles: [],
      maxWearPercent: 0
    };

    existing.quantity += 1;
    existing.totalEstimatedCost = Number(
      (existing.totalEstimatedCost + (Number(task.estimated_cost) || 0)).toFixed(2)
    );
    existing.maxWearPercent = Math.max(existing.maxWearPercent, task.wearPercent);
    existing.vehicles.push({
      vehicleLabel: task.vehicleLabel,
      taskName: task.task_name,
      wearPercent: task.wearPercent,
      estimatedCost: Number(task.estimated_cost) || 0
    });

    groupedByPart.set(key, existing);
  }

  const items = Array.from(groupedByPart.values()).sort(
    (a, b) => b.quantity - a.quantity || b.maxWearPercent - a.maxWearPercent
  );

  const totalBudget = Number(
    items.reduce((sum, item) => sum + item.totalEstimatedCost, 0).toFixed(2)
  );

  return {
    items,
    summary: {
      uniquePartTypes: items.length,
      totalUnits: urgentTasks.length,
      totalBudget,
      affectedVehicles: vehicleSet.size
    }
  };
}

/**
 * Кластеризація деталей ТО методом K-Means++ для 1..N автомобілів
 * Вектор ознак: [залишок днів, індекс зносу, коефіцієнт критичності вузла]
 */
export function buildOptimizedMaintenancePlan(schedules, vehicleOrOptions = null, maybeOptions = {}) {
  const isSingleVehicle =
    vehicleOrOptions &&
    typeof vehicleOrOptions === 'object' &&
    'current_mileage' in vehicleOrOptions;
  const vehicleOverride = isSingleVehicle ? vehicleOrOptions : null;
  const options = isSingleVehicle ? maybeOptions : vehicleOrOptions || {};

  if (!Array.isArray(schedules) || schedules.length === 0) {
    return {
      evaluatedTasks: [],
      visitClusters: [],
      kEvaluations: [],
      urgentProcurement: {
        items: [],
        summary: { uniquePartTypes: 0, totalUnits: 0, totalBudget: 0, affectedVehicles: 0 }
      },
      metrics: {
        totalTasks: 0,
        optimizedVisits: 0,
        estimatedSavedVisits: 0,
        visitReductionPercent: 0,
        silhouetteScore: 0,
        wcss: 0
      }
    };
  }

  const referenceDate = options.referenceDate || new Date();
  const evaluatedTasks = schedules.map((task) =>
    evaluateMaintenanceTask(task, vehicleOverride, referenceDate)
  );

  const mlResult = clusterWithKMeans(evaluatedTasks, {
    featureExtractor: (t) => [t.remainingDays, t.wearIndex, Number(t.criticality_weight) || 1.0],
    weights: options.weights || [1.0, 1.0, 0.5],
    fixedK: options.fixedK ?? null,
    maxK: options.maxK || 4,
    seed: options.seed || 42
  });

  const visitClusters = mlResult.clusters
    .map((cluster) => {
      const sortedTasks = [...cluster.items].sort((a, b) => b.priorityScore - a.priorityScore);
      const minRemainingDays = Math.min(...sortedTasks.map((t) => t.remainingDays));
      const avgWearPercent = Math.round(
        sortedTasks.reduce((s, t) => s + t.wearPercent, 0) / sortedTasks.length
      );
      const totalEstimatedCost = Number(
        sortedTasks.reduce((s, t) => s + (Number(t.estimated_cost) || 0), 0).toFixed(2)
      );
      const hasUrgent = sortedTasks.some(
        (t) => t.computedStatus === 'OVERDUE' || t.computedStatus === 'DUE_SOON'
      );

      return {
        clusterId: cluster.clusterIndex,
        recommendedDate: sortedTasks.reduce(
          (earliest, t) => (t.remainingDays < earliest.remainingDays ? t : earliest),
          sortedTasks[0]
        ).predictedDueDate,
        minRemainingDays,
        avgWearPercent,
        totalEstimatedCost,
        urgencyLevel: hasUrgent ? 'HIGH' : avgWearPercent >= 60 ? 'MEDIUM' : 'LOW',
        tasks: sortedTasks
      };
    })
    .sort((a, b) => a.minRemainingDays - b.minRemainingDays)
    .map((cluster, idx) => ({
      ...cluster,
      visitNumber: idx + 1,
      label:
        cluster.urgencyLevel === 'HIGH'
          ? `Кластер №${idx + 1}: Термінове ТО (до закупівлі)`
          : cluster.urgencyLevel === 'MEDIUM'
            ? `Кластер №${idx + 1}: Середньострокове планове ТО`
            : `Кластер №${idx + 1}: Довгостроковий регламент`
    }));

  const urgentProcurement = buildUrgentProcurementList(visitClusters);

  const totalTasks = evaluatedTasks.length;
  const optimizedVisits = visitClusters.length;
  const estimatedSavedVisits = Math.max(0, totalTasks - optimizedVisits);
  const visitReductionPercent =
    totalTasks > 0 ? Number(((estimatedSavedVisits / totalTasks) * 100).toFixed(1)) : 0;

  return {
    evaluatedTasks: [...evaluatedTasks].sort((a, b) => b.priorityScore - a.priorityScore),
    visitClusters,
    kEvaluations: mlResult.kEvaluations,
    urgentProcurement,
    metrics: {
      totalTasks,
      optimizedVisits,
      estimatedSavedVisits,
      visitReductionPercent,
      silhouetteScore: mlResult.silhouetteScore,
      wcss: mlResult.wcss
    }
  };
}

/**
 * Кластеризація історичних витрат ТО методом K-Means++ для 1..N автомобілів
 * Вектор ознак: [загальна вартість, пробіг на момент ТО]
 */
export function clusterExpenseRecords(records, options = {}) {
  return clusterWithKMeans(records, {
    featureExtractor: (r) => [Number(r.total_cost) || 0, Number(r.mileage_at_service) || 0],
    weights: options.weights || [1.0, 0.7],
    fixedK: options.fixedK ?? null,
    maxK: options.maxK || 4,
    seed: options.seed || 42
  });
}