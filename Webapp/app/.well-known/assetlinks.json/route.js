/** Android: links to /get-app open the app when it is installed. Needs ANDROID_CERT_SHA256, the fingerprint of the app's signing key (several with commas). */
import { APP_ID, forPhones } from '@/lib/app-id';

const fingerprint = (s) => (s.replace(/[^0-9a-f]/gi, '').toUpperCase().match(/../g) || []).join(':');

export function GET() {
  const keys = (process.env.ANDROID_CERT_SHA256 || '').split(',').map(fingerprint).filter((k) => k.length === 95);
  return forPhones(keys.length && [{ relation: ['delegate_permission/common.handle_all_urls'], target: { namespace: 'android_app', package_name: APP_ID, sha256_cert_fingerprints: keys } }]);
}
