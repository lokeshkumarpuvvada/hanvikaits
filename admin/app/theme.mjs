export const DEFAULT_ADMIN_THEME = {
    mode: 'dark',
    gradientStart: '#101520',
    gradientEnd: '#234f7c',
    accent: '#5da8ff',
    angle: 135,
};

const hexColorPattern = /^#[0-9a-f]{6}$/i;

export function normalizeAdminTheme(value) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
    if (!['light', 'dark', 'gradient'].includes(value.mode)) return null;

    const gradientStart = value.gradientStart || DEFAULT_ADMIN_THEME.gradientStart;
    const gradientEnd = value.gradientEnd || DEFAULT_ADMIN_THEME.gradientEnd;
    const accent = value.accent || DEFAULT_ADMIN_THEME.accent;
    const angle = value.angle === undefined ? DEFAULT_ADMIN_THEME.angle : value.angle;
    if (!hexColorPattern.test(gradientStart)
        || !hexColorPattern.test(gradientEnd)
        || !hexColorPattern.test(accent)
        || !Number.isInteger(angle)
        || angle < 0
        || angle > 360) {
        return null;
    }

    return { mode: value.mode, gradientStart, gradientEnd, accent, angle };
}

export function applyAdminTheme(root, theme) {
    root.dataset.adminTheme = theme.mode;
    root.style.setProperty(
        '--custom-gradient',
        `linear-gradient(${theme.angle}deg, ${theme.gradientStart}, ${theme.gradientEnd})`,
    );
    root.style.setProperty('--custom-accent', theme.accent);
}
