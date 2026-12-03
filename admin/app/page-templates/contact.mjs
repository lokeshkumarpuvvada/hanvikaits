export default function contactTemplate(title) {
    return [
        { type: 'heading', level: 2, text: `Contact ${title}` },
        { type: 'paragraph', text: 'Add the best way to reach your team and any confirmed response-time expectations.' },
        { type: 'heading', level: 2, text: 'Before you contact us' },
        { type: 'list', items: ['Describe the information to include', 'Explain any relevant requirements', 'Set expectations for the next step'] },
        { type: 'link', text: 'Open the contact section', url: '/#contact' },
    ];
}
