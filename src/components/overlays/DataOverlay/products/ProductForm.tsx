import type { ChangeEvent } from 'react';
import { Box } from 'lucide-react';
import {
  getProduct,
  getDeletedProduct,
  hasProductOverride,
  isBaselineProduct,
} from '../../../../data/lookup';
import { useDataStore, overlayPendingEdit } from '../../../../stores/useDataStore';
import { supportsProductSpecificHeatCapacity } from '../../../../data/versionManifest';
import {
  handleTutorialDataFieldChange,
  isTutorialActive,
} from '../../../../stores/useTutorialStore';
import { GenericDataFormShell } from '../shared/GenericDataFormShell';
import { ValidatedNumberInput } from '../../../shared/ValidatedNumberInput';
import styles from '../shared/DataCrud.module.css';

interface ProductFormProps {
  selectedProductId: string | null;
  onSelectProduct: (id: string | null) => void;
}

export function ProductForm({ selectedProductId, onSelectProduct }: ProductFormProps) {
  const pendingEdits = useDataStore((s) => s.pendingEdits);
  const updateProductPendingEdit = useDataStore((s) => s.updateProductPendingEdit);
  const deleteProduct = useDataStore((s) => s.deleteProduct);
  const restoreProductDefault = useDataStore((s) => s.restoreProductDefault);
  const dbVersion = useDataStore((s) => s.dbVersion);
  const gameVersion = useDataStore((s) => s.dataOverlayVersion);

  const baseline = selectedProductId
    ? dbVersion !== -1
      ? getProduct(selectedProductId, gameVersion)
      : undefined
    : undefined;
  const pending = selectedProductId ? pendingEdits.products[selectedProductId] : undefined;
  const isDeleted =
    !!pending?._tombstone ||
    (!!selectedProductId && !baseline && !!getDeletedProduct(selectedProductId, gameVersion));
  const isModified = selectedProductId
    ? dbVersion !== -1
      ? isBaselineProduct(selectedProductId, gameVersion) &&
        hasProductOverride(selectedProductId, gameVersion)
      : false
    : false;
  const activeProduct = isDeleted ? null : overlayPendingEdit(baseline, pending);

  if (!selectedProductId || !activeProduct) {
    return (
      <GenericDataFormShell
        entityId={selectedProductId}
        activeEntity={activeProduct ?? null}
        isModified={isModified}
        isDeleted={isDeleted}
        onRestore={async () => {
          if (selectedProductId) await restoreProductDefault(selectedProductId);
        }}
        entityLabel="Product"
        EmptyIcon={Box}
      />
    );
  }

  const handleTypeChange = (e: ChangeEvent<HTMLSelectElement>) => {
    if (isTutorialActive()) return;
    updateProductPendingEdit(selectedProductId, { type: e.target.value as 'Item' | 'Fluid' });
  };

  const handleTutorialFieldChange = (field: string, value: string | number | boolean) => {
    return handleTutorialDataFieldChange(field, value);
  };

  const handleDelete = () => {
    deleteProduct(selectedProductId);
    onSelectProduct(null);
  };

  return (
    <GenericDataFormShell
      entityId={selectedProductId}
      activeEntity={activeProduct}
      isModified={isModified}
      isDeleted={isDeleted}
      onRestore={() => restoreProductDefault(selectedProductId)}
      onDelete={handleDelete}
      onNameChange={(name) => {
        const nextId = updateProductPendingEdit(selectedProductId, { name });
        if (nextId && nextId !== selectedProductId) {
          onSelectProduct(nextId);
        }
      }}
      entityLabel="Product"
      EmptyIcon={Box}
    >
      <div className={styles['form-group']}>
        <label className={styles['form-label']}>Sell Cost ($)</label>
        <ValidatedNumberInput
          value={activeProduct.sell_price}
          onChange={(val) => {
            if (!handleTutorialFieldChange('product.sell_price', val)) return;
            updateProductPendingEdit(selectedProductId, { sell_price: val });
          }}
          defaultValue={0}
          allowDecimals={true}
          allowNegatives={true}
          className={styles['form-input']}
          placeholder="0.0"
          dataTutorialDataField="product.sell_price"
        />
      </div>

      <div className={styles['form-group']}>
        <label className={styles['form-label']}>Research Point Multiplier</label>
        <ValidatedNumberInput
          value={activeProduct.rp_multiplier}
          onChange={(val) => {
            if (!handleTutorialFieldChange('product.rp_multiplier', val)) return;
            updateProductPendingEdit(selectedProductId, { rp_multiplier: val });
          }}
          defaultValue={1}
          allowDecimals={true}
          allowNegatives={false}
          min={0}
          className={styles['form-input']}
          placeholder="1.0"
          title="Must be a positive float value (>= 0)"
          dataTutorialDataField="product.rp_multiplier"
        />
      </div>

      {supportsProductSpecificHeatCapacity(gameVersion) && activeProduct.type === 'Fluid' && (
        <div className={styles['form-group']}>
          <label className={styles['form-label']}>Specific Heat Capacity (J/L·°C)</label>
          <ValidatedNumberInput
            value={activeProduct.shc ?? 25}
            onChange={(val) => {
              updateProductPendingEdit(selectedProductId, { shc: val });
            }}
            defaultValue={25}
            allowDecimals={true}
            allowNegatives={false}
            min={0.000001}
            className={styles['form-input']}
            placeholder="25"
            title="Must be a finite number greater than 0"
          />
        </div>
      )}

      <div className={styles['form-group']}>
        <label className={styles['form-checkbox-label']}>
          <input
            type="checkbox"
            checked={!!activeProduct.profit}
            onChange={(e) => {
              if (isTutorialActive()) return;
              updateProductPendingEdit(selectedProductId, { profit: e.target.checked });
            }}
          />
          Good to Sell (Profit)
        </label>
      </div>

      <div className={styles['form-group']}>
        <label className={styles['form-checkbox-label']}>
          <input
            type="checkbox"
            checked={!!activeProduct.research}
            onChange={(e) => {
              if (isTutorialActive()) return;
              updateProductPendingEdit(selectedProductId, { research: e.target.checked });
            }}
          />
          Good for Research
        </label>
      </div>

      <div className={styles['form-group']}>
        <label className={styles['form-label']}>Product Type</label>
        <select
          className={styles['form-select']}
          value={activeProduct.type || 'Item'}
          onChange={handleTypeChange}
        >
          <option value="Item">Item</option>
          <option value="Fluid">Fluid</option>
        </select>
      </div>
    </GenericDataFormShell>
  );
}
