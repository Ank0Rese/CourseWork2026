import React, { useCallback, useEffect, useState } from 'react';
import { IpcService } from './services/IpcService';
import VehicleSelector from './components/VehicleSelector';
import ExpenseForm from './components/ExpenseForm';
import MaintenanceTable from './components/MaintenanceTable';
import MaintenancePlan from './components/MaintenancePlan';
import AnalyticsCharts from './components/AnalyticsCharts';

export default function App() {
  const [vehicles, setVehicles] = useState([]);
  const [selectedVehicleId, setSelectedVehicleId] = useState(null);
  const [analysisVehicleIds, setAnalysisVehicleIds] = useState([]);
  const [categories, setCategories] = useState([]);
  const [partSubtypes, setPartSubtypes] = useState([]);
  const [records, setRecords] = useState([]);
  const [analysisRecords, setAnalysisRecords] = useState([]);
  const [analysisSchedules, setAnalysisSchedules] = useState([]);
  const [activeTab, setActiveTab] = useState('journal');
  const [editingRecord, setEditingRecord] = useState(null);
  const [error, setError] = useState(null);

  const selectedVehicle = vehicles.find((v) => v.id === selectedVehicleId) || null;

  const loadBaseData = useCallback(async (preferredVehicleId = undefined) => {
    try {
      setError(null);
      const [vehiclesData, categoriesData, subtypesData] = await Promise.all([
        IpcService.getVehicles(),
        IpcService.getCategories(),
        IpcService.getPartSubtypes()
      ]);

      setVehicles(vehiclesData);
      setCategories(categoriesData);
      setPartSubtypes(subtypesData);

      setSelectedVehicleId((prevId) => {
        if (preferredVehicleId !== undefined) {
          if (preferredVehicleId === null) return vehiclesData[0]?.id ?? null;
          return preferredVehicleId;
        }
        if (prevId && vehiclesData.some((v) => v.id === prevId)) return prevId;
        return vehiclesData[0]?.id ?? null;
      });

      setAnalysisVehicleIds((prevIds) => {
        const validSet = new Set(vehiclesData.map((v) => v.id));
        const filtered = prevIds.filter((id) => validSet.has(id));

        if (preferredVehicleId && validSet.has(preferredVehicleId) && !filtered.includes(preferredVehicleId)) {
          return [...filtered, preferredVehicleId];
        }
        if (filtered.length > 0) return filtered;
        return vehiclesData.map((v) => v.id);
      });
    } catch (err) {
      setError(err.message);
    }
  }, []);

  const loadActiveVehicleRecords = useCallback(async (vehicleId) => {
    if (!vehicleId) {
      setRecords([]);
      return;
    }
    try {
      const data = await IpcService.getMaintenanceRecords(vehicleId);
      setRecords(data);
    } catch (err) {
      setError(err.message);
    }
  }, []);

  const loadAnalysisData = useCallback(async (vehicleIds) => {
    if (!vehicleIds || vehicleIds.length === 0) {
      setAnalysisRecords([]);
      setAnalysisSchedules([]);
      return;
    }
    try {
      const [recs, scheds] = await Promise.all([
        IpcService.getRecordsByVehicles(vehicleIds),
        IpcService.getSchedulesByVehicles(vehicleIds)
      ]);
      setAnalysisRecords(recs);
      setAnalysisSchedules(scheds);
    } catch (err) {
      setError(err.message);
    }
  }, []);

  useEffect(() => {
    loadBaseData();
  }, [loadBaseData]);

useEffect(() => {
    setEditingRecord(null);
    loadActiveVehicleRecords(selectedVehicleId);
  }, [selectedVehicleId, loadActiveVehicleRecords]);

  useEffect(() => {
    loadAnalysisData(analysisVehicleIds);
  }, [analysisVehicleIds, loadAnalysisData]);

  const handleDataRefresh = async () => {
    await loadBaseData(selectedVehicleId);
    await loadActiveVehicleRecords(selectedVehicleId);
    await loadAnalysisData(analysisVehicleIds);
  };

  return (
    <div className="app-container">
      <header className="app-header">
        <div>
          <h1>Система оптимізації та планування ТО автомобіля</h1>
          <p className="subtitle">
            Облік сервісних витрат, контроль регламенту та інтелектуальне планування візитів на СТО
          </p>
        </div>
        <span className={`status-badge ${error ? 'status-error' : 'status-ok'}`}>
          {error ? 'Помилка сховища даних' : 'Локальна база активна'}
        </span>
      </header>

      {error && <div className="alert alert-error">{error}</div>}

      <VehicleSelector
        vehicles={vehicles}
        selectedVehicle={selectedVehicle}
        onSelectVehicle={setSelectedVehicleId}
        onDataChanged={loadBaseData}
      />

      <nav className="tabs-bar">
        <button
          type="button"
          className={`tab-btn ${activeTab === 'journal' ? 'tab-active' : ''}`}
          onClick={() => setActiveTab('journal')}
        >
          Журнал ТО та витрат
        </button>
        <button
          type="button"
          className={`tab-btn ${activeTab === 'plan' ? 'tab-active' : ''}`}
          onClick={() => setActiveTab('plan')}
        >
          План ТО (Кластеризація деталей)
        </button>
        <button
          type="button"
          className={`tab-btn ${activeTab === 'analytics' ? 'tab-active' : ''}`}
          onClick={() => setActiveTab('analytics')}
        >
          Аналітика та графіки
        </button>
      </nav>

      {!selectedVehicle ? (
        <div className="card">
          <p className="empty-state">
            Додайте перший автомобіль за допомогою кнопки <strong>«+ Додати авто»</strong> вище, щоб розпочати облік технічного обслуговування.
          </p>
        </div>
      ) : (
        <>
          {activeTab === 'journal' && (
            <>
              <ExpenseForm
                vehicle={selectedVehicle}
                categories={categories}
                partSubtypes={partSubtypes}
                editingRecord={editingRecord}
                onCancelEdit={() => setEditingRecord(null)}
                onRecordAdded={handleDataRefresh}
              />
              <MaintenanceTable
                records={records}
                categories={categories}
                editingRecordId={editingRecord?.id ?? null}
                onEditRecord={(rec) => {
                  setEditingRecord(rec);
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                onRecordDeleted={handleDataRefresh}
              />
            </>
          )}

          {activeTab === 'plan' && (
            <MaintenancePlan
              vehicle={selectedVehicle}
              vehicleRecords={records}
              vehicles={vehicles}
              selectedVehicleIds={analysisVehicleIds}
              onChangeSelectedVehicles={setAnalysisVehicleIds}
              categories={categories}
              partSubtypes={partSubtypes}
              schedules={analysisSchedules}
              onSchedulesChanged={() => loadAnalysisData(analysisVehicleIds)}
            />
          )}

          {activeTab === 'analytics' && (
            <AnalyticsCharts
              vehicles={vehicles}
              activeVehicleId={selectedVehicleId}
              selectedVehicleIds={analysisVehicleIds}
              onChangeSelectedVehicles={setAnalysisVehicleIds}
              records={analysisRecords}
            />
          )}
        </>
      )}
    </div>
  );
}