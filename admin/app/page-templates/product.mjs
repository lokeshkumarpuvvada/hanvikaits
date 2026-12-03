export default function productTemplate(title) {
    return [
        { type: 'heading', level: 2, text: `${title} overview` },
        { type: 'paragraph', text: 'Explain what this product is, who it is for, and the need it addresses.' },
        { type: 'heading', level: 2, text: 'Features and benefits' },
        { type: 'list', items: ['Describe a confirmed feature and its benefit', 'Add another verified capability', 'State any important limitation'] },
        { type: 'heading', level: 2, text: 'Specifications' },
        { type: 'list', items: ['Add supported platforms or requirements', 'Add verified availability or compatibility details'] },
        { type: 'link', text: 'Ask about this product', url: '/#contact' },
    ];
}
