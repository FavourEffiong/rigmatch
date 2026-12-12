export function isLocalHostHeader(host) {
  const value = String(host || '').trim().toLowerCase();
  if (!value) return false;
  if (value.startsWith('[::1]')) return true;
  const name = value.split(':')[0];
  return name === 'localhost' || name === '127.0.0.1' || name === '::1';
}
