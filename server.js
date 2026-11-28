const express = require('express');
const path = require('path');
const app = express();
const PORT = process.env.PORT || 3000;

// మీ HTML ఫైల్స్ ఉన్న ఫోల్డర్‌ను సర్వ్ చేస్తుంది
app.use(express.static(path.join(__dirname)));

app.listen(PORT, () => {
    console.log(`Server is running on port ${PORT}`);
});