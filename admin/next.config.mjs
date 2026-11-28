/** @type {import('next').NextConfig} */
const nextConfig = {
    poweredByHeader: false,
    basePath: process.env.NEXT_BASE_PATH || '',
    turbopack: {
        root: process.cwd(),
    },
    async headers() {
        const apiOrigin = new URL(process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000').origin;
        const devScriptPolicy = process.env.NODE_ENV === 'development' ? " 'unsafe-eval'" : '';
        return [{
            source: '/:path*',
            headers: [
                {
                    key: 'Content-Security-Policy',
                    value: `default-src 'self'; base-uri 'self'; object-src 'none'; frame-ancestors 'none'; form-action 'self'; script-src 'self' 'unsafe-inline'${devScriptPolicy}; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self' ${apiOrigin}`,
                },
                { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
                { key: 'X-Content-Type-Options', value: 'nosniff' },
                { key: 'X-Frame-Options', value: 'DENY' },
                { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
            ],
        }];
    },
};

export default nextConfig;
