const WORKFLOW_TEMPLATES = {
    demo_users_api: {
        key: 'demo_users_api',
        kind: 'api',
        label: 'Read-only demo API',
        description: 'Fetches five sample tasks from JSONPlaceholder. No credentials or write requests.',
    },
    local_page_review: {
        key: 'local_page_review',
        kind: 'agent',
        label: 'Local page review agent',
        description: 'Runs a local content checklist against a page. No external AI provider or content changes.',
    },
};

function workflowError(message, status = 400) {
    const error = new Error(message);
    error.status = status;
    return error;
}

function normalizeWorkflowInput(input) {
    if (!input || typeof input !== 'object' || Array.isArray(input)) {
        throw workflowError('Workflow details must be an object.');
    }
    if (Object.keys(input).some((key) => !['name', 'templateKey'].includes(key))) {
        throw workflowError('Workflow details contain an unsupported field.');
    }
    if (typeof input.name !== 'string' || input.name.trim().length < 2 || input.name.trim().length > 80) {
        throw workflowError('Workflow name must be 2 to 80 characters long.');
    }
    if (typeof input.templateKey !== 'string' || !WORKFLOW_TEMPLATES[input.templateKey]) {
        throw workflowError('Choose a supported demo workflow template.');
    }
    return {
        name: input.name.trim(),
        templateKey: input.templateKey,
    };
}

async function runReadOnlyDemoApi() {
    let response;
    try {
        response = await fetch('https://jsonplaceholder.typicode.com/todos?_limit=5', {
            method: 'GET',
            headers: { Accept: 'application/json' },
            redirect: 'error',
            signal: AbortSignal.timeout(5000),
        });
    } catch {
        throw workflowError('The read-only demo API could not be reached.', 502);
    }
    if (!response.ok) {
        throw workflowError('The read-only demo API returned an unsuccessful response.', 502);
    }

    let body;
    try {
        const chunks = [];
        let bodyBytes = 0;
        for await (const chunk of response.body) {
            const bytes = Buffer.from(chunk);
            bodyBytes += bytes.length;
            if (bodyBytes > 20000) {
                throw workflowError('The read-only demo API response was too large.', 502);
            }
            chunks.push(bytes);
        }
        body = Buffer.concat(chunks).toString('utf8');
    } catch (error) {
        if (error.status) throw error;
        throw workflowError('The read-only demo API response could not be read.', 502);
    }

    let tasks;
    try {
        tasks = JSON.parse(body);
    } catch {
        throw workflowError('The read-only demo API returned invalid JSON.', 502);
    }
    if (!Array.isArray(tasks) || tasks.length > 5) {
        throw workflowError('The read-only demo API returned an unexpected response.', 502);
    }

    return {
        source: 'JSONPlaceholder demo API',
        records: tasks.map((task) => ({
            id: task.id,
            title: task.title,
            completed: task.completed,
        })),
    };
}

function reviewPage(page) {
    const checks = [
        {
            label: 'Page title',
            passed: typeof page.title === 'string' && page.title.trim().length > 0,
            detail: 'Add a clear title so visitors can identify the page.',
        },
        {
            label: 'URL slug',
            passed: typeof page.slug === 'string' && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(page.slug),
            detail: 'Use lowercase words separated by single hyphens.',
        },
        {
            label: 'Page headings',
            passed: Array.isArray(page.blocks) && page.blocks.some((block) => (
                block.type === 'heading' && typeof block.text === 'string' && block.text.trim()
            )),
            detail: 'Add at least one section heading to structure the page.',
        },
        {
            label: 'Readable content',
            passed: Array.isArray(page.blocks) && page.blocks.some((block) => (
                (block.type === 'paragraph' && typeof block.text === 'string' && block.text.trim())
                || (block.type === 'list' && Array.isArray(block.items) && block.items.some((item) => typeof item === 'string' && item.trim()))
            )),
            detail: 'Add a paragraph or list with useful information for visitors.',
        },
    ];
    const passed = checks.filter((check) => check.passed).length;
    return {
        agent: 'Local page review (demo)',
        page: { title: page.title, slug: page.slug, status: page.status },
        summary: `${passed} of ${checks.length} content checks passed.`,
        checks: checks.map(({ label, passed: checkPassed, detail }) => ({
            label,
            passed: checkPassed,
            detail,
        })),
    };
}

module.exports = {
    WORKFLOW_TEMPLATES,
    normalizeWorkflowInput,
    reviewPage,
    runReadOnlyDemoApi,
    workflowError,
};
