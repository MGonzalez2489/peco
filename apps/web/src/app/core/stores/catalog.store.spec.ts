import {HttpTestingController} from '@angular/common/http/testing';
import {TestBed} from '@angular/core/testing';
import type {CategoryResponse} from '@peco/contracts';
import {provideApiTesting} from '../api/api-testing.providers';
import {
  authenticateTestSession,
  buildCategoryResponse,
  buildListEnvelope,
  buildSingleEnvelope,
} from '../testing/api-test-fixtures';
import {Category} from '../models/category.model';
import {AuthTokenStore} from './auth-token.store';
import {CatalogStore} from './catalog.store';

const BASE_URL = 'https://api.example.com/api';

describe('CatalogStore categories management', () => {
  let catalogStore: InstanceType<typeof CatalogStore>;
  let httpTesting: HttpTestingController;

  const root = (): CategoryResponse =>
    buildCategoryResponse({
      publicId: 'root',
      name: 'unknown',
      displayName: 'Otros',
      icon: 'folder-open',
      color: '#6B7280',
      applyType: 'BOTH',
      isRoot: true,
    });

  const transfer = (): CategoryResponse =>
    buildCategoryResponse({
      publicId: 'transfer',
      name: 'transfer',
      displayName: 'Transferencia',
      icon: 'arrow-left-right',
      applyType: 'TRANSFER',
      isSystem: true,
    });

  const salary = (): CategoryResponse =>
    buildCategoryResponse({
      publicId: 'payroll',
      name: 'payroll',
      displayName: 'Nómina',
      icon: 'banknote',
      applyType: 'INCOME',
    });

  const services = (): CategoryResponse =>
    buildCategoryResponse({
      publicId: 'services',
      name: 'services',
      displayName: 'Servicios',
      icon: 'zap',
      applyType: 'EXPENSE',
    });

  const flushList = (categories: CategoryResponse[]): void => {
    httpTesting.expectOne(`${BASE_URL}/categories`).flush(buildListEnvelope(categories));
  };

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({providers: [provideApiTesting(), CatalogStore]});
    httpTesting = TestBed.inject(HttpTestingController);
    authenticateTestSession(TestBed.inject(AuthTokenStore));
    catalogStore = TestBed.inject(CatalogStore);
    flushList([root(), transfer(), salary(), services()]);
  });

  afterEach(() => httpTesting.verify());

  it('hydrates root, system and user categories from the API', () => {
    expect(catalogStore.categories()).toHaveLength(4);
    expect(catalogStore.rootCategory()).toMatchObject({id: 'root', isRoot: true});
    expect(catalogStore.transferCategory()).toMatchObject({id: 'transfer', isSystem: true});
    expect(catalogStore.loaded()).toBe(true);
    expect(catalogStore.error()).toBeNull();
  });

  it('excludes system categories from the filterable list', () => {
    const filterable = catalogStore.filterableCategories();

    expect(filterable.some((category) => category.id === 'transfer')).toBe(false);
    expect(filterable.some((category) => category.isSystem === true)).toBe(false);
    expect(filterable.some((category) => category.id === 'root')).toBe(true);
  });

  it('keeps the root category out of default category resolution', () => {
    expect(catalogStore.defaultCategoryIdFor('INCOME')).toBe('payroll');
    expect(catalogStore.defaultCategoryIdFor('EXPENSE')).toBe('services');
    expect(catalogStore.defaultCategoryIdFor('TRANSFER')).toBe('transfer');
  });

  it('creates a category through the API without generating a local slug', () => {
    const created: (Category | null)[] = [];
    catalogStore
      .addCategory({
        displayName: 'Alquiler',
        icon: 'house',
        color: '#EC4899',
        applyType: 'EXPENSE',
      })
      .subscribe((category) => created.push(category));

    const request = httpTesting.expectOne(`${BASE_URL}/categories`);
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual({
      displayName: 'Alquiler',
      icon: 'house',
      color: '#EC4899',
      applyType: 'EXPENSE',
    });

    const response = buildCategoryResponse({
      publicId: 'rent',
      name: 'alquiler',
      displayName: 'Alquiler',
      icon: 'house',
      color: '#EC4899',
      applyType: 'EXPENSE',
    });
    request.flush(buildSingleEnvelope(response));

    expect(created[0]?.id).toBe('rent');
    expect(created[0]?.name).toBe('alquiler');
    expect(catalogStore.categoryById('rent')?.displayName).toBe('Alquiler');
    expect(localStorage.getItem('peco.catalog.categories')).toBeNull();
  });

  it('updates a user category through the API and commits the response', () => {
    catalogStore.loadCatalogs();
    flushList([root(), transfer(), salary(), services()]);

    const updated: (Category | null)[] = [];
    catalogStore
      .updateCategory('services', {
        displayName: 'Servicios y suministros',
        color: '#10B981',
        icon: 'piggy-bank',
      })
      .subscribe((category) => updated.push(category));

    const request = httpTesting.expectOne(`${BASE_URL}/categories/services`);
    expect(request.request.method).toBe('PATCH');
    expect(request.request.body).toEqual({
      displayName: 'Servicios y suministros',
      color: '#10B981',
      icon: 'piggy-bank',
    });

    const response: CategoryResponse = {
      ...services(),
      displayName: 'Servicios y suministros',
      color: '#10B981',
      icon: 'piggy-bank',
    };
    request.flush(buildSingleEnvelope(response));

    expect(updated[0]?.displayName).toBe('Servicios y suministros');
    expect(catalogStore.categoryById('services')).toMatchObject({
      displayName: 'Servicios y suministros',
      color: '#10B981',
      icon: 'piggy-bank',
    });
  });

  it('refuses to update root or system categories without calling the API', () => {
    const before = catalogStore.categories();

    let rootUpdate: Category | null = null;
    catalogStore
      .updateCategory('root', {displayName: 'Renombrada'})
      .subscribe((category) => (rootUpdate = category));

    let systemUpdate: Category | null = null;
    catalogStore
      .updateCategory('transfer', {displayName: 'Renombrada'})
      .subscribe((category) => (systemUpdate = category));

    expect(rootUpdate).toBeNull();
    expect(systemUpdate).toBeNull();
    expect(catalogStore.categories()).toEqual(before);
    httpTesting.expectNone(`${BASE_URL}/categories/root`);
    httpTesting.expectNone(`${BASE_URL}/categories/transfer`);
  });

  it('falls back to a valid icon and color when the server omits them', () => {
    catalogStore.loadCatalogs();
    flushList([buildCategoryResponse({icon: null, color: null, displayName: 'Sin estilo'})]);

    expect(catalogStore.categories()[0]).toMatchObject({
      icon: 'tag',
      color: '#6B7280',
    });
  });
});
