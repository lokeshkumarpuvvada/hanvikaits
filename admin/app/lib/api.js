const API_URL = (process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000').replace(/\/$/, '');

export async function apiRequest(path, options = {}) {
    let response;
    const isFormData = typeof FormData !== 'undefined' && options.body instanceof FormData;
    try {
        response = await fetch(`${API_URL}/api/admin${path}`, {
            ...options,
            credentials: 'include',
            headers: {
                ...(options.body && !isFormData ? { 'Content-Type': 'application/json' } : {}),
                ...options.headers,
            },
            cache: 'no-store',
        });
    } catch {
        throw new Error('Cannot reach the admin API. Check the API URL and server status.');
    }

    if (response.status === 204) {
        return null;
    }

    let data;
    try {
        data = await response.json();
    } catch {
        throw new Error('The admin API returned an invalid response.');
    }

    if (!response.ok) {
        throw new Error(data.error || `Request failed with status ${response.status}.`);
    }

    return data;
}

export async function apiDownload(path, options = {}) {
    let response;
    try {
        response = await fetch(`${API_URL}/api/admin${path}`, {
            ...options,
            credentials: 'include',
            cache: 'no-store',
        });
    } catch {
        throw new Error('Cannot reach the admin API. Check the API URL and server status.');
    }

    if (!response.ok) {
        let data;
        try {
            data = await response.json();
        } catch {
            throw new Error('The admin API returned an invalid response.');
        }
        throw new Error(data.error || `Request failed with status ${response.status}.`);
    }

    const contentDisposition = response.headers.get('content-disposition') || '';
    const filename = contentDisposition.match(/filename="([A-Za-z0-9._-]+)"/);
    if (!filename) {
        throw new Error('The download response did not include a valid filename.');
    }

    return { blob: await response.blob(), filename: filename[1] };
}
