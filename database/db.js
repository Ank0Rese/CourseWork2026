const path = require('path');
const sqlite3 = require('sqlite3').verbose();
const { app } = require('electron');

// Визначення шляху до локального файлу БД у директорії проєкту (для наочності розробки)
// У production-збірці може використовуватись app.getPath('userData')
const dbPath = app.isPackaged
  ? path.join(app.getPath('userData'), 'maintenance_data.db')
  : path.join(__dirname, 'maintenance_data.db');

class DatabaseManager {
  constructor() {
    this.db = null;
  }

  /**
   * Ініціалізація з'єднання з локальною базою даних SQLite
   */
  connect() {
    return new Promise((resolve, reject) => {
      this.db = new sqlite3.Database(dbPath, (err) => {
        if (err) {
          console.error('[SQLite Error] Помилка підключення до БД:', err.message);
          reject(err);
        } else {
          console.log(`[SQLite] Успішне підключення до локальної БД: ${dbPath}`);
          this.initializeSchema()
            .then(() => resolve(this.db))
            .catch((schemaErr) => reject(schemaErr));
        }
      });
    });
  }

  /**
   * Обгортка для виконання SQL-команд модифікації даних (INSERT, UPDATE, DELETE, CREATE)
   */
  run(sql, params = []) {
    return new Promise((resolve, reject) => {
      this.db.run(sql, params, function (err) {
        if (err) {
          console.error('[SQLite Run Error]:', err.message, '\nSQL:', sql);
          reject(err);
        } else {
          resolve({ lastID: this.lastID, changes: this.changes });
        }
      });
    });
  }

  /**
   * Обгортка для отримання одного запису (SELECT ... LIMIT 1)
   */
  get(sql, params = []) {
    return new Promise((resolve, reject) => {
      this.db.get(sql, params, (err, row) => {
        if (err) {
          console.error('[SQLite Get Error]:', err.message);
          reject(err);
        } else {
          resolve(row);
        }
      });
    });
  }

  /**
   * Обгортка для отримання масиву записів (SELECT)
   */
  all(sql, params = []) {
    return new Promise((resolve, reject) => {
      this.db.all(sql, params, (err, rows) => {
        if (err) {
          console.error('[SQLite All Error]:', err.message);
          reject(err);
        } else {
          resolve(rows);
        }
      });
    });
  }

  /**
   * Безпечне додавання колонки до існуючої таблиці без втрати даних
   */
  async ensureColumnExists(tableName, columnName, columnDefinition) {
    const columns = await this.all(`PRAGMA table_info(${tableName})`);
    if (!columns.some((col) => col.name === columnName)) {
      await this.run(`ALTER TABLE ${tableName} ADD COLUMN ${columnName} ${columnDefinition}`);
      console.log(`[SQLite Migration] Додано колонку ${columnName} у таблицю ${tableName}.`);
    }
  }

