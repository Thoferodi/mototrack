export interface LegalConfig {
  readonly brandName: string
  readonly legalEntityName: string
  readonly taxId: string
  readonly jurisdictionCity: string
  readonly supportEmail: string
  readonly privacyEmail: string
  readonly lastUpdated: string
  readonly mediaRetentionDays: number
  readonly sicUrl: string
  readonly trialDays: number
  readonly annualDiscountPercent: number
}

export const LEGAL_CONFIG: LegalConfig = {
  brandName: 'MotoTrack',
  legalEntityName:
    'MotoTrack (Operado en Colombia)',
  taxId: '1028483005-01',
  jurisdictionCity: 'Bogotá D.C., Colombia',
  supportEmail: 'thoferodi@gmail.com',
  privacyEmail: 'thoferodi@gmail.com',
  lastUpdated: '27 de noviembre de 2026',
  mediaRetentionDays: 90,
  sicUrl: 'https://www.sic.gov.co',
  trialDays: 14,
  annualDiscountPercent: 30,
}
