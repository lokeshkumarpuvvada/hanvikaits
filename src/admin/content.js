const siteData = require('../data/siteData');
const { sanitizeTheme } = require('./pages');

function invalid(message) {
    const error = new Error(message);
    error.status = 400;
    return error;
}

function editableText(value, label, maximumLength, allowEmpty) {
    if (typeof value !== 'string'
        || (!allowEmpty && value.trim().length === 0)
        || value.length > maximumLength) {
        throw invalid(`${label} must be ${allowEmpty ? 'a string' : 'a non-empty string'} under ${maximumLength} characters.`);
    }

    return value.trim();
}

function integer(value, label, minimum, maximum) {
    if (!Number.isInteger(value) || value < minimum || value > maximum) {
        throw invalid(`${label} must be an integer from ${minimum} to ${maximum}.`);
    }
    return value;
}

function sanitizeHomeSectionOrder(input) {
    const allowed = siteData.homeSectionOrder;
    if (!Array.isArray(input)
        || input.length !== allowed.length
        || new Set(input).size !== allowed.length
        || input.some((section) => !allowed.includes(section))) {
        throw invalid('Homepage section order must include each supported section exactly once.');
    }
    return [...input];
}

function sanitizeHomeSectionVisibility(input) {
    const visibility = input === undefined ? siteData.homeSectionVisibility : input;
    if (!visibility || typeof visibility !== 'object' || Array.isArray(visibility)) {
        throw invalid('Homepage section visibility must be an object.');
    }

    const allowed = siteData.homeSectionOrder;
    if (Object.keys(visibility).some((section) => !allowed.includes(section))
        || allowed.some((section) => visibility[section] !== undefined && typeof visibility[section] !== 'boolean')) {
        throw invalid('Homepage section visibility must use true or false for supported sections.');
    }

    return Object.fromEntries(allowed.map((section) => [
        section,
        visibility[section] === undefined ? siteData.homeSectionVisibility[section] : visibility[section],
    ]));
}

