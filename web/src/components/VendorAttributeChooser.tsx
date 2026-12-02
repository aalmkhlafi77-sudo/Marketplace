import { useId, useState } from 'react';
import { namedColorSwatch } from '../lib/color-swatch';
import type { AttributeSelection, AttributeSelections, CatalogAttribute } from '../lib/vendor-product-model';

const empty = (attribute: CatalogAttribute): AttributeSelection => ({ enabled: false, values: [], showOnProduct: attribute.showOnProduct, useInVariants: false });
function AttributeCard({ attribute, selection, onChange, variable, outOfScope }: {
  attribute: CatalogAttribute; selection: AttributeSelection; onChange: (value: AttributeSelection) => void; variable: boolean; outOfScope: boolean;
}) {
  const id = useId();
  const [open, setOpen] = useState(selection.enabled);
  const [query, setQuery] = useState('');
  const [entry, setEntry] = useState('');
  const [error, setError] = useState('');
  const updateValues = (values: string[]) => onChange({ ...selection, values: [...new Set(values)] });
  const toggle = (value: string) => updateValues(selection.values.includes(value) ? selection.values.filter(item => item !== value) : [...selection.values, value]);
  function add() {
    const value = entry.trim();
    if (!value || (attribute.valueType === 'number' && !Number.isFinite(Number(value)))) { setError('أدخل قيمة صحيحة.'); return; }
    updateValues([...selection.values, value]); setEntry(''); setError('');
  }
  const options = attribute.options.filter(value => value.includes(query.trim()));
  return <section className={`vendor-attribute-card${selection.enabled ? ' is-enabled' : ''}`} aria-label={`سمة ${attribute.name}`}>
    <header>
      <label className="vendor-check"><input type="checkbox" aria-label={`تفعيل سمة ${attribute.name}`} checked={selection.enabled} onChange={(event) => { onChange({ ...selection, enabled: event.target.checked }); setOpen(event.target.checked); }} />{attribute.name}</label>
      <button type="button" className="vendor-icon-button" aria-label={`${open ? 'طي' : 'فتح'} سمة ${attribute.name}`} aria-expanded={open} aria-controls={id} onClick={() => setOpen(value => !value)}>{open ? '⌃' : '⌄'}</button>
    </header>
    {outOfScope && selection.enabled && <p role="alert">هذه السمة المحفوظة خارج نطاق التصنيف الحالي. غيّر التصنيف أو عطّل السمة قبل الحفظ.</p>}
    {open && <fieldset id={id} disabled={!selection.enabled}>
      <legend className="sr-only">قيم {attribute.name}</legend>
      {attribute.valueType === 'select' ? <>
        <label>البحث في قيم {attribute.name}<input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="ابحث عن قيمة معتمدة…" /></label>
        <div className="vendor-attribute-options" role="group" aria-label={`قيم ${attribute.name}`}>
          {options.map(value => {
            const color = attribute.optionMetadata?.[value]?.colorHex ?? (attribute.slug === 'color' ? namedColorSwatch(value) : null);
            const image = attribute.optionMetadata?.[value]?.imagePath;
            return <button className={`vendor-value-chip${selection.values.includes(value) ? ' is-selected' : ''}`} type="button" key={value} aria-pressed={selection.values.includes(value)} onClick={() => toggle(value)}>
              {color && <span aria-hidden="true" className="vendor-value-swatch" style={{ background: color }} />}
              {image && <img src={`/${image.replace(/^\/+/, '')}`} alt="" />}{value}{selection.values.includes(value) && <span aria-hidden="true"> ✓</span>}
            </button>;
          })}
          {!options.length && <p>لا توجد قيم مطابقة.</p>}
        </div>
        <div className="vendor-button-row"><button type="button" onClick={() => updateValues(attribute.options)}>تحديد الكل</button><button type="button" onClick={() => updateValues([])}>إلغاء التحديد</button></div>
      </> : attribute.valueType === 'boolean' ? <label>قيمة {attribute.name}<select aria-label={`قيمة ${attribute.name}`} value={selection.values[0] ?? ''} onChange={(event) => updateValues(event.target.value ? [event.target.value] : [])}><option value="">اختر قيمة</option><option value="true">نعم</option><option value="false">لا</option></select></label> : <div className="vendor-attribute-entry">
        <label>قيمة {attribute.name}<input type={attribute.valueType === 'number' ? 'number' : 'text'} step={attribute.valueType === 'number' ? 'any' : undefined} maxLength={500} value={entry} onChange={(event) => setEntry(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); add(); } }} /></label>
        <button type="button" onClick={add}>إضافة قيمة</button>{error && <p role="alert">{error}</p>}
      </div>}
      {selection.values.length > 0 && <div className="vendor-selected-values" aria-label={`القيم المختارة لسمة ${attribute.name}`}>{selection.values.map(value => <button key={value} type="button" className="vendor-selected-chip" aria-label={`إزالة ${value} من ${attribute.name}`} onClick={() => updateValues(selection.values.filter(item => item !== value))}>{attribute.valueType === 'boolean' ? value === 'true' ? 'نعم' : 'لا' : value}<span aria-hidden="true"> ×</span></button>)}</div>}
      <label className="vendor-check"><input type="checkbox" checked={selection.showOnProduct && attribute.showOnProduct} disabled={!attribute.showOnProduct} onChange={(event) => onChange({ ...selection, showOnProduct: event.target.checked })} />يظهر في صفحة المنتج</label>
      {!attribute.showOnProduct && <small>عرض هذه السمة غير مفعّل من إدارة المنصة.</small>}
      <label className="vendor-check"><input type="checkbox" checked={selection.useInVariants && variable && attribute.useInVariants} disabled={!variable || !attribute.useInVariants} onChange={(event) => onChange({ ...selection, useInVariants: event.target.checked })} />استخدام في إنشاء المتغيرات</label>
      <small>{attribute.useInFilters ? 'هذه السمة متاحة للفلاتر العامة وفق إعداد الإدارة، حتى عند إخفاء مواصفاتها من صفحة المنتج.' : 'هذه السمة غير مفعّلة للفلاتر العامة.'}</small>
    </fieldset>}
  </section>;
}
export default function VendorAttributeChooser({ attributes, selections, onChange, variable, allowedIds }: {
  attributes: CatalogAttribute[]; selections: AttributeSelections; onChange: (value: AttributeSelections) => void; variable: boolean; allowedIds: Set<string>;
}) {
  const visible = attributes.filter(attribute => allowedIds.has(attribute.id) || selections[attribute.id]?.enabled);
  return <div className="vendor-attribute-chooser" aria-label="سمات المنتج">
    {visible.map(attribute => <AttributeCard key={attribute.id} attribute={attribute} selection={selections[attribute.id] ?? empty(attribute)} onChange={(selection) => onChange({ ...selections, [attribute.id]: selection })} variable={variable} outOfScope={!allowedIds.has(attribute.id)} />)}
    {!visible.length && <p>لا توجد سمات مهيأة لهذا التصنيف. يمكنك حفظ المنتج دون سمات أو اختيار تصنيف آخر.</p>}
  </div>;
}
