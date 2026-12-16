import { TestBed } from '@angular/core/testing';
import { HttpErrorResponse, HttpResponse } from '@angular/common/http';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { of, throwError } from 'rxjs';
import { vi } from 'vitest';
import { ShipmentDialog, shipmentEndText, shipmentHeadline } from './shipment-dialog';
import { ComplianceApi } from '../../core/api/compliance-api';
import { ShipmentCheckResult } from '../../core/models/compliance';
import { settle } from '../../../testing/settle';

const NOT_OK: ShipmentCheckResult = {
  ok: false, status: 'amber', market: 'JAKIM', authority: 'JAKIM', arrive_on: '2027-02-10', reasons: [],
  first_end: { date: '2027-01-20', ingredient: 'Chicken stock', supplier: 'Acme Poultry', body: 'Halal Food Council', certificate_number: 'HFC-778', kind: 'certificate' },
};

function setup(answer: ShipmentCheckResult = NOT_OK) {
  const api = {
    shipmentCheck: vi.fn(() => of(answer)),
    shipmentCheckPdf: vi.fn(() => of(new HttpResponse({ body: new Blob(['%PDF']), status: 200 }))),
  };
  TestBed.configureTestingModule({
    providers: [
      { provide: MAT_DIALOG_DATA, useValue: { productId: 3, productName: 'Chicken Nuggets', markets: ['JAKIM', 'BPJPH'] } },
      { provide: MatDialogRef, useValue: { close: vi.fn() } },
      { provide: ComplianceApi, useValue: api },
    ],
  });
  const fixture = TestBed.createComponent(ShipmentDialog);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const component = fixture.componentInstance as unknown as Record<string, any>;
  return { fixture, component, api, el: fixture.nativeElement as HTMLElement };
}

describe('ShipmentDialog (Check a shipment)', () => {
  it('sends the market and ISO dates and shows the answer with what ends first', async () => {
    const { fixture, component, api, el } = setup();
    await settle(fixture);
    component['form'].patchValue({ market: 'JAKIM', arriveOn: new Date(2027, 1, 10), shipOn: new Date(2027, 0, 5) });
    await component['check']();
    await settle(fixture);

    expect(api.shipmentCheck).toHaveBeenCalledWith(3, 'JAKIM', '2027-02-10', '2027-01-05');
    const result = el.querySelector('[data-test="ship-result"]')?.textContent ?? '';
    expect(result).toContain('Not OK to ship');
    expect(result).toContain('HFC-778');
    expect(result).toContain('20 Jan 2027');
    expect(el.querySelector('[data-test="ship-pdf"]')).not.toBeNull();
  });

  it('asks for the arrival date before calling the API', async () => {
    const { fixture, component, api, el } = setup();
    await settle(fixture);
    await component['check']();
    await settle(fixture);

    expect(api.shipmentCheck).not.toHaveBeenCalled();
    expect(el.querySelector('[data-test="ship-error"]')?.textContent).toContain('arrival date');
  });

  it('downloads the PDF for the same values and leaves a plan answer to the upgrade dialog', async () => {
    const { fixture, component, api, el } = setup();
    await settle(fixture);
    component['form'].patchValue({ market: 'BPJPH', arriveOn: new Date(2027, 1, 10) });
    URL.createObjectURL = vi.fn(() => 'blob:x');
    URL.revokeObjectURL = vi.fn();
    await component['downloadPdf']();
    expect(api.shipmentCheckPdf).toHaveBeenCalledWith(3, 'BPJPH', '2027-02-10', null);

    api.shipmentCheckPdf.mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 422 })));
    await component['downloadPdf']();
    await settle(fixture);
    expect(el.querySelector('[data-test="ship-error"]')).toBeNull();
  });

  it('words the answers', () => {
    expect(shipmentHeadline({ ...NOT_OK, ok: true })).toBe('OK to ship');
    expect(shipmentHeadline({ ...NOT_OK, ok: null })).toBe('Not calculated yet');
    expect(shipmentEndText(NOT_OK)).toBe('The certificate HFC-778 from Acme Poultry (Halal Food Council) for Chicken stock is valid until 20 Jan 2027, before the arrival date.');
    expect(shipmentEndText({ ...NOT_OK, ok: true, first_end: { ...NOT_OK.first_end!, kind: 'recognition' } }))
      .toBe("Halal Food Council's recognition on the JAKIM list ends on 20 Jan 2027.");
    expect(shipmentEndText({ ...NOT_OK, first_end: null })).toBeNull();
  });
});
