export default function faqTemplate(title) {
    return [
        { type: 'heading', level: 2, text: `Frequently asked questions about ${title}` },
        { type: 'heading', level: 3, text: `What does ${title} include?` },
        { type: 'paragraph', text: 'Add a concise answer using confirmed details.' },
        { type: 'heading', level: 3, text: 'Who is this for?' },
        { type: 'paragraph', text: 'Describe the intended audience and any relevant requirements.' },
        { type: 'heading', level: 3, text: 'How can I get started?' },
        { type: 'paragraph', text: 'Explain the next step visitors should take.' },
        { type: 'link', text: 'Contact our team', url: '/#contact' },
    ];
}
