const express = require('express');
const cors = require('cors');
const bodyParser = require('body-parser');

const app = express();
const port = Number(process.env.PORT) || 3000;

app.use(cors());
app.use(bodyParser.json()); // parse JSON request bodies into req.body

app.get('/', (req, res) => {
  res.send('Hello World!\n');
});

const server = app.listen(port, () => {
  console.log(`Server running on port ${port}`);
});

// As PID 1 in a container, Node ignores stop signals it doesn't handle.
// SIGTERM: Kubernetes and `docker stop`. SIGINT: Ctrl+C.
for (const signal of ['SIGTERM', 'SIGINT']) {
  process.on(signal, () => {
    console.log(`${signal} received, shutting down`);
    server.close(() => process.exit(0));
  });
}
