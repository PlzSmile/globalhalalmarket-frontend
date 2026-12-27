import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ProductsApi } from './products-api';
import { IngredientsApi } from './ingredients-api';
import { SuppliersApi } from './suppliers-api';
import { CountriesApi } from './countries-api';

describe('catalogue APIs', () => {
  let backend: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    backend = TestBed.inject(HttpTestingController);
  });

  afterEach(() => backend.verify());

  it('lists products with search and page, omitting an empty search', () => {
    const api = TestBed.inject(ProductsApi);
    api.list('sau', 2).subscribe();
    backend.expectOne((r) => r.url === '/api/v1/products' && r.params.get('search') === 'sau' && r.params.get('page') === '2').flush({ data: [], meta: {} });
    api.list('', 1).subscribe();
    backend.expectOne((r) => r.url === '/api/v1/products' && !r.params.has('search')).flush({ data: [], meta: {} });
  });

  it('links an ingredient by id or by name', () => {
    const api = TestBed.inject(ProductsApi);
    api.linkIngredient(7, { id: 3 }).subscribe();
    expect(backend.expectOne({ method: 'POST', url: '/api/v1/products/7/ingredients' }).request.body).toEqual({ ingredient_id: 3 });
    api.linkIngredient(7, { name: 'Gelatin' }).subscribe();
    const req = backend.expectOne({ method: 'POST', url: '/api/v1/products/7/ingredients' });
    expect(req.request.body).toEqual({ name: 'Gelatin' });
    req.flush({ data: { id: 7, name: 'P', sku: null, ingredients: [] } });
  });

  it('searches ingredients and links a supplier', () => {
    const api = TestBed.inject(IngredientsApi);
    api.search('gel').subscribe();
    backend.expectOne((r) => r.url === '/api/v1/ingredients' && r.params.get('search') === 'gel').flush({ data: [] });
    api.linkSupplier(3, { id: 5 }).subscribe();
    expect(backend.expectOne({ method: 'POST', url: '/api/v1/ingredients/3/suppliers' }).request.body).toEqual({ supplier_id: 5 });
  });

  it('maps supplier search to id/name pairs', () => {
    let result: unknown;
    TestBed.inject(SuppliersApi).search('ac').subscribe((r) => (result = r));
    backend.expectOne((r) => r.url === '/api/v1/suppliers' && r.params.get('search') === 'ac')
      .flush({ data: [{ id: 5, name: 'Acme', country: null, ingredients_count: 0 }], meta: {} });
    expect(result).toEqual([{ id: 5, name: 'Acme' }]);
  });

  it('filters suppliers by their label and keeps the search and the page', () => {
    const api = TestBed.inject(SuppliersApi);
    api.list('ac', 2, 'at_risk').subscribe();
    backend.expectOne('/api/v1/suppliers?page=2&search=ac&standing=at_risk').flush({ data: [], meta: {} });
    api.followUp(5, [21], '2026-12-20T10:00:00+00:00', 'Agreed').subscribe();
    expect(backend.expectOne({ method: 'POST', url: '/api/v1/suppliers/5/followed-up' }).request.body).toEqual({ request_ids: [21], answered_until: '2026-12-20T10:00:00+00:00', note: 'Agreed' });
    api.saveFollowUpNote(5, 21, null).subscribe();
    expect(backend.expectOne({ method: 'PUT', url: '/api/v1/suppliers/5/upload-requests/21/follow-up-note' }).request.body).toEqual({ note: null });
  });

  it('loads countries once', () => {
    const api = TestBed.inject(CountriesApi);
    api.list().subscribe();
    api.list().subscribe();
    backend.expectOne('/api/v1/reference/countries').flush({ data: [{ code: 'GB', name: 'United Kingdom' }] });
  });
});