  /**
   * Створення структури таблиць та початкове наповнення довідників
   */
  async initializeSchema() {
    await this.run('PRAGMA foreign_keys = ON;');

    // 1. Таблиця автомобілів
    await this.run(`
      CREATE TABLE IF NOT EXISTS vehicles (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        make TEXT NOT NULL,
        model TEXT NOT NULL,
        year INTEGER NOT NULL CHECK (year >= 1900 AND year <= 2100),
        vin_code TEXT UNIQUE,
        license_plate TEXT NOT NULL,
        engine_type TEXT NOT NULL,
        current_mileage INTEGER NOT NULL DEFAULT 0 CHECK (current_mileage >= 0),
        avg_monthly_mileage INTEGER DEFAULT 1000 CHECK (avg_monthly_mileage >= 0),
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      );
    `);

    // 2. Таблиця категорій витрат та регламентів
    await this.run(`
      CREATE TABLE IF NOT EXISTS expense_categories (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL UNIQUE,
        description TEXT,
        default_interval_km INTEGER,
        default_interval_months INTEGER,
        criticality_weight REAL DEFAULT 1.0 CHECK (criticality_weight > 0)
      );
    `);

    // 3. Таблиця записів про проведене ТО
    await this.run(`
      CREATE TABLE IF NOT EXISTS maintenance_records (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        vehicle_id INTEGER NOT NULL,
        category_id INTEGER NOT NULL,
        service_date DATE NOT NULL,
        mileage_at_service INTEGER NOT NULL CHECK (mileage_at_service >= 0),
        operation_title TEXT NOT NULL,
        parts_cost REAL NOT NULL DEFAULT 0.0 CHECK (parts_cost >= 0),
        labor_cost REAL NOT NULL DEFAULT 0.0 CHECK (labor_cost >= 0),
        total_cost REAL GENERATED ALWAYS AS (parts_cost + labor_cost) STORED,
        oil_spec TEXT,
        filter_type TEXT,
        tire_specs TEXT,
        service_station TEXT,
        notes TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (vehicle_id) REFERENCES vehicles(id) ON DELETE CASCADE,
        FOREIGN KEY (category_id) REFERENCES expense_categories(id) ON DELETE RESTRICT
      );
    `);

    // 4. Таблиця планових регламентних робіт
    await this.run(`
      CREATE TABLE IF NOT EXISTS maintenance_schedules (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        vehicle_id INTEGER NOT NULL,
        category_id INTEGER NOT NULL,
        task_name TEXT NOT NULL,
        last_service_date DATE NOT NULL,
        last_service_mileage INTEGER NOT NULL CHECK (last_service_mileage >= 0),
        interval_km INTEGER NOT NULL CHECK (interval_km > 0),
        interval_months INTEGER NOT NULL CHECK (interval_months > 0),
        estimated_cost REAL DEFAULT 0.0 CHECK (estimated_cost >= 0),
        status TEXT DEFAULT 'PLANNED' CHECK (status IN ('PLANNED', 'DUE_SOON', 'OVERDUE', 'COMPLETED')),
        FOREIGN KEY (vehicle_id) REFERENCES vehicles(id) ON DELETE CASCADE,
        FOREIGN KEY (category_id) REFERENCES expense_categories(id) ON DELETE RESTRICT
      );
    `);

    // Індекси
    await this.run('CREATE INDEX IF NOT EXISTS idx_records_vehicle_date ON maintenance_records(vehicle_id, service_date DESC);');
    await this.run('CREATE INDEX IF NOT EXISTS idx_records_category ON maintenance_records(category_id);');
    await this.run('CREATE INDEX IF NOT EXISTS idx_schedules_vehicle_status ON maintenance_schedules(vehicle_id, status);');

    await this.seedCategories();
    // 5. Довідник підтипів деталей (ієрархія Категорія -> Підтип деталі)
    await this.run(`
      CREATE TABLE IF NOT EXISTS part_subtypes (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        category_id INTEGER NOT NULL,
        name TEXT NOT NULL,
        default_interval_km INTEGER NOT NULL CHECK (default_interval_km > 0),
        default_interval_months INTEGER NOT NULL CHECK (default_interval_months > 0),
        default_estimated_cost REAL NOT NULL DEFAULT 0 CHECK (default_estimated_cost >= 0),
        criticality_weight REAL NOT NULL DEFAULT 1.0 CHECK (criticality_weight > 0),
        UNIQUE(category_id, name),
        FOREIGN KEY (category_id) REFERENCES expense_categories(id) ON DELETE CASCADE
      );
    `);

    await this.run('CREATE INDEX IF NOT EXISTS idx_subtypes_category ON part_subtypes(category_id);');

    // Міграція існуючих таблиць для прив'язки до підтипу деталі
    await this.ensureColumnExists(
      'maintenance_records',
      'part_subtype_id',
      'INTEGER REFERENCES part_subtypes(id) ON DELETE SET NULL'
    );
    await this.ensureColumnExists(
      'maintenance_schedules',
      'part_subtype_id',
      'INTEGER REFERENCES part_subtypes(id) ON DELETE SET NULL'
    );

    await this.seedPartSubtypes();
  }

