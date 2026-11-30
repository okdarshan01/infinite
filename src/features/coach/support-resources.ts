export const supportRegions = [
  {
    country: 'IN',
    label: 'India',
    service: 'Tele MANAS',
    phone: '14416',
    phoneUrl: 'tel:+9114416?oai_link_source=model_response_hotline',
    source: 'https://telemanas.mohfw.gov.in/home',
    verifiedOn: '2026-11-30',
  },
] as const;

export const supportDirectory = 'https://findahelpline.com/';

export function suggestSupportRegion(languages: readonly string[]) {
  for (const language of languages) {
    try {
      const country = new Intl.Locale(language).region;
      if (supportRegions.some((region) => region.country === country))
        return country;
    } catch {
      // Invalid browser language tags have no effect on resource selection.
    }
  }
  return '';
}
