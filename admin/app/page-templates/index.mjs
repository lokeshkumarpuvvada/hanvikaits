import blank from './blank.mjs';
import landing from './landing.mjs';
import service from './service.mjs';
import information from './information.mjs';
import contact from './contact.mjs';
import faq from './faq.mjs';
import portfolio from './portfolio.mjs';
import product from './product.mjs';
import event from './event.mjs';
import course from './course.mjs';

export const PAGE_TEMPLATES = [
    { key: 'blank', label: 'Blank', create: blank },
    { key: 'landing', label: 'Landing page', create: landing },
    { key: 'service', label: 'Service page', create: service },
    { key: 'information', label: 'Information page', create: information },
    { key: 'contact', label: 'Contact page', create: contact },
    { key: 'faq', label: 'FAQ', create: faq },
    { key: 'portfolio', label: 'Portfolio', create: portfolio },
    { key: 'product', label: 'Product', create: product },
    { key: 'event', label: 'Event', create: event },
    { key: 'course', label: 'Course', create: course },
];

export const pageStarters = Object.fromEntries(
    PAGE_TEMPLATES.map(({ key, create }) => [key, create]),
);
