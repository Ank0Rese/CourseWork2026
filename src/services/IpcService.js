const getApi = () => {
  if (!window.electronAPI) {
    throw new Error(
      'Середовище Electron IPC недоступне. Запускайте додаток через десктопне вікно Electron, а не у браузері.'
    );
  }
  return window.electronAPI;
};

export const IpcService = {
  // Автомобілі
  async getVehicles() {
    return await getApi().getVehicles();
  },

  async addVehicle(vehicleData) {
    return await getApi().addVehicle(vehicleData);
  },

  async updateVehicleMileage(id, mileage) {
    return await getApi().updateVehicleMileage(id, mileage);
  },

  async deleteVehicle(vehicleId) {
    return await getApi().deleteVehicle(vehicleId);
  },

  // Довідники категорій та підтипів деталей
  async getCategories() {
    return await getApi().getCategories();
  },

  async getPartSubtypes() {
    return await getApi().getPartSubtypes();
  },

  // Журнал ТО
  async getMaintenanceRecords(vehicleId) {
    return await getApi().getMaintenanceRecords(vehicleId);
  },

  async getRecordsByVehicles(vehicleIds) {
    return await getApi().getRecordsByVehicles(vehicleIds);
  },

  async addMaintenanceRecord(recordData) {
    return await getApi().addMaintenanceRecord(recordData);
  },

async updateMaintenanceRecord(recordData) {
    return await getApi().updateMaintenanceRecord(recordData);
  },

  async deleteMaintenanceRecord(recordId) {
    return await getApi().deleteMaintenanceRecord(recordId);
  },

  // Планування регламентних робіт та деталей
  async getMaintenanceSchedules(vehicleId) {
    return await getApi().getMaintenanceSchedules(vehicleId);
  },

  async getSchedulesByVehicles(vehicleIds) {
    return await getApi().getSchedulesByVehicles(vehicleIds);
  },

  async saveMaintenanceSchedule(scheduleData) {
    return await getApi().saveMaintenanceSchedule(scheduleData);
  },

  async updateMaintenanceSchedule(scheduleData) {
    return await getApi().updateMaintenanceSchedule(scheduleData);
  },

  async deleteMaintenanceSchedule(scheduleId) {
    return await getApi().deleteMaintenanceSchedule(scheduleId);
  }
};