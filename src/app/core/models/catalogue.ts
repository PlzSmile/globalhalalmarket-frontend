import { SupplierStanding } from './scorecard';
import { AuthorityCode } from './markets';
import type { CertificateListItem } from './certificates';

/** Mirrors the catalogue API (App\Http\Resources\Product*, Supplier*, Ingredient*). */
export interface Paginated<T> {
  readonly data: readonly T[];
  readonly meta: { readonly current_page: number; readonly last_page: number; readonly per_page: number; readonly total: number };
}

export interface NamedRef { readonly id: number; readonly name: string; }
/** A choice in the LinkPicker; details are small lines under the name (22 Dec 2026). */
export interface PickerOption extends NamedRef { readonly details?: readonly string[]; }
export type LinkTarget = { readonly id: number } | { readonly name: string };

export interface ProductListItem { readonly id: number; readonly name: string; readonly sku: string | null; readonly ingredients_count: number; /** The day it was added (YYYY-MM-DD). */ readonly added_on?: string | null; /** First few names, for the list tags. */ readonly ingredient_names?: readonly string[]; }
/** Latest-expiring approved certificate of an ingredient (information only until Phase 6). */
export interface IngredientCertificate { readonly id: number; readonly status: 'approved' | 'pending' | 'rejected'; readonly expires_on: string; }
export interface ProductIngredient {
  readonly id: number; readonly name: string; readonly products_count: number; readonly suppliers: readonly NamedRef[];
  readonly certificate?: IngredientCertificate | null;
  /** 27 Dec 2026: a halal certificate that waits for a review. */
  readonly pending_certificate_id?: number | null;
  /** A supplier has an upload link for it that still works. */
  readonly open_request?: { readonly supplier: NamedRef; readonly until: string } | null;
}
/** 5 Nov 2026: markets = the codes this product is exported to; all_markets = it follows all the company's markets. */
export interface ProductDetail { readonly id: number; readonly name: string; readonly sku: string | null; readonly ingredients: readonly ProductIngredient[]; readonly markets?: readonly AuthorityCode[]; readonly all_markets?: boolean; }
export interface ProductInput { readonly name: string; readonly sku: string | null; readonly markets?: readonly AuthorityCode[]; }

export interface IngredientOption { readonly id: number; readonly name: string; readonly products_count: number; }
export interface IngredientSuppliers { readonly id: number; readonly name: string; readonly suppliers: readonly NamedRef[]; }
export interface DeleteIngredientResult { readonly unlinked_products: number; readonly unlinked_suppliers: number; }

export interface Country { readonly code: string; readonly name: string; }
/** The suppliers list also says how many suppliers have each label. */
export interface SupplierPage extends Paginated<SupplierListItem> { readonly standings?: { readonly at_risk: number; readonly missing: number; readonly some_markets?: number; readonly attention: number }; /** Suppliers with answers to follow up. */ readonly follow_ups?: number; }
export interface SupplierListItem { readonly id: number; readonly name: string; /** The scorecard's label and its first reason (26 Dec 2026). */ readonly standing?: { readonly status: SupplierStanding; readonly reason: string | null } | null; readonly country: Country | null; readonly ingredients_count: number; /** The day it was added (YYYY-MM-DD). */ readonly added_on?: string | null; readonly ingredient_names?: readonly string[]; }
/** 22 Dec 2026: what kind of company a supplier is (information only). Same values as App\Enums\SupplierType. */
export type SupplierType = 'manufacturer' | 'trader' | 'distributor' | 'farm' | 'slaughterhouse' | 'other';
export const SUPPLIER_TYPES: Readonly<Record<SupplierType, string>> = {
  manufacturer: 'Manufacturer', trader: 'Trader or importer', distributor: 'Distributor or wholesaler',
  farm: 'Farm or grower', slaughterhouse: 'Slaughterhouse', other: 'Other',
};
/** The optional text details of a supplier, all editable in the supplier dialog. */
export interface SupplierExtras {
  readonly supplier_type?: SupplierType | null; readonly supplier_code?: string | null; readonly registration_number?: string | null;
  readonly website?: string | null; readonly contact_name?: string | null; readonly contact_role?: string | null; readonly contact_phone?: string | null;
  readonly address?: string | null; readonly city?: string | null; readonly postcode?: string | null; readonly notes?: string | null;
}
/** One supplier in the product page's dropdown. */
export interface SupplierOption extends NamedRef {
  readonly supplier_type: SupplierType | null; readonly supplier_code: string | null; readonly city: string | null; readonly country: Country | null;
  readonly contact_name: string | null; readonly contact_email: string | null; readonly contact_phone: string | null;
}
export interface SupplierDetail extends SupplierExtras {
  readonly id: number; readonly name: string; readonly contact_email: string | null;
  readonly country: Country | null; readonly ingredients: readonly NamedRef[];
  /** Phase 6b: ask automatically for the renewed certificate 30 days before expiry (default true). */
  readonly auto_chase?: boolean;
  readonly certificates?: readonly CertificateListItem[];
}
export interface SupplierInput extends SupplierExtras { readonly name: string; readonly contact_email: string | null; readonly country_code: string | null; readonly auto_chase?: boolean; }
