/**
 * The API server's address from VITE_API_URL, without a trailing slash and without a trailing "/api": every request
 * path already starts with /api. Hosting set up for an older app may hold the address with "/api" on the end, which
 * made requests go to /api/api/... Empty means the same origin as the site.
 */
export function apiBase(value) {
    return String(value || '').trim().replace(/\/+$/, '').replace(/\/api$/i, '');
}
