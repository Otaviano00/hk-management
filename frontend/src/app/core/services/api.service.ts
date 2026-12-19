import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import {
  CustomerItem,
  DiscountType,
  MaterialItem,
  PaginatedResponse,
  ProductItem,
  QuoteItem,
  QuoteSharePayload,
  QuoteStatus,
  QuoteStatusUpdateResponse,
  Role,
  StockAdjustmentOperation,
  UserItem,
} from '../models/api.models';

@Injectable({ providedIn: 'root' })
export class ApiService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = environment.apiUrl;

  // --- Users (ADMIN) ---
  getUsers(params?: { search?: string; role?: Role | ''; page?: number; limit?: number }) {
    let httpParams = new HttpParams();
    if (params?.search) httpParams = httpParams.set('search', params.search);
    if (params?.role) httpParams = httpParams.set('role', params.role);
    if (params?.page) httpParams = httpParams.set('page', params.page);
    if (params?.limit) httpParams = httpParams.set('limit', params.limit);
    return this.http.get<PaginatedResponse<UserItem>>(`${this.baseUrl}/users`, {
      params: httpParams,
    });
  }

  createUser(payload: {
    name: string;
    email: string;
    phone: string;
    password: string;
    role: Role;
  }) {
    return this.http.post<UserItem>(`${this.baseUrl}/users`, payload);
  }

  updateUser(
    id: string,
    payload: {
      name?: string;
      email?: string;
      phone?: string;
      password?: string;
      role?: Role;
      isActive?: boolean;
    },
  ) {
    return this.http.patch<UserItem>(`${this.baseUrl}/users/${id}`, payload);
  }

  deleteUser(id: string) {
    return this.http.delete<{ deleted: boolean; deactivated: boolean; message: string }>(
      `${this.baseUrl}/users/${id}`,
    );
  }

  // --- Materials ---
  getMaterials(params?: {
    search?: string;
    lowStockOnly?: boolean;
    includeInactive?: boolean;
    page?: number;
    limit?: number;
  }) {
    let httpParams = new HttpParams();
    if (params?.search) httpParams = httpParams.set('search', params.search);
    if (params?.lowStockOnly) httpParams = httpParams.set('lowStockOnly', 'true');
    if (params?.includeInactive) httpParams = httpParams.set('includeInactive', 'true');
    if (params?.page) httpParams = httpParams.set('page', params.page);
    if (params?.limit) httpParams = httpParams.set('limit', params.limit);
    return this.http.get<PaginatedResponse<MaterialItem>>(`${this.baseUrl}/materials`, {
      params: httpParams,
    });
  }

  createMaterial(payload: {
    name: string;
    unitMeasure: string;
    stockQuantity: number;
    minStock: number;
    unitCost: number;
    expenseValue: number;
    profitValue: number;
  }) {
    return this.http.post<MaterialItem>(`${this.baseUrl}/materials`, payload);
  }

  updateMaterial(
    id: string,
    payload: Partial<{
      name: string;
      unitMeasure: string;
      stockQuantity: number;
      minStock: number;
      unitCost: number;
      expenseValue: number;
      profitValue: number;
      isActive: boolean;
    }>,
  ) {
    return this.http.patch<MaterialItem>(`${this.baseUrl}/materials/${id}`, payload);
  }

  adjustMaterialStock(
    id: string,
    payload: { operation: StockAdjustmentOperation; quantity: number; reason?: string },
  ) {
    return this.http.patch<{ material: MaterialItem }>(
      `${this.baseUrl}/materials/${id}/stock`,
      payload,
    );
  }

  deleteMaterial(id: string) {
    return this.http.delete<{ deleted: boolean; message: string }>(
      `${this.baseUrl}/materials/${id}`,
    );
  }

  // --- Products ---
  getProducts(params?: {
    search?: string;
    lowStockOnly?: boolean;
    includeInactive?: boolean;
    page?: number;
    limit?: number;
  }) {
    let httpParams = new HttpParams();
    if (params?.search) httpParams = httpParams.set('search', params.search);
    if (params?.lowStockOnly) httpParams = httpParams.set('lowStockOnly', 'true');
    if (params?.includeInactive) httpParams = httpParams.set('includeInactive', 'true');
    if (params?.page) httpParams = httpParams.set('page', params.page);
    if (params?.limit) httpParams = httpParams.set('limit', params.limit);
    return this.http.get<PaginatedResponse<ProductItem>>(`${this.baseUrl}/products`, {
      params: httpParams,
    });
  }

  createProduct(payload: {
    name: string;
    stockQuantity: number;
    minStock: number;
    salePrice?: number;
    materials: Array<{ materialId: string; quantity: number }>;
  }) {
    return this.http.post<ProductItem>(`${this.baseUrl}/products`, payload);
  }

  updateProduct(
    id: string,
    payload: Partial<{
      name: string;
      stockQuantity: number;
      minStock: number;
      salePrice: number;
      isActive: boolean;
      materials: Array<{ materialId: string; quantity: number }>;
    }>,
  ) {
    return this.http.patch<ProductItem>(`${this.baseUrl}/products/${id}`, payload);
  }

  adjustProductStock(
    id: string,
    payload: { operation: StockAdjustmentOperation; quantity: number; reason?: string },
  ) {
    return this.http.patch<{ product: ProductItem }>(
      `${this.baseUrl}/products/${id}/stock`,
      payload,
    );
  }

  deleteProduct(id: string) {
    return this.http.delete<{ deleted: boolean; message: string }>(
      `${this.baseUrl}/products/${id}`,
    );
  }

  // --- Customers ---
  getCustomers(params?: { search?: string; page?: number; limit?: number }) {
    let httpParams = new HttpParams();
    if (params?.search) httpParams = httpParams.set('search', params.search);
    if (params?.page) httpParams = httpParams.set('page', params.page);
    if (params?.limit) httpParams = httpParams.set('limit', params.limit);
    return this.http.get<PaginatedResponse<CustomerItem>>(`${this.baseUrl}/customers`, {
      params: httpParams,
    });
  }

  getCustomerQuotes(id: string) {
    return this.http.get<
      PaginatedResponse<{
        id: string;
        code: number;
        name: string;
        status: QuoteStatus;
        validUntil: string | null;
        totalAmount: number;
        createdAt: string;
      }>
    >(`${this.baseUrl}/customers/${id}/quotes?limit=50`);
  }

  createCustomer(payload: { name: string; phone: string }) {
    return this.http.post<CustomerItem>(`${this.baseUrl}/customers`, payload);
  }

  updateCustomer(id: string, payload: { name?: string; phone?: string }) {
    return this.http.patch<CustomerItem>(`${this.baseUrl}/customers/${id}`, payload);
  }

  deleteCustomer(id: string) {
    return this.http.delete<{ deleted: boolean; message: string }>(
      `${this.baseUrl}/customers/${id}`,
    );
  }

  // --- Quotes ---
  getQuotes(params?: {
    search?: string;
    status?: QuoteStatus | '';
    customerId?: string;
    page?: number;
    limit?: number;
  }) {
    let httpParams = new HttpParams();
    if (params?.search) httpParams = httpParams.set('search', params.search);
    if (params?.status) httpParams = httpParams.set('status', params.status);
    if (params?.customerId) httpParams = httpParams.set('customerId', params.customerId);
    if (params?.page) httpParams = httpParams.set('page', params.page);
    if (params?.limit) httpParams = httpParams.set('limit', params.limit);
    return this.http.get<PaginatedResponse<QuoteItem>>(`${this.baseUrl}/quotes`, {
      params: httpParams,
    });
  }

  getQuote(id: string): Observable<QuoteItem> {
    return this.http.get<QuoteItem>(`${this.baseUrl}/quotes/${id}`);
  }

  getQuoteShare(id: string): Observable<QuoteSharePayload> {
    return this.http.get<QuoteSharePayload>(`${this.baseUrl}/quotes/${id}/share`);
  }

  createQuote(payload: {
    name: string;
    customerId: string;
    validUntil?: string;
    notes?: string;
    discountType: DiscountType;
    discountValue: number;
    products: Array<{ productId: string; quantity: number; unitPrice?: number }>;
    materials: Array<{ materialId: string; quantity: number; unitPrice?: number }>;
  }) {
    return this.http.post<QuoteItem>(`${this.baseUrl}/quotes`, payload);
  }

  updateQuote(
    id: string,
    payload: {
      name?: string;
      customerId?: string;
      validUntil?: string | null;
      notes?: string | null;
      discountType?: DiscountType;
      discountValue?: number;
      products?: Array<{ productId: string; quantity: number; unitPrice?: number }>;
      materials?: Array<{ materialId: string; quantity: number; unitPrice?: number }>;
    },
  ) {
    return this.http.patch<QuoteItem>(`${this.baseUrl}/quotes/${id}`, payload);
  }

  updateQuoteStatus(id: string, status: QuoteStatus): Observable<QuoteStatusUpdateResponse> {
    return this.http.patch<QuoteStatusUpdateResponse>(`${this.baseUrl}/quotes/${id}/status`, {
      status,
    });
  }

  deleteQuote(id: string) {
    return this.http.delete<{ deleted: boolean; message: string }>(`${this.baseUrl}/quotes/${id}`);
  }
}
