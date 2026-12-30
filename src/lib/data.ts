import itemsData from '../data/items.json';
import municipalitiesData from '../data/municipalities.json';
import providersData from '../data/dropoff_providers.json';
import rulesData from '../data/municipality_item_rules.json';
import affiliateLinksData from '../data/affiliate_links.json';
import itemGuidesData from '../data/item_guides.json';
import columnsData from '../data/columns.json';

export interface Item {
  slug: string;
  name: string;
  shortName: string;
  category: string;
  categoryLabel: string;
  description: string;
  keywords: string[];
  typicalAction: string;
  monetizationType: string;
  ctaTitle: string;
  ctaDescription: string;
}

export interface SelfDropoffInfo {
  available: boolean;
  facilityName: string;
  addressNote: string;
  reservationNote: string;
  feeNote: string;
}

export interface SodaigomiSupportInfo {
  applicationMethods: string;
  directPhoneNote?: string;
  carryOutSupport: string;
}

export interface Municipality {
  slug: string;
  name: string;
  prefecture: string;
  populationNote: string;
  officialWastePortal: string;
  department: string;
  phone: string;
  selfDropoff?: SelfDropoffInfo;
  sodaigomiSupport?: SodaigomiSupportInfo;
}

export interface ProviderCondition {
  isFree: boolean;
  feeNote: string;
  receiptRequired: boolean;
  limitNote: string;
}

export interface DropoffProvider {
  providerId: string;
  name: string;
  category: string;
  supportedItems: string[];
  conditions: Record<string, ProviderCondition>;
  serviceAreas: string[];
  url: string;
}

export interface MunicipalityItemRule {
  id: string;
  municipalitySlug: string;
  itemSlug: string;
  isCollectible: boolean;
  statusLabel: string;
  officialSummary: string;
  exceptions: string[];
  officialNote: string;
  lastCheckedAt: string;
}

export interface AffiliateLinkConfig {
  buttonLabel: string;
  url: string;
  trackingPixelUrl?: string;
  note: string;
}

export interface ItemGuide {
  costRows: { route: string; cost: string; merit: string; note: string }[];
  steps: string[];
  checklist: string[];
}

export interface ColumnSection {
  heading: string;
  paragraphs?: string[];
  list?: string[];
  table?: { headers: string[]; rows: string[][] };
}

export interface ColumnArticle {
  slug: string;
  title: string;
  description: string;
  publishedAt: string;
  updatedAt?: string;
  category: string;
  readMinutes: number;
  relatedItems: string[];
  relatedCities: string[];
  sections: ColumnSection[];
}

export const items: Item[] = itemsData;
export const municipalities: Municipality[] = municipalitiesData;
export const providers: DropoffProvider[] = providersData as DropoffProvider[];
export const rules: MunicipalityItemRule[] = rulesData;
export const affiliateLinks: Record<string, AffiliateLinkConfig> = affiliateLinksData;
export const itemGuides: Record<string, ItemGuide> = itemGuidesData;
export const columns: ColumnArticle[] = columnsData;

export function getItemGuide(slug: string): ItemGuide | undefined {
  return itemGuides[slug];
}

export function getColumnsForItem(slug: string): ColumnArticle[] {
  return columns.filter((c) => c.relatedItems.includes(slug));
}

export function getItemBySlug(slug: string): Item | undefined {
  return items.find((i) => i.slug === slug);
}

export function getMunicipalityBySlug(slug: string): Municipality | undefined {
  return municipalities.find((m) => m.slug === slug);
}

export function getRule(municipalitySlug: string, itemSlug: string): MunicipalityItemRule | undefined {
  return rules.find(
    (r) => r.municipalitySlug === municipalitySlug && r.itemSlug === itemSlug
  );
}

export function getProvidersFor(municipalitySlug: string, itemSlug: string): DropoffProvider[] {
  return providers.filter(
    (p) => p.serviceAreas.includes(municipalitySlug) && p.supportedItems.includes(itemSlug)
  );
}
