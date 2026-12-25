import itemsData from '../data/items.json';
import municipalitiesData from '../data/municipalities.json';
import providersData from '../data/dropoff_providers.json';
import rulesData from '../data/municipality_item_rules.json';
import affiliateLinksData from '../data/affiliate_links.json';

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

export interface Municipality {
  slug: string;
  name: string;
  prefecture: string;
  populationNote: string;
  officialWastePortal: string;
  department: string;
  phone: string;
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

export const items: Item[] = itemsData;
export const municipalities: Municipality[] = municipalitiesData;
export const providers: DropoffProvider[] = providersData as DropoffProvider[];
export const rules: MunicipalityItemRule[] = rulesData;
export const affiliateLinks: Record<string, AffiliateLinkConfig> = affiliateLinksData;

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
