export default function informationTemplate(title) {
    return [
        { type: 'heading', level: 2, text: `About ${title}` },
        { type: 'paragraph', text: `Summarize the purpose of this ${title} page and the information visitors can find here.` },
        { type: 'heading', level: 2, text: 'Key details' },
        { type: 'list', items: ['Add a verified fact', 'Add supporting information', 'Add the next step for visitors'] },
        { type: 'heading', level: 2, text: 'Need more information?' },
        { type: 'paragraph', text: 'Explain where visitors can get accurate answers to their questions.' },
        { type: 'link', text: 'Contact our team', url: '/#contact' },
    ];
}
