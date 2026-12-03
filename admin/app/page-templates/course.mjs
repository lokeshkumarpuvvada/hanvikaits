export default function courseTemplate(title) {
    return [
        { type: 'heading', level: 2, text: `${title} course` },
        { type: 'paragraph', text: 'Introduce the course, its intended learners, and the skills it aims to teach.' },
        { type: 'heading', level: 2, text: 'Learning outcomes' },
        { type: 'list', items: ['Describe a skill learners can practice', 'Add another measurable learning outcome', 'Explain how learners can apply the material'] },
        { type: 'heading', level: 2, text: 'Course outline' },
        { type: 'list', items: ['Add a module and its topics', 'Add another module and its topics', 'List any confirmed prerequisites'] },
        { type: 'link', text: 'Ask about the course', url: '/#contact' },
    ];
}