  /**
   * Заповнення базових категорій ТО, якщо таблиця порожня
   */
  async seedCategories() {
    const countRow = await this.get('SELECT COUNT(*) as count FROM expense_categories');
    if (countRow && countRow.count === 0) {
      const initialCategories = [
        ['Моторна олива та змащування', 'Заміна оливи ДВЗ та промивка системи', 10000, 12, 1.5],
        ['Фільтрувальні елементи', 'Заміна масляного, повітряного, паливного фільтрів та фільтра салону', 10000, 12, 1.2],
        ['Гальмівна система', 'Заміна гальмівних колодок, дисків та гальмівної рідини', 30000, 24, 1.8],
        ['Механізм ГРМ', 'Заміна ременя/ланцюга ГРМ, роликів та помпи охолодження', 60000, 48, 2.0],
        ['Шиномонтаж та ходова частина', 'Сезонна заміна шин, балансування, розвал-сходження', 15000, 6, 1.3],
        ['Електрообладнання та АКБ', 'Обслуговування акумулятора, свічок запалювання та генератора', 30000, 24, 1.1]
      ];

      for (const cat of initialCategories) {
        await this.run(
          `INSERT INTO expense_categories 
           (name, description, default_interval_km, default_interval_months, criticality_weight) 
           VALUES (?, ?, ?, ?, ?)`,
          cat
        );
      }
      console.log('[SQLite] Базові категорії ТО успішно ініціалізовано.');
    }
  }

  /**
   * Заповнення довідника підтипів деталей (для деталізованої кластеризації та закупівлі)
   */
  async seedPartSubtypes() {
    const countRow = await this.get('SELECT COUNT(*) as count FROM part_subtypes');
    if (!countRow || countRow.count > 0) return;

    const categories = await this.all('SELECT id, name FROM expense_categories');
    const catMap = new Map(categories.map((c) => [c.name, c.id]));

    const subtypesByCategory = {
      'Моторна олива та змащування': [
        ['Моторна олива ДВЗ', 10000, 12, 3200, 1.5],
        ['Олива КПП / АКПП', 60000, 48, 5500, 1.4],
        ['Охолоджуюча рідина (антифриз)', 45000, 36, 1600, 1.3]
      ],
      'Фільтрувальні елементи': [
        ['Масляний фільтр', 10000, 12, 450, 1.4],
        ['Повітряний фільтр двигуна', 15000, 12, 700, 1.2],
        ['Фільтр салону (вугільний)', 15000, 12, 850, 1.0],
        ['Паливний фільтр', 30000, 24, 1300, 1.3]
      ],
      'Гальмівна система': [
        ['Передні гальмівні колодки', 30000, 24, 3600, 1.9],
        ['Задні гальмівні колодки', 45000, 36, 2800, 1.7],
        ['Гальмівні диски', 60000, 48, 7200, 1.9],
        ['Гальмівна рідина', 30000, 24, 1100, 1.8]
      ],
      'Механізм ГРМ': [
        ['Ремінь / ланцюг ГРМ та ролики', 60000, 48, 11500, 2.0],
        ['Помпа системи охолодження', 60000, 48, 3800, 1.8],
        ['Привідний ремінь навісного', 45000, 36, 1800, 1.4]
      ],
      'Шиномонтаж та ходова частина': [
        ['Сезонний шиномонтаж / комплект шин', 15000, 6, 1400, 1.3],
        ['Амортизатори та опори', 60000, 48, 8500, 1.5],
        ['Сайлентблоки та шарові опори', 45000, 36, 4200, 1.5]
      ],
      'Електрообладнання та АКБ': [
        ['Акумуляторна батарея (АКБ)', 60000, 48, 4500, 1.2],
        ['Свічки запалювання / розжарювання', 30000, 24, 2600, 1.3]
      ]
    };

    for (const [categoryName, items] of Object.entries(subtypesByCategory)) {
      const categoryId = catMap.get(categoryName);
      if (!categoryId) continue;
      for (const [name, km, months, cost, weight] of items) {
        await this.run(
          `INSERT INTO part_subtypes
           (category_id, name, default_interval_km, default_interval_months, default_estimated_cost, criticality_weight)
           VALUES (?, ?, ?, ?, ?, ?)`,
          [categoryId, name, km, months, cost, weight]
        );
      }
    }
    console.log('[SQLite] Довідник підтипів деталей успішно ініціалізовано.');
  }

  /**
   * Коректне закриття з'єднання при завершенні роботи додатку
   */
  close() {
    return new Promise((resolve, reject) => {
      if (!this.db) return resolve();
      this.db.close((err) => {
        if (err) reject(err);
        else {
          console.log('[SQLite] З\'єднання з базою даних закрито.');
          resolve();
        }
      });
    });
  }
}

module.exports = new DatabaseManager();