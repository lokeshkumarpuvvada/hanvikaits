export default function portfolioTemplate(title) {
    return [
        { type: 'heading', level: 2, text: `${title} portfolio` },
        { type: 'paragraph', text: 'Introduce the person or team behind this portfolio and the kind of work they do.' },
        { type: 'heading', level: 2, text: 'Selected work' },
        { type: 'list', items: ['Add a project name and verified outcome', 'Describe another project and your contribution', 'Link to a relevant public example'] },
        { type: 'heading', level: 2, text: 'Experience and approach' },
        { type: 'paragraph', text: 'Summarize relevant experience, tools, and how you work with clients.' },
        { type: 'link', text: 'Discuss a project', url: '/#contact' },
    ];
}
