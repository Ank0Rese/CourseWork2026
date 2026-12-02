const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  // Керування автомобілями
  getVehicles: () => ipcRenderer.invoke('db:get-vehicles'),
  addVehicle: (vehicleData) => ipcRenderer.invoke('db:add-vehicle', vehicleData),
  updateVehicleMileage: (id, mileage) => ipcRenderer.invoke('db:update-mileage', { id, mileage }),
  deleteVehicle: (vehicleId) => ipcRenderer.invoke('db:delete-vehicle', vehicleId),

  // Довідники категорій та підтипів деталей
  getCategories: () => ipcRenderer.invoke('db:get-categories'),
  getPartSubtypes: () => ipcRenderer.invoke('db:get-part-subtypes'),

  // Записи технічного обслуговування
  getMaintenanceRecords: (vehicleId) => ipcRenderer.invoke('db:get-records', vehicleId),
  getRecordsByVehicles: (vehicleIds) => ipcRenderer.invoke('db:get-records-by-vehicles', vehicleIds),
  addMaintenanceRecord: (recordData) => ipcRenderer.invoke('db:add-record', recordData),
  updateMaintenanceRecord: (recordData) => ipcRenderer.invoke('db:update-record', recordData),
  deleteMaintenanceRecord: (recordId) => ipcRenderer.invoke('db:delete-record', recordId),

  // Планування та кластеризація деталей ТО
  getMaintenanceSchedules: (vehicleId) => ipcRenderer.invoke('db:get-schedules', vehicleId),
  getSchedulesByVehicles: (vehicleIds) => ipcRenderer.invoke('db:get-schedules-by-vehicles', vehicleIds),
  saveMaintenanceSchedule: (scheduleData) => ipcRenderer.invoke('db:save-schedule', scheduleData),
  updateMaintenanceSchedule: (scheduleData) => ipcRenderer.invoke('db:update-schedule', scheduleData),
  deleteMaintenanceSchedule: (scheduleId) => ipcRenderer.invoke('db:delete-schedule', scheduleId)
});