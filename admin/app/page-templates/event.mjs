export default function eventTemplate(title) {
    return [
        { type: 'heading', level: 2, text: `${title} event` },
        { type: 'paragraph', text: 'Describe the event purpose, intended attendees, and format.' },
        { type: 'heading', level: 2, text: 'Date and location' },
        { type: 'list', items: ['Add the confirmed date and time', 'Add the venue or online access details', 'Explain registration requirements'] },
        { type: 'heading', level: 2, text: 'Agenda' },
        { type: 'list', items: ['Add a session and its host', 'Add another session or activity'] },
        { type: 'link', text: 'Ask about registration', url: '/#contact' },
    ];
}
