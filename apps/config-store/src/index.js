const express = require('express');
const cors = require('cors');
const bodyParser = require('body-parser');
const db = require('./db');
const { apiRouter } = require('./routes');

const app = express();
const port = Number(process.env.PORT) || 3000;

app.use(cors());
app.use(bodyParser.json()); // parse JSON request bodies into req.body

app.get('/', (req, res) => {
  res.send('Hello World!\n');
});

app.use('/api', apiRouter);

// No route above matched: answer in JSON, not with Express's HTML page.
app.use('/api', (req, res) => {
  res.status(404).json({ error: 'Not found' });
});

// Last, so it receives the errors of every route above. Four parameters mark it as an error handler.
app.use((error, req, res, next) => {
  if (error.status && error.status < 500) {
    return res.status(error.status).json({ error: error.message }); // such as invalid JSON
  }
  console.error(error);
  res.status(500).json({ error: 'Internal server error' });
});

let server;

// Connect to PostgreSQL first, and only then start taking requests.
const start = async () => {
  try {
    await db.authenticate();
    console.log('Connected to PostgreSQL'); // never log DB_URL: it holds the password
    await db.sync();
    console.log('Database synchronized, starting server');
  } catch (error) {
    console.error(`Unable to connect to the database: ${error.message}`);
    process.exit(1);
  }

  server = app.listen(port, () => {
    console.log(`Server running on port ${port}`);
  });
};

start();

// As PID 1 in a container, Node ignores stop signals it doesn't handle.
// SIGTERM: Kubernetes and `docker stop`. SIGINT: Ctrl+C.
for (const signal of ['SIGTERM', 'SIGINT']) {
  process.on(signal, () => {
    console.log(`${signal} received, shutting down`);
    if (!server) {
      process.exit(0); // still starting: nothing to close
    }
    // Stop taking requests, let the ones in flight finish, then close the database connections.
    server.close(async () => {
      await db.close();
      process.exit(0);
    });
  });
}
