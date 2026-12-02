import React from 'react';

export default function PartSubtypeSelector({
  categories,
  partSubtypes,
  selectedCategoryId,
  selectedSubtypeId,
  onSelectCategory,
  onSelectSubtype,
  namePrefix = 'part'
}) {
  const filteredSubtypes = partSubtypes.filter(
    (sub) => String(sub.category_id) === String(selectedCategoryId)
  );

  return (
    <div className="radio-selector-block">
      <div className="radio-group-row">
        <span className="field-label">1. Тип вузла / категорія ТО *</span>
        <div className="radio-pills">
          {categories.map((cat) => {
            const isChecked = String(cat.id) === String(selectedCategoryId);
            return (
              <label
                key={cat.id}
                className={`radio-pill ${isChecked ? 'radio-pill-active' : ''}`}
              >
                <input
                  type="radio"
                  name={`${namePrefix}-category`}
                  value={cat.id}
                  checked={isChecked}
                  onChange={() => onSelectCategory(cat)}
                />
                <span>{cat.name}</span>
              </label>
            );
          })}
        </div>
      </div>

      {filteredSubtypes.length > 0 && (
        <div className="radio-group-row">
          <span className="field-label">2. Конкретний підтип деталі *</span>
          <div className="radio-pills">
            {filteredSubtypes.map((sub) => {
              const isChecked = String(sub.id) === String(selectedSubtypeId);
              return (
                <label
                  key={sub.id}
                  className={`radio-pill radio-pill-sub ${isChecked ? 'radio-pill-sub-active' : ''}`}
                >
                  <input
                    type="radio"
                    name={`${namePrefix}-subtype`}
                    value={sub.id}
                    checked={isChecked}
                    onChange={() => onSelectSubtype(sub)}
                  />
                  <span>{sub.name}</span>
                </label>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}