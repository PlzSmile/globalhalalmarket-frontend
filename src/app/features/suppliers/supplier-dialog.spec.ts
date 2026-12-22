import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { HttpErrorResponse } from '@angular/common/http';
import { of, throwError } from 'rxjs';
import { vi } from 'vitest';
import { SupplierDialog, SupplierDialogData } from './supplier-dialog';
import { SuppliersApi } from '../../core/api/suppliers-api';
import { CountriesApi } from '../../core/api/countries-api';

const GB = { code: 'GB', name: 'United Kingdom' };
/** Every optional detail left empty. */
const EMPTY = { supplier_type: null, supplier_code: null, registration_number: null, website: null, contact_name: null, contact_role: null, contact_phone: null, address: null, city: null, postcode: null, notes: null };
const SAVED = { id: 5, name: 'Acme', contact_email: 'q@acme.test', country: GB, ingredients: [] };

function setup(data: SupplierDialogData, api: Record<string, unknown>, countries: () => unknown = () => of([GB, { code: 'MY', name: 'Malaysia' }])) {
  const close = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      { provide: MAT_DIALOG_DATA, useValue: data },
      { provide: MatDialogRef, useValue: { close } },
      { provide: SuppliersApi, useValue: api },
      { provide: CountriesApi, useValue: { list: countries } },
    ],
  });
  const fixture = TestBed.createComponent(SupplierDialog);
  fixture.detectChanges();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return { fixture, close, dialog: fixture.componentInstance as unknown as Record<string, any>, el: fixture.nativeElement as HTMLElement };
}

describe('SupplierDialog', () => {
  it('creates with a chosen country code and a blank email as null', async () => {
    const create = vi.fn(() => of(SAVED));
    const { close, dialog } = setup({ supplier: null }, { create });
    dialog['form'].patchValue({ name: ' Acme ', contact_email: ' ', country: GB });
    await dialog['save']();
    expect(create).toHaveBeenCalledWith({ ...EMPTY, name: 'Acme', contact_email: null, country_code: 'GB', auto_chase: true });
    expect(close).toHaveBeenCalledWith(SAVED);
  });

  it('still works without a country list when that request fails', async () => {
    const create = vi.fn(() => of(SAVED));
    const { fixture, dialog } = setup({ supplier: null }, { create }, () => throwError(() => new Error('down')));
    expect(() => fixture.detectChanges()).not.toThrow();
    expect(dialog['filteredCountries']()).toEqual([]);
    dialog['form'].patchValue({ name: 'Acme', contact_email: '', country: '' });
    await dialog['save']();
    expect(create).toHaveBeenCalledWith({ ...EMPTY, name: 'Acme', contact_email: null, country_code: null, auto_chase: true });
  });

  it('filters countries by the typed text', () => {
    const { dialog } = setup({ supplier: null }, {});
    dialog['form'].controls.country.setValue('mal');
    expect(dialog['filteredCountries']()).toEqual([{ code: 'MY', name: 'Malaysia' }]);
  });

  it('refuses a typed country that was not picked from the list', async () => {
    const create = vi.fn(() => of(SAVED));
    const { fixture, dialog, el } = setup({ supplier: null }, { create });
    dialog['form'].patchValue({ name: 'Acme', contact_email: '', country: 'Narnia' });
    await dialog['save']();
    fixture.detectChanges();
    expect(create).not.toHaveBeenCalled();
    expect(el.textContent).toContain('Choose a country from the list.');
  });

  it('edits with the current values and shows a duplicate name from the server', async () => {
    const error = new HttpErrorResponse({ status: 422, error: { errors: { name: ['You already have a supplier called Zed.'] } } });
    const update = vi.fn(() => throwError(() => error));
    const { fixture, dialog, el } = setup({ supplier: SAVED }, { update });
    expect(dialog['form'].getRawValue()).toMatchObject({ name: 'Acme', contact_email: 'q@acme.test', country: GB });
    dialog['form'].controls.name.setValue('Zed');
    await dialog['save']();
    fixture.detectChanges();
    expect(update).toHaveBeenCalledWith(5, { ...EMPTY, name: 'Zed', contact_email: 'q@acme.test', country_code: 'GB', auto_chase: true });
    expect(el.textContent).toContain('You already have a supplier called Zed.');
  });

  it('sends every detail, tidied, and shows a wrong phone number from the server on its field', async () => {
    const error = new HttpErrorResponse({ status: 422, error: { errors: { contact_phone: ['Enter a valid phone number.'] } } });
    const create = vi.fn(() => throwError(() => error));
    const { fixture, dialog, el } = setup({ supplier: null }, { create });
    dialog['form'].patchValue({ name: 'Acme', supplier_type: 'manufacturer', supplier_code: ' SUP-1 ', city: ' Leeds ', contact_name: 'Aisha  Khan', contact_phone: 'abc', notes: ' Line 1\nLine 2 ' });
    await dialog['save']();
    fixture.detectChanges();
    expect(create).toHaveBeenCalledWith(expect.objectContaining({ supplier_type: 'manufacturer', supplier_code: 'SUP-1', city: 'Leeds', contact_name: 'Aisha Khan', notes: 'Line 1\nLine 2', website: null }));
    expect(el.textContent).toContain('Enter a valid phone number.');
  });

  it('can stop automatic requests for a renewed certificate, and shows the saved choice when editing', async () => {
    const update = vi.fn(() => of({ ...SAVED, auto_chase: false }));
    const { dialog, el } = setup({ supplier: { ...SAVED, auto_chase: false } }, { update });
    expect(dialog['autoChase'].value).toBe(false);
    expect(el.textContent).toContain('Ask this supplier automatically for the renewed halal certificate');

    dialog['autoChase'].setValue(true);
    await dialog['save']();
    expect(update).toHaveBeenCalledWith(5, expect.objectContaining({ auto_chase: true }));
  });
});
