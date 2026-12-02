const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const db = require('../database/db');

let mainWindow = null;

/**
 * Створення головного вікна десктопного застосунку
 */
function createMainWindow() {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 1024,
    minHeight: 700,
    title: 'Система оптимізації та планування ТО автомобіля',
    backgroundColor: '#f4f6f8',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    }
  });

  // У режимі розробки завантажуємо сервер Vite, у production — зібраний index.html
  const isDev = !app.isPackaged;
  if (isDev) {
    mainWindow.loadURL('http://localhost:5173');
    mainWindow.webContents.openDevTools({ mode: 'detach' });
  } else {
    mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

/**
 * Реєстрація обробників міжпроцесної взаємодії (IPC Handlers)
 */
function registerIpcHandlers() {
  // Отримання списку автомобілів
  ipcMain.handle('db:get-vehicles', async () => {
    return await db.all('SELECT * FROM vehicles ORDER BY id DESC');
  });

 // Додавання нового автомобіля (з перетворенням порожнього VIN на NULL)
  ipcMain.handle('db:add-vehicle', async (event, vehicle) => {
    const {
      make, model, year, vin_code, license_plate,
      engine_type, current_mileage, avg_monthly_mileage
    } = vehicle;
    const normalizedVin = vin_code && vin_code.trim() !== '' ? vin_code.trim().toUpperCase() : null;

    const result = await db.run(
      `INSERT INTO vehicles 
       (make, model, year, vin_code, license_plate, engine_type, current_mileage, avg_monthly_mileage) 
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        make.trim(),
        model.trim(),
        Number(year),
        normalizedVin,
        license_plate.trim().toUpperCase(),
        engine_type,
        Number(current_mileage) || 0,
        Number(avg_monthly_mileage) || 1000
      ]
    );
    return { id: result.lastID, ...vehicle, vin_code: normalizedVin };
  });

  // Видалення автомобіля (записи ТО та плани видаляються каскадно через ON DELETE CASCADE)
  ipcMain.handle('db:delete-vehicle', async (event, vehicleId) => {
    return await db.run('DELETE FROM vehicles WHERE id = ?', [vehicleId]);
  });
  
  // Оновлення поточного пробігу авто
  ipcMain.handle('db:update-mileage', async (event, { id, mileage }) => {
    return await db.run(
      'UPDATE vehicles SET current_mileage = ? WHERE id = ? AND current_mileage <= ?',
      [mileage, id, mileage]
    );
  });

  // Отримання категорій витрат
  ipcMain.handle('db:get-categories', async () => {
    return await db.all('SELECT * FROM expense_categories ORDER BY id ASC');
  });

  // Отримання довідника підтипів деталей
  ipcMain.handle('db:get-part-subtypes', async () => {
    return await db.all('SELECT * FROM part_subtypes ORDER BY category_id ASC, id ASC');
  });
  
  // Отримання записів ТО для одного авто
  ipcMain.handle('db:get-records', async (event, vehicleId) => {
    return await db.all(
      `SELECT r.*,
              c.name AS category_name,
              c.criticality_weight,
              p.name AS part_subtype_name
       FROM maintenance_records r
       JOIN expense_categories c ON r.category_id = c.id
       LEFT JOIN part_subtypes p ON r.part_subtype_id = p.id
       WHERE r.vehicle_id = ?
       ORDER BY r.service_date DESC, r.mileage_at_service DESC`,
      [vehicleId]
    );
  });

  // Отримання записів ТО для довільної вибірки автомобілів (від 1 до N)
  ipcMain.handle('db:get-records-by-vehicles', async (event, vehicleIds) => {
    const ids = (Array.isArray(vehicleIds) ? vehicleIds : [])
      .map(Number)
      .filter((id) => Number.isInteger(id) && id > 0);
    if (ids.length === 0) return [];

    const placeholders = ids.map(() => '?').join(', ');
    return await db.all(
      `SELECT r.*,
              v.make AS vehicle_make,
              v.model AS vehicle_model,
              v.license_plate,
              v.current_mileage,
              c.name AS category_name,
              c.criticality_weight,
              p.name AS part_subtype_name
       FROM maintenance_records r
       JOIN vehicles v ON r.vehicle_id = v.id
       JOIN expense_categories c ON r.category_id = c.id
       LEFT JOIN part_subtypes p ON r.part_subtype_id = p.id
       WHERE r.vehicle_id IN (${placeholders})
       ORDER BY r.service_date DESC, r.mileage_at_service DESC`,
      ids
    );
  });

  // Додавання запису ТО з автооновленням пробігу та планувальника
  ipcMain.handle('db:add-record', async (event, record) => {
    const {
      vehicle_id, category_id, part_subtype_id, service_date, mileage_at_service,
      operation_title, parts_cost, labor_cost, oil_spec,
      filter_type, tire_specs, service_station, notes
    } = record;

    const subtypeId = part_subtype_id ? Number(part_subtype_id) : null;

    const insertResult = await db.run(
      `INSERT INTO maintenance_records (
        vehicle_id, category_id, part_subtype_id, service_date, mileage_at_service,
        operation_title, parts_cost, labor_cost, oil_spec,
        filter_type, tire_specs, service_station, notes
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        vehicle_id, category_id, subtypeId, service_date, mileage_at_service,
        operation_title, parts_cost || 0, labor_cost || 0, oil_spec || null,
        filter_type || null, tire_specs || null, service_station || null, notes || null
      ]
    );

    await db.run(
      'UPDATE vehicles SET current_mileage = MAX(current_mileage, ?) WHERE id = ?',
      [mileage_at_service, vehicle_id]
    );

    if (subtypeId) {
      await db.run(
        `UPDATE maintenance_schedules
         SET last_service_date = ?, last_service_mileage = ?, status = 'PLANNED'
         WHERE vehicle_id = ? AND part_subtype_id = ?`,
        [service_date, mileage_at_service, vehicle_id, subtypeId]
      );
    } else {
      await db.run(
        `UPDATE maintenance_schedules
         SET last_service_date = ?, last_service_mileage = ?, status = 'PLANNED'
         WHERE vehicle_id = ? AND category_id = ? AND part_subtype_id IS NULL`,
        [service_date, mileage_at_service, vehicle_id, category_id]
      );
    }

    return { id: insertResult.lastID };
  });

  // Редагування існуючого запису ТО
  ipcMain.handle('db:update-record', async (event, record) => {
    const {
      id, vehicle_id, category_id, part_subtype_id, service_date, mileage_at_service,
      operation_title, parts_cost, labor_cost, oil_spec,
      filter_type, tire_specs, service_station, notes
    } = record;

    const subtypeId = part_subtype_id ? Number(part_subtype_id) : null;

    await db.run(
      `UPDATE maintenance_records
       SET category_id = ?, part_subtype_id = ?, service_date = ?, mileage_at_service = ?,
           operation_title = ?, parts_cost = ?, labor_cost = ?, oil_spec = ?,
           filter_type = ?, tire_specs = ?, service_station = ?, notes = ?
       WHERE id = ?`,
      [
        category_id, subtypeId, service_date, mileage_at_service,
        operation_title, parts_cost || 0, labor_cost || 0, oil_spec || null,
        filter_type || null, tire_specs || null, service_station || null, notes || null,
        id
      ]
    );

    if (vehicle_id) {
      await db.run(
        'UPDATE vehicles SET current_mileage = MAX(current_mileage, ?) WHERE id = ?',
        [mileage_at_service, vehicle_id]
      );
    }

    return { id };
  });

  // Видалення запису ТО
  ipcMain.handle('db:delete-record', async (event, recordId) => {
    return await db.run('DELETE FROM maintenance_records WHERE id = ?', [recordId]);
  });

  // Отримання регламентного плану для одного авто
  ipcMain.handle('db:get-schedules', async (event, vehicleId) => {
    return await db.all(
      `SELECT s.*,
              v.make AS vehicle_make,
              v.model AS vehicle_model,
              v.license_plate,
              v.current_mileage,
              v.avg_monthly_mileage,
              c.name AS category_name,
              p.name AS part_subtype_name,
              COALESCE(p.criticality_weight, c.criticality_weight) AS criticality_weight
       FROM maintenance_schedules s
       JOIN vehicles v ON s.vehicle_id = v.id
       JOIN expense_categories c ON s.category_id = c.id
       LEFT JOIN part_subtypes p ON s.part_subtype_id = p.id
       WHERE s.vehicle_id = ?
       ORDER BY s.id ASC`,
      [vehicleId]
    );
  });

  // Отримання регламентних планів для довільної вибірки автомобілів (від 1 до N)
  ipcMain.handle('db:get-schedules-by-vehicles', async (event, vehicleIds) => {
    const ids = (Array.isArray(vehicleIds) ? vehicleIds : [])
      .map(Number)
      .filter((id) => Number.isInteger(id) && id > 0);
    if (ids.length === 0) return [];

    const placeholders = ids.map(() => '?').join(', ');
    return await db.all(
      `SELECT s.*,
              v.make AS vehicle_make,
              v.model AS vehicle_model,
              v.license_plate,
              v.current_mileage,
              v.avg_monthly_mileage,
              c.name AS category_name,
              p.name AS part_subtype_name,
              COALESCE(p.criticality_weight, c.criticality_weight) AS criticality_weight
       FROM maintenance_schedules s
       JOIN vehicles v ON s.vehicle_id = v.id
       JOIN expense_categories c ON s.category_id = c.id
       LEFT JOIN part_subtypes p ON s.part_subtype_id = p.id
       WHERE s.vehicle_id IN (${placeholders})
       ORDER BY s.vehicle_id ASC, s.id ASC`,
      ids
    );
  });

  // Додавання планового регламенту ТО з прив'язкою до підтипу деталі
  ipcMain.handle('db:save-schedule', async (event, schedule) => {
    const {
      vehicle_id, category_id, part_subtype_id, task_name, last_service_date,
      last_service_mileage, interval_km, interval_months, estimated_cost
    } = schedule;

    const subtypeId = part_subtype_id ? Number(part_subtype_id) : null;

    const result = await db.run(
      `INSERT INTO maintenance_schedules (
        vehicle_id, category_id, part_subtype_id, task_name, last_service_date,
        last_service_mileage, interval_km, interval_months, estimated_cost
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        vehicle_id, category_id, subtypeId, task_name, last_service_date,
        last_service_mileage, interval_km, interval_months, estimated_cost || 0
      ]
    );
    return { id: result.lastID };
  });

  // Редагування існуючого регламентного плану ТО
  ipcMain.handle('db:update-schedule', async (event, schedule) => {
    const {
      id, category_id, part_subtype_id, task_name, last_service_date,
      last_service_mileage, interval_km, interval_months, estimated_cost
    } = schedule;

    const subtypeId = part_subtype_id ? Number(part_subtype_id) : null;

    await db.run(
      `UPDATE maintenance_schedules
       SET category_id = ?, part_subtype_id = ?, task_name = ?, last_service_date = ?,
           last_service_mileage = ?, interval_km = ?, interval_months = ?, estimated_cost = ?
       WHERE id = ?`,
      [
        category_id, subtypeId, task_name, last_service_date,
        last_service_mileage, interval_km, interval_months, estimated_cost || 0,
        id
      ]
    );
    return { id };
  });

    // Видалення регламентного плану ТО
  ipcMain.handle('db:delete-schedule', async (event, scheduleId) => {
    return await db.run('DELETE FROM maintenance_schedules WHERE id = ?', [scheduleId]);
  });
}

// Ініціалізація додатку
app.whenReady().then(async () => {
  try {
    await db.connect();
    registerIpcHandlers();
    createMainWindow();
  } catch (err) {
    console.error('[Main Process] Критична помилка ініціалізації:', err);
    app.quit();
  }

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createMainWindow();
    }
  });
});

// Закриття додатку та звільнення ресурсів БД
app.on('window-all-closed', async () => {
  await db.close();
  if (process.platform !== 'darwin') {
    app.quit();
  }
});