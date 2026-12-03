const templateSubdomainNames = {
    blank: 'blank-page',
    landing: 'landing-page',
    service: 'service-page',
    information: 'information-page',
    contact: 'contact-page',
    faq: 'faq-page',
    portfolio: 'portfolio-page',
    product: 'product-page',
    event: 'event-page',
    course: 'course-page',
};

export function slugifyPageTitle(title) {
    return title.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 80).replace(/-+$/g, '');
}

export function suggestPageSubdomain(template, title, pages = [], excludeId = null) {
    const templateName = templateSubdomainNames[template];
    if (!templateName) return '';

    const titlePart = slugifyPageTitle(title).slice(0, 40).replace(/-+$/g, '');
    const base = `${templateName}${titlePart ? `-${titlePart}` : ''}`.slice(0, 63).replace(/-+$/g, '');
    const usedSubdomains = new Set(pages
        .filter((page) => page.id !== excludeId)
        .map((page) => page.subdomain?.toLowerCase())
        .filter(Boolean));
    if (!usedSubdomains.has(base)) return base;

    let suffix = 2;
    let candidate = base;
    while (usedSubdomains.has(candidate)) {
        const suffixLabel = `-${suffix}`;
        candidate = `${base.slice(0, 63 - suffixLabel.length).replace(/-+$/g, '')}${suffixLabel}`;
        suffix += 1;
    }
    return candidate;
}
