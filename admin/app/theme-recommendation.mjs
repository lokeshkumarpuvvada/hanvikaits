const recommendations = {
    technology: {
        id: 'secure-technology',
        name: 'Secure technology',
        reason: 'A focused navy palette and clean sans-serif typography suit technology and infrastructure services.',
        theme: {
            background: '#0b1220',
            surface: '#152033',
            text: '#edf4ff',
            accent: '#36bfd0',
            fontPreset: 'modern',
        },
    },
    editorial: {
        id: 'editorial',
        name: 'Editorial professional',
        reason: 'Warm neutrals and serif headlines create a measured, established feel for advisory services.',
        theme: {
            background: '#f5f0e7',
            surface: '#fffdf8',
            text: '#27241f',
            accent: '#8b5e3c',
            fontPreset: 'editorial',
        },
    },
    creative: {
        id: 'creative-studio',
        name: 'Creative studio',
        reason: 'A rich plum canvas and expressive headlines suit design, media, and creative brands.',
        theme: {
            background: '#171225',
            surface: '#241b36',
            text: '#f6f0ff',
            accent: '#c084fc',
            fontPreset: 'editorial',
        },
    },
    modern: {
        id: 'modern-trust',
        name: 'Modern and trustworthy',
        reason: 'A clean slate palette with readable sans-serif typography works well for general business sites.',
        theme: {
            background: '#f3f6fa',
            surface: '#ffffff',
            text: '#1a2c43',
            accent: '#1f6b8f',
            fontPreset: 'modern',
        },
    },
};

function contentKeywords(content) {
    const values = [content?.site?.name, content?.site?.description];
    if (Array.isArray(content?.services)) {
        for (const service of content.services) {
            values.push(service?.title, service?.summary, service?.navLabel);
            if (Array.isArray(service?.features)) {
                for (const feature of service.features) {
                    values.push(feature?.title, feature?.description);
                    if (Array.isArray(feature?.items)) values.push(...feature.items);
                }
            }
        }
    }
    return values.filter((value) => typeof value === 'string').join(' ').toLowerCase();
}

export function recommendWebsiteTheme(content) {
    const text = contentKeywords(content);
    if (/\b(it|technology|technologies|network|networking|cyber|firewall|cloud|software|infrastructure|servers?|computer support)\b/.test(text)) {
        return { ...recommendations.technology, theme: { ...recommendations.technology.theme } };
    }
    if (/\b(finance|financial|banking|law firm|legal|accounting|investment|insurance|consulting)\b/.test(text)) {
        return { ...recommendations.editorial, theme: { ...recommendations.editorial.theme } };
    }
    if (/\b(creative|design|studio|photography|portfolio|agency|art|media|branding|fashion)\b/.test(text)) {
        return { ...recommendations.creative, theme: { ...recommendations.creative.theme } };
    }
    return { ...recommendations.modern, theme: { ...recommendations.modern.theme } };
}
