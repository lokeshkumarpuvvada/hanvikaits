export default function serviceTemplate(title) {
    return [
        { type: 'heading', level: 2, text: `About ${title}` },
        { type: 'paragraph', text: `Describe what ${title} includes and who it is designed for. Add only confirmed service details.` },
        { type: 'heading', level: 2, text: 'What is included' },
        { type: 'list', items: ['Add the main service or deliverable', 'Describe the expected process', 'Mention requirements or limitations'] },
        { type: 'heading', level: 2, text: 'How to get started' },
        { type: 'paragraph', text: `Explain the next step for someone interested in ${title}.` },
        { type: 'link', text: 'Contact our team', url: '/#contact' },
    ];
}
