/**
 * `npm run build`. The server is plain JavaScript, so there is nothing to compile. The Render service was first set up
 * for an older TypeScript backend whose start command is `node dist/server.js`; this writes that file so it starts
 * index.js, whichever of `npm start` or `node dist/server.js` the service runs.
 */
const fs = require('fs');
const path = require('path');

const dist = path.join(__dirname, '..', 'dist');
fs.mkdirSync(dist, { recursive: true });
fs.writeFileSync(path.join(dist, 'server.js'), "// Written by scripts/build.js: starts the API.\nrequire('../index.js');\n");
console.log('build: wrote dist/server.js (starts index.js)');