const toolCategories = ['network', 'security', 'utility'];
const customCardIdPattern = /^custom-[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

function secureExternalUrl(value, label, allowEmpty) {
    const text = editableText(value, label, 500, allowEmpty);
    if (!text && allowEmpty) return '';

    let url;
    try {
        url = new URL(text);
    } catch {
        throw invalid(`${label} must be a valid HTTPS URL.`);
    }
    if (url.protocol !== 'https:' || url.username || url.password) {
        throw invalid(`${label} must be a valid HTTPS URL without embedded credentials.`);
    }
    return url.toString();
}

function sanitizeToolsPage(input) {
    const source = input === undefined ? siteData.toolsPage : input;
    if (!source || typeof source !== 'object' || Array.isArray(source)) {
        throw invalid('Tools page content is required.');
    }
    if (!source.categoryNames || typeof source.categoryNames !== 'object' || Array.isArray(source.categoryNames)) {
        throw invalid('Tool category labels are required.');
    }
    const categoryNames = {};
    for (const category of toolCategories) {
        categoryNames[category] = editableText(
            source.categoryNames[category],
            `${category} category label`,
            60,
        );
    }

    const defaultTools = new Map(siteData.toolsPage.tools.map((tool) => [tool.id, tool]));
    if (!Array.isArray(source.tools) || source.tools.length !== defaultTools.size) {
        throw invalid('The built-in tools must each appear exactly once.');
    }
    const seenToolIds = new Set();
    const tools = source.tools.map((tool, index) => {
        if (!tool || typeof tool !== 'object' || Array.isArray(tool) || !defaultTools.has(tool.id) || seenToolIds.has(tool.id)) {
            throw invalid(`Tool ${index + 1} is invalid.`);
        }
        seenToolIds.add(tool.id);
        if (!toolCategories.includes(tool.category)) {
            throw invalid(`Tool ${index + 1} has an unsupported category.`);
        }
        if (tool.visible !== undefined && typeof tool.visible !== 'boolean') {
            throw invalid(`Tool ${index + 1} visibility must be true or false.`);
        }
        const defaults = defaultTools.get(tool.id);
        return {
            id: defaults.id,
            title: editableText(tool.title, `Tool ${index + 1} title`, 80),
            category: tool.category,
            icon: defaults.icon,
            description: editableText(tool.description, `Tool ${index + 1} description`, 240),
            details: editableText(tool.details, `Tool ${index + 1} details`, 1000),
            ...(defaults.extra ? { extra: true } : {}),
            visible: tool.visible === undefined ? true : tool.visible,
        };
    });

    const customCardsInput = source.customCards === undefined ? [] : source.customCards;
    if (!Array.isArray(customCardsInput) || customCardsInput.length > 12) {
        throw invalid('The tools page can contain up to 12 custom cards.');
    }
    const seenCardIds = new Set();
    const customCards = customCardsInput.map((card, index) => {
        if (!card || typeof card !== 'object' || Array.isArray(card)
            || typeof card.id !== 'string'
            || !customCardIdPattern.test(card.id)
            || seenCardIds.has(card.id)) {
            throw invalid(`Custom tool card ${index + 1} has an invalid ID.`);
        }
        seenCardIds.add(card.id);
        if (!toolCategories.includes(card.category)) {
            throw invalid(`Custom tool card ${index + 1} has an unsupported category.`);
        }
        if (typeof card.visible !== 'boolean') {
            throw invalid(`Custom tool card ${index + 1} visibility must be true or false.`);
        }
        return {
            id: card.id,
            title: editableText(card.title, `Custom tool card ${index + 1} title`, 80),
            category: card.category,
            description: editableText(card.description, `Custom tool card ${index + 1} description`, 240),
            details: editableText(card.details, `Custom tool card ${index + 1} details`, 1000, true),
            url: secureExternalUrl(card.url, `Custom tool card ${index + 1} URL`, false),
            visible: card.visible,
        };
    });

    const downloadsInput = source.downloads === undefined ? siteData.toolsPage.downloads : source.downloads;
    if (!Array.isArray(downloadsInput) || downloadsInput.length > 12) {
        throw invalid('The tools page can contain up to 12 download cards.');
    }
    const seenDownloadIds = new Set();
    const downloads = downloadsInput.map((download, index) => {
        if (!download || typeof download !== 'object' || Array.isArray(download)
            || typeof download.id !== 'string'
            || !/^[a-z][a-z0-9-]{1,39}$/.test(download.id)
            || seenDownloadIds.has(download.id)) {
            throw invalid(`Download card ${index + 1} has an invalid ID.`);
        }
        seenDownloadIds.add(download.id);
        if (download.visible !== undefined && typeof download.visible !== 'boolean') {
            throw invalid(`Download card ${index + 1} visibility must be true or false.`);
        }
        const sourceUrl = secureExternalUrl(download.sourceUrl, `Download card ${index + 1} source URL`, true);
        const releaseUrl = secureExternalUrl(download.releaseUrl, `Download card ${index + 1} release URL`, true);
        const visible = download.visible === undefined ? true : download.visible;
        if (visible && !sourceUrl && !releaseUrl) {
            throw invalid(`Download card ${index + 1} must include a source or release URL.`);
        }
        return {
            id: download.id,
            title: editableText(download.title, `Download card ${index + 1} title`, 80),
            license: editableText(download.license, `Download card ${index + 1} license`, 60),
            description: editableText(download.description, `Download card ${index + 1} description`, 240),
            details: editableText(download.details, `Download card ${index + 1} details`, 1000),
            sourceUrl,
            releaseUrl,
            visible,
        };
    });

    return {
        title: editableText(source.title, 'Tools page title', 100),
        description: editableText(source.description, 'Tools page description', 360),
        categoryNames,
        tools,
        customCards,
        downloadsTitle: editableText(source.downloadsTitle, 'Downloads section title', 100),
        downloadsDescription: editableText(source.downloadsDescription, 'Downloads section description', 360),
        downloads,
    };
}

function sanitizeContent(input) {
    if (!input || typeof input !== 'object' || Array.isArray(input)) {
        throw invalid('Content must be a JSON object.');
    }

    const sourceSite = input.site;
    const sourceOverview = input.overview;
    const sourceServices = input.services;
    const sourceFreelancing = input.freelancing === undefined ? siteData.freelancing : input.freelancing;
    const homeSectionOrder = sanitizeHomeSectionOrder(
        input.homeSectionOrder === undefined ? siteData.homeSectionOrder : input.homeSectionOrder,
    );
    const homeSectionVisibility = sanitizeHomeSectionVisibility(input.homeSectionVisibility);
    const toolsPage = sanitizeToolsPage(input.toolsPage);

    if (!sourceSite || typeof sourceSite !== 'object' || Array.isArray(sourceSite)) {
        throw invalid('Site content is required.');
    }
    if (!Array.isArray(sourceOverview) || sourceOverview.length !== siteData.overview.length) {
        throw invalid('The overview links are invalid.');
    }
    if (!Array.isArray(sourceServices) || sourceServices.length !== siteData.services.length) {
        throw invalid('The service list is invalid.');
    }
    if (!sourceFreelancing || typeof sourceFreelancing !== 'object' || Array.isArray(sourceFreelancing)) {
        throw invalid('Freelancing section content is required.');
    }
    if (!Array.isArray(sourceFreelancing.cards)
        || sourceFreelancing.cards.length < 1
        || sourceFreelancing.cards.length > 8) {
        throw invalid('The Freelancing section must contain between 1 and 8 cards.');
    }

    const freelancing = {
        eyebrow: editableText(sourceFreelancing.eyebrow, 'Freelancing eyebrow', 80),
        title: editableText(sourceFreelancing.title, 'Freelancing title', 80),
        highlight: editableText(sourceFreelancing.highlight, 'Freelancing highlighted title', 80),
        description: editableText(sourceFreelancing.description, 'Freelancing description', 360),
        contactLabel: editableText(sourceFreelancing.contactLabel, 'Freelancing contact label', 80),
        cards: sourceFreelancing.cards.map((card, index) => {
            if (!card || typeof card !== 'object' || Array.isArray(card)) {
                throw invalid(`Freelancing card ${index + 1} is invalid.`);
            }
            const icon = editableText(card.icon, `Freelancing card ${index + 1} icon`, 6);
            if (!/^[A-Z0-9]+$/.test(icon)) {
                throw invalid(`Freelancing card ${index + 1} icon must use uppercase letters or numbers.`);
            }
            return {
                icon,
                title: editableText(card.title, `Freelancing card ${index + 1} title`, 100),
                description: editableText(card.description, `Freelancing card ${index + 1} description`, 360),
            };
        }),
    };

    const phone = editableText(sourceSite.phone, 'Phone number', 30);
    const phoneLink = phone.replace(/[^\d+]/g, '');
    if (!/^\+?\d{10,15}$/.test(phoneLink)) {
        throw invalid('Phone number must contain 10 to 15 digits and an optional leading +.');
    }

    const whatsappNumber = editableText(sourceSite.whatsappNumber, 'WhatsApp number', 15);
    if (!/^\d{10,15}$/.test(whatsappNumber)) {
        throw invalid('WhatsApp number must contain 10 to 15 digits.');
    }

    const overview = siteData.overview.map((item) => {
        const supplied = sourceOverview.find((candidate) => candidate && candidate.serviceId === item.serviceId);
        if (!supplied) {
            throw invalid(`Missing overview content for "${item.serviceId}".`);
        }

        return {
            ...item,
            title: editableText(supplied.title, `${item.serviceId} overview title`, 100),
            description: editableText(supplied.description, `${item.serviceId} overview description`, 240),
        };
    });

    const allowedImages = new Set(siteData.services.flatMap((service) => service.images.map((image) => image.image)));
    const services = siteData.services.map((service) => {
        const supplied = sourceServices.find((item) => item && item.id === service.id);
        if (!supplied) {
            throw invalid(`Missing service content for "${service.id}".`);
        }
        if (!Array.isArray(supplied.features) || supplied.features.length !== service.features.length) {
            throw invalid(`The feature groups for "${service.id}" are invalid.`);
        }
        if (!Array.isArray(supplied.images) || supplied.images.length !== service.images.length) {
            throw invalid(`The image list for "${service.id}" is invalid.`);
        }

        const features = service.features.map((feature, index) => {
            const suppliedFeature = supplied.features[index];
            if (!suppliedFeature || typeof suppliedFeature !== 'object' || Array.isArray(suppliedFeature)) {
                throw invalid(`Feature ${index + 1} for "${service.id}" is invalid.`);
            }

            const updatedFeature = {
                ...feature,
                title: editableText(suppliedFeature.title, `${service.id} feature title`, 160),
            };

            if (feature.description !== undefined) {
                updatedFeature.description = editableText(
                    suppliedFeature.description,
                    `${service.id} feature description`,
                    1200,
                    true,
                );
            }

            if (feature.items !== undefined) {
                if (!Array.isArray(suppliedFeature.items) || suppliedFeature.items.length > 40) {
                    throw invalid(`Feature items for "${service.id}" must be a list of at most 40 entries.`);
                }
                updatedFeature.items = suppliedFeature.items.map((item, itemIndex) => (
                    editableText(item, `${service.id} feature item ${itemIndex + 1}`, 240)
                ));
            }

            return updatedFeature;
        });

        const images = service.images.map((image, index) => {
            const suppliedImage = supplied.images[index];
            if (!suppliedImage || typeof suppliedImage !== 'object' || Array.isArray(suppliedImage)) {
                throw invalid(`Image ${index + 1} for "${service.id}" is invalid.`);
            }
            if (!allowedImages.has(suppliedImage.image)) {
                throw invalid(`Image selection for "${service.id}" is not in the approved library.`);
            }

            return {
                image: suppliedImage.image,
                alt: editableText(suppliedImage.alt, `${service.id} image description`, 240),
            };
        });

        return {
            ...service,
            navLabel: editableText(supplied.navLabel, `${service.id} navigation label`, 60),
            label: editableText(supplied.label, `${service.id} section label`, 60),
            title: editableText(supplied.title, `${service.id} title`, 160),
            summary: editableText(supplied.summary, `${service.id} summary`, 1200),
            features,
            images,
        };
    });

    const sourceEstimator = input.estimator;
    if (!sourceEstimator || typeof sourceEstimator !== 'object' || Array.isArray(sourceEstimator)) {
        throw invalid('Estimator settings are required.');
    }
    const defaults = sourceEstimator.defaults;
    const rates = sourceEstimator.rates;
    if (!defaults || typeof defaults !== 'object' || !rates || typeof rates !== 'object') {
        throw invalid('Estimator defaults and rates are required.');
    }

    const booleanDefaults = ['firewall', 'tally', 'antivirus', 'vpn'];
    for (const key of booleanDefaults) {
        if (typeof defaults[key] !== 'boolean') {
            throw invalid(`Estimator default "${key}" must be true or false.`);
        }
    }

    return {
        ...siteData,
        theme: sanitizeTheme(input.theme || siteData.theme),
        freelancing,
        homeSectionOrder,
        homeSectionVisibility,
        toolsPage,
        site: {
            ...siteData.site,
            name: editableText(sourceSite.name, 'Site name', 100),
            description: editableText(sourceSite.description, 'Site description', 1000),
            phone,
            phoneLink,
            whatsappNumber,
            location: editableText(sourceSite.location, 'Location', 200),
            serviceArea: editableText(sourceSite.serviceArea, 'Service area', 240),
        },
        overview,
        services,
        estimator: {
            defaults: {
                systems: integer(defaults.systems, 'Default systems', 1, 50),
                servers: integer(defaults.servers, 'Default servers', 0, 10),
                firewall: defaults.firewall,
                tally: defaults.tally,
                antivirus: defaults.antivirus,
                vpn: defaults.vpn,
            },
            rates: {
                perSystem: integer(rates.perSystem, 'Per-system rate', 0, 10000000),
                perServer: integer(rates.perServer, 'Per-server rate', 0, 10000000),
                firewall: integer(rates.firewall, 'Firewall rate', 0, 10000000),
                tally: integer(rates.tally, 'Tally rate', 0, 10000000),
                antivirusPerSystem: integer(rates.antivirusPerSystem, 'Antivirus rate', 0, 10000000),
                vpn: integer(rates.vpn, 'VPN rate', 0, 10000000),
            },
        },
    };
}

module.exports = {
    sanitizeHomeSectionOrder,
    sanitizeHomeSectionVisibility,
    sanitizeContent,
    sanitizeToolsPage,
};
