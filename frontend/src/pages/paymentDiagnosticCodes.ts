/** Only protocol identifiers are shown beneath the localized payment explanation.
 * Provider prose can be in any language and is not application UI copy. It stays
 * in the existing diagnostic state; never render arbitrary provider messages.
 */
export function paymentDiagnosticCodes(value: string): string {
  return value.split(' · ').flatMap(part => {
    if (/^(?:HTTP|Pi API) [1-5]\d{2}$/.test(part)) return [part];
    if (/^[a-z][a-z0-9]*(?:_[a-z0-9]+)+$/i.test(part) && part.length <= 100) return [part];
    if (part === 'network: mainnet' || part === 'network: Pi Network') return ['Mainnet'];
    if (part === 'network: testnet' || part === 'network: Pi Testnet') return ['Testnet'];
    return [];
  }).join(' · ');
}
