export default function landingTemplate(title) {
    return [
        { type: 'heading', level: 2, text: `Welcome to ${title}` },
        { type: 'paragraph', text: `Introduce ${title}, who it is for, and the main benefit visitors can expect. Replace this starter text with verified details.` },
        { type: 'heading', level: 2, text: 'Key details' },
        { type: 'list', items: ['Add a verified feature or benefit', 'Explain the scope or process', 'Share a useful next step'] },
        { type: 'heading', level: 2, text: 'Get started' },
        { type: 'paragraph', text: 'Tell visitors how to take the next step or what information to prepare.' },
        { type: 'link', text: 'Contact our team', url: '/#contact' },
    ];
}
