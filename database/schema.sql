-- Увімкнення підтримки зовнішніх ключів у SQLite
PRAGMA foreign_keys = ON;

-- 1. Таблиця транспортних засобів
CREATE TABLE IF NOT EXISTS vehicles (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    make TEXT NOT NULL,                        -- Марка авто (напр., Volkswagen)
    model TEXT NOT NULL,                       -- Модель (напр., Golf VII)
    year INTEGER NOT NULL CHECK (year >= 1900 AND year <= 2100),
    vin_code TEXT UNIQUE,                      -- Унікальний VIN-код кузова
    license_plate TEXT NOT NULL,               -- Державний номерний знак
    engine_type TEXT NOT NULL,                 -- Тип двигуна (Бензин, Дизель, Гібрид, Електро)
    current_mileage INTEGER NOT NULL DEFAULT 0 CHECK (current_mileage >= 0), -- Поточний пробіг (км)
    avg_monthly_mileage INTEGER DEFAULT 1000 CHECK (avg_monthly_mileage >= 0), -- Середньомісячний пробіг для прогнозування
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- 2. Таблиця категорій витрат та регламентних робіт
CREATE TABLE IF NOT EXISTS expense_categories (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL UNIQUE,                 -- Назва категорії (Двигун та олива, Фільтри, Шиномонтаж, Гальмівна система тощо)
    description TEXT,                          -- Опис категорії
    default_interval_km INTEGER,               -- Базовий регламент заміни за пробігом (км)
    default_interval_months INTEGER,           -- Базовий регламент заміни за часом (місяців)
    criticality_weight REAL DEFAULT 1.0 CHECK (criticality_weight > 0) -- Ваговий коефіцієнт критичності вузла (для алгоритму оптимізації)
);

-- 3. Таблиця записів технічного обслуговування та витрат
CREATE TABLE IF NOT EXISTS maintenance_records (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    vehicle_id INTEGER NOT NULL,
    category_id INTEGER NOT NULL,
    service_date DATE NOT NULL,                -- Дата проведення ТО (ISO 8601: YYYY-MM-DD)
    mileage_at_service INTEGER NOT NULL CHECK (mileage_at_service >= 0), -- Пробіг на момент ТО (км)
    operation_title TEXT NOT NULL,             -- Назва операції (напр., Заміна моторної оливи та масляного фільтра)
    parts_cost REAL NOT NULL DEFAULT 0.0 CHECK (parts_cost >= 0),        -- Вартість запчастин та матеріалів (грн)
    labor_cost REAL NOT NULL DEFAULT 0.0 CHECK (labor_cost >= 0),        -- Вартість робіт СТО (грн)
    total_cost REAL GENERATED ALWAYS AS (parts_cost + labor_cost) STORED, -- Автоматично обчислювана загальна сума
    oil_spec TEXT,                             -- Специфікація та в'язкість оливи (напр., SAE 5W-30, VW 504.00)
    filter_type TEXT,                          -- Тип/артикул замінених фільтрів (Масляний, Повітряний, Салону, Паливний)
    tire_specs TEXT,                           -- Параметри шин та сезонність (напр., 205/55 R16 91V, Зимові, 2.2 Bar)
    service_station TEXT,                      -- Назва СТО або виконавець
    notes TEXT,                                -- Додаткові технічні примітки
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (vehicle_id) REFERENCES vehicles(id) ON DELETE CASCADE,
    FOREIGN KEY (category_id) REFERENCES expense_categories(id) ON DELETE RESTRICT
);

-- 4. Таблиця планування та оптимізації наступних ТО
CREATE TABLE IF NOT EXISTS maintenance_schedules (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    vehicle_id INTEGER NOT NULL,
    category_id INTEGER NOT NULL,
    task_name TEXT NOT NULL,                   -- Назва планової роботи
    last_service_date DATE NOT NULL,           -- Дата останнього виконання
    last_service_mileage INTEGER NOT NULL CHECK (last_service_mileage >= 0),
    interval_km INTEGER NOT NULL CHECK (interval_km > 0),         -- Інтервал заміни (км)
    interval_months INTEGER NOT NULL CHECK (interval_months > 0), -- Інтервал заміни (міс.)
    estimated_cost REAL DEFAULT 0.0 CHECK (estimated_cost >= 0),  -- Орієнтовний бюджет операції (грн)
    status TEXT DEFAULT 'PLANNED' CHECK (status IN ('PLANNED', 'DUE_SOON', 'OVERDUE', 'COMPLETED')),
    FOREIGN KEY (vehicle_id) REFERENCES vehicles(id) ON DELETE CASCADE,
    FOREIGN KEY (category_id) REFERENCES expense_categories(id) ON DELETE RESTRICT
);

-- 5. Довідник підтипів деталей (ієрархія Категорія -> Підтип деталі)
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

CREATE INDEX IF NOT EXISTS idx_subtypes_category ON part_subtypes(category_id);

-- Прив'язка записів ТО та планових регламентів до конкретного підтипу деталі
ALTER TABLE maintenance_records ADD COLUMN part_subtype_id INTEGER REFERENCES part_subtypes(id) ON DELETE SET NULL;
ALTER TABLE maintenance_schedules ADD COLUMN part_subtype_id INTEGER REFERENCES part_subtypes(id) ON DELETE SET NULL;

-- Індекси для оптимізації швидкодії вибірок та побудови графіків
CREATE INDEX IF NOT EXISTS idx_records_vehicle_date ON maintenance_records(vehicle_id, service_date DESC);
CREATE INDEX IF NOT EXISTS idx_records_category ON maintenance_records(category_id);
CREATE INDEX IF NOT EXISTS idx_schedules_vehicle_status ON maintenance_schedules(vehicle_id, status);