export type Role = 'ADMIN' | 'OPERATOR';
export type QuoteStatus = 'DRAFT' | 'SENT' | 'APPROVED' | 'CANCELLED';
export type DiscountType = 'FIXED' | 'PERCENT';
export type StockAdjustmentOperation = 'ADD' | 'SUBTRACT' | 'SET';

export interface PaginatedMeta {
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface PaginatedResponse<T> {
  data: T[];
  meta: PaginatedMeta;
}

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  phone: string;
  role: Role;
}

export interface LoginResponse {
  accessToken: string;
  user: AuthUser;
}

export interface UserItem extends AuthUser {
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface MaterialItem {
  id: string;
  name: string;
  unitMeasure: string;
  stockQuantity: number;
  minStock: number;
  isLowStock: boolean;
  unitCost?: number;
  expenseValue?: number;
  profitValue?: number;
  totalValue: number;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ProductMaterialItem {
  materialId: string;
  materialName: string;
  unitMeasure: string;
  quantity: number;
  materialTotalValue: number;
  subtotal: number;
}

export interface ProductItem {
  id: string;
  name: string;
  stockQuantity: number;
  minStock: number;
  isLowStock: boolean;
  materialsTotalValue: number;
  salePrice: number;
  isActive: boolean;
  materials: ProductMaterialItem[];
  createdAt: string;
  updatedAt: string;
}

export interface CustomerItem {
  id: string;
  name: string;
  phone: string;
  quotesCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface QuoteProductItem {
  id: string;
  productId: string;
  productName: string;
  quantity: number;
  unitPrice: number;
  totalPrice: number;
  materialsCostSnapshot?: number;
}

export interface QuoteMaterialItem {
  id: string;
  materialId: string;
  materialName: string;
  unitMeasure: string;
  quantity: number;
  unitPrice: number;
  totalPrice: number;
  unitCostSnapshot?: number;
  expenseSnapshot?: number;
  profitSnapshot?: number;
}

export interface QuoteItem {
  id: string;
  code: number;
  formattedCode: string;
  name: string;
  status: QuoteStatus;
  validUntil: string | null;
  notes: string | null;
  customer: {
    id: string;
    name: string;
    phone: string;
  };
  createdBy: {
    id: string;
    name: string;
  };
  products: QuoteProductItem[];
  materials: QuoteMaterialItem[];
  productsSubtotal: number;
  materialsSubtotal: number;
  discountType: DiscountType;
  discountValue: number;
  discountAmount: number;
  totalAmount: number;
  approvedAt: string | null;
  cancelledAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface StockAlert {
  targetType: 'MATERIAL' | 'PRODUCT';
  targetId: string;
  name: string;
  currentStock: number;
  minStock: number;
  severity: 'LOW_STOCK' | 'NEGATIVE_STOCK';
  message: string;
}

export interface QuoteStatusUpdateResponse {
  quote: QuoteItem;
  stockAlerts: StockAlert[];
}

export interface QuoteSharePayload {
  quoteCode: string;
  quoteName: string;
  status: QuoteStatus;
  createdAt: string;
  validUntil: string | null;
  customer: {
    name: string;
    phone: string;
  };
  products: Array<{
    name: string;
    quantity: number;
    unitPrice: number;
    totalPrice: number;
  }>;
  materials: Array<{
    name: string;
    unitMeasure: string;
    quantity: number;
    unitPrice: number;
    totalPrice: number;
  }>;
  productsSubtotal: number;
  materialsSubtotal: number;
  discountAmount: number;
  totalAmount: number;
  notes: string | null;
  whatsappText: string;
  whatsappUrl: string;
}
