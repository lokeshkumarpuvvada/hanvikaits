self.addEventListener('install', (event) => {
    event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', (event) => {
    event.waitUntil(self.clients.claim());
});

self.addEventListener('push', (event) => {
    let payload;
    try {
        payload = event.data.json();
    } catch {
        return;
    }

    if (payload.type !== 'super-admin-login'
        || typeof payload.challengeId !== 'string'
        || typeof payload.approvalToken !== 'string'
        || typeof payload.deviceId !== 'string') {
        return;
    }

    event.waitUntil(self.registration.showNotification('Admin sign-in request', {
        body: 'Approve only if you just tried to sign in to Hanvika Admin.',
        tag: `hanvika-admin-login-${payload.challengeId}`,
        requireInteraction: true,
        actions: [
            { action: 'approve', title: 'Approve' },
            { action: 'reject', title: 'Reject' },
        ],
        data: {
            challengeId: payload.challengeId,
            approvalToken: payload.approvalToken,
            deviceId: payload.deviceId,
        },
    }));
});

self.addEventListener('notificationclick', (event) => {
    const data = event.notification.data || {};
    event.notification.close();

    if (event.action !== 'approve' && event.action !== 'reject') {
        event.waitUntil(self.clients.openWindow('/admin'));
        return;
    }

    event.waitUntil((async () => {
        try {
            const response = await fetch('/api/admin/auth/super-admin/push/decision', {
                method: 'POST',
                credentials: 'omit',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    challengeId: data.challengeId,
                    approvalToken: data.approvalToken,
                    deviceId: data.deviceId,
                    approved: event.action === 'approve',
                }),
            });
            if (!response.ok) {
                throw new Error('Approval request failed.');
            }
            const result = await response.json();
            if (result.status === 'expired') {
                await self.registration.showNotification('Sign-in request expired', {
                    body: 'Return to Hanvika Admin and request approval again.',
                });
            } else {
                await self.registration.showNotification(
                    result.status === 'approved' ? 'Sign-in approved' : 'Sign-in rejected',
                    { body: 'You can close this notification.' },
                );
            }
        } catch {
            await self.registration.showNotification('Approval not sent', {
                body: 'Open Hanvika Admin and try again.',
            });
        }
    })());
});
