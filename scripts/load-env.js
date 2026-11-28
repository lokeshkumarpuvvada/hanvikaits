const fs = require('node:fs');
const path = require('node:path');
const dotenv = require('dotenv');

const rootDirectory = path.join(__dirname, '..');

for (const fileName of ['.env.local', '.env']) {
    const filePath = path.join(rootDirectory, fileName);
    if (fs.existsSync(filePath)) {
        const result = dotenv.config({ path: filePath });
        if (result.error) {
            throw result.error;
        }
    }
}
