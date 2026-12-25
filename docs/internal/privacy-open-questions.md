# Privacy and terms: open legal questions

State 2026-12-25. Internal record for legal review. This is not a compliance
statement: the measures below reduce known risks, they do not establish full
GDPR compliance. Public text: Hub `/datenschutz`.

## Implemented (release branch, not yet in Production)

- PVSHADOW loads the Google Maps JavaScript API only after a click on
  „Karte laden“ (`MapConsentGate`, `src/lib/maps/googleMapsLoader.ts`). Before
  that no request goes to Google (script, tiles, fonts); checked in Chrome. The
  decision is kept in memory for the page visit only (no cookie, no storage).
  The unused `places` library is no longer requested.
- The gate names Google Maps and links the Google Maps End User Additional
  Terms of Service (`https://maps.google.com/help/terms_maps/`), the Google
  Privacy Policy and our privacy page (EEA ToS 3.2.2).
- PVSHADOW pages link to the Hub Impressum and Datenschutz.

## Open questions

1. **Address geocoding.** The EEA ToS 4.2 says the customer will not provide
   „any End User's Personal Data“ to Google. Our server sends the entered
   building address (PVSHADOW lookup, SPEICHERGRENZE calculation) to the
   Geocoding API. Whether a home address sent for geocoding falls under that
   clause, and whether Art. 6(1)(b) GDPR is the right legal basis for it, needs
   review.
2. **Storing geocoding results (EEA Service Specific Terms, Part B 6.2).**
   6.2.1 allows caching lat/lng for 30 days. 6.2.2 allows indefinite caching of
   lat, lng, `formatted_address` and structured address values „solely to
   support the direct, End User facing functionality of the Customer
   Application that initiated the request“, only where the cache „is not used
   as a replacement for making an additional call to the Services“, and
   „logically isolated to the specific End User … not used across multiple End
   Users“ (terms last modified 2026-12-16). SPEICHERGRENZE stores coordinates
   and the formatted address with each calculation in the user's account and
   shows them in that user's report, which appears to fit 6.2.2. Not verified:
   whether any stored coordinates are reused across users or in place of a new
   lookup (for example admin views or shared PV/weather data). The EEA terms
   apply only if the Google billing account address is in the EEA. No stored
   data was changed.
3. **BotID (§ 25 TDDDG).** The BotID Basic challenge runs a script in the
   browser and sends its result with the request. Whether this is „unbedingt
   erforderlich“ (§ 25(2) Nr. 2 TDDDG) or needs consent is open. Vercel's docs
   do not list the signals collected; Kasada is named only for Deep Analysis.
   Measured: no cookies or browser storage.
4. **Vercel DPA.** The Vercel DPA (effective 2026-03-31) applies to Pro and
   Enterprise customers. For Hobby there is no Art. 28 processing agreement;
   for Service-Generated Data Vercel states it is controller.
5. **Hobby plan eligibility.** Vercel's Hobby plan is meant for personal,
   non-commercial use (Vercel fair-use terms; not re-read for this note). Whether the public PVNAVIGATOR_ apps qualify needs
   review; no plan change was made.
6. **Terms of service.** EEA ToS 3.2.2 expects the notice about Google Maps in
   the application's terms of service. There are no PVSHADOW terms of service;
   the notice is in the map gate and the privacy page.
