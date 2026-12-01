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
};
