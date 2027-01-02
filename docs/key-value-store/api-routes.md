# Implementing API Routes

> Define the key-value table as a Sequelize model, and add the five routes that list, read, create, update and delete pairs. Each route answers with a status code that says what happened, and one error handler deals with everything unexpected.

---

The app [connects to PostgreSQL](postgresql-setup.md) but doesn't store anything yet. This page finishes the API. All of it lives under `/api/kv`:

| Method and path | What it does | Success | Errors |
|-----------------|--------------|---------|--------|
| `GET /api/kv` | list every pair | 200 | |
| `GET /api/kv/:key` | read one pair | 200 | 404 |
| `POST /api/kv` | create a pair | 201 | 400, 409 |
| `PUT /api/kv/:key` | change a pair's value | 200 | 400, 404 |
| `DELETE /api/kv/:key` | delete a pair | 204 | 404 |

400 means the request itself is wrong, 404 that the key doesn't exist, and 409 that it already does. A successful answer has the form `{ "data": … }`, and an error `{ "error": "…" }`. The one exception is 204, which has no body.

Any route can also answer 500, when something fails on the server, such as the database being down. A request body over 100 KB gets a 413.

Keep working in `~/apps/config-store`. If the app is running, **stop it first** with Ctrl+C. `db.sync()` creates a table as soon as it sees a model, and [never changes it afterwards](postgresql-setup.md#connect-with-sequelize). With `--watch` on, saving a half-written model could leave you with the wrong table. If that happens, `docker compose down -v` deletes the database so you can start again.

### The model

A **model** describes one table. Create `src/models.js`:

```js
const { DataTypes } = require('sequelize');
const db = require('./db');

const KeyValue = db.define(
  'KeyValue',
  {
    key: { type: DataTypes.STRING, allowNull: false, unique: true }, // up to 255 characters
    value: { type: DataTypes.TEXT, allowNull: false },
  },
  { tableName: 'key_values' }
);

module.exports = { KeyValue };
```

- **`key`** is required and unique. `STRING` becomes `VARCHAR(255)`, so a key can have up to 255 characters.
- **`value`** is required too, but two keys may hold the same value. `TEXT` has no such length limit.
- **`tableName`** sets the table's name. Without it, Sequelize makes up a plural of the model's name.

Sequelize adds three columns of its own: a numeric `id`, `createdAt` and `updatedAt`.

### The routes

The routes go in a file of their own, `src/routes.js`, on an Express **router**: a group of routes you can attach to the app under a common prefix. The file starts with the imports, two small checks, and the route that lists everything:

```js
const express = require('express');
const { UniqueConstraintError } = require('sequelize');
const { KeyValue } = require('./models');

const apiRouter = express.Router();

const isValidKey = (key) => typeof key === 'string' && key.length > 0 && key.length <= 255;
const isValidValue = (value) => typeof value === 'string';

// Every key-value pair, sorted by key.
apiRouter.get('/kv', async (req, res, next) => {
  try {
    const pairs = await KeyValue.findAll({ order: [['key', 'ASC']] });
    res.json({ data: pairs });
  } catch (error) {
    next(error); // Express 4 doesn't catch a rejected promise on its own
  }
});
```

Each route hands unexpected errors to `next(error)`, and the [error handler](#connect-the-routes) below answers them. The checks also make sure that `key` and `value` are strings: a JSON body can hold numbers, lists or objects just as well.

The rest of this section goes below, in the same file.

**Read one.** `:key` in the path matches anything up to the next `/`, and its value arrives in `req.params`:

```js
// One pair, or 404.
apiRouter.get('/kv/:key', async (req, res, next) => {
  try {
    const { key } = req.params;
    const pair = await KeyValue.findOne({ where: { key } });

    if (!pair) {
      return res.status(404).json({ error: 'Key not found' });
    }
    res.json({ data: pair });
  } catch (error) {
    next(error);
  }
});
```

A key may contain a `/`, but in a URL it has to be written as `%2F`: read `ui/theme` with `GET /api/kv/ui%2Ftheme`. The same goes for `PUT` and `DELETE`.

**Create.** This one reads the JSON body, `req.body`:

```js
// Create a pair: 201, or 409 if the key is taken.
apiRouter.post('/kv', async (req, res, next) => {
  try {
    const { key, value } = req.body;

    if (!isValidKey(key) || !isValidValue(value)) {
      return res
        .status(400)
        .json({ error: 'Both key (1 to 255 characters) and value are required, as strings' });
    }

    const pair = await KeyValue.create({ key, value });
    res.status(201).json({ data: pair });
  } catch (error) {
    if (error instanceof UniqueConstraintError) {
      return res.status(409).json({ error: 'Key already exists' });
    }
    next(error);
  }
});
```

It doesn't look up the key first to see if it's taken. Two requests could both look, both find nothing, and both try to create it. The table's unique constraint can't be fooled that way, so the route just tries, and turns the database's refusal into a 409.

**Update.** The key comes from the path, the new value from the body:

```js
// Change the value of an existing key, or 404.
apiRouter.put('/kv/:key', async (req, res, next) => {
  try {
    const { key } = req.params;
    const { value } = req.body;

    if (!isValidValue(value)) {
      return res.status(400).json({ error: 'value is required, as a string' });
    }

    const [updatedCount, updatedPairs] = await KeyValue.update(
      { value },
      { where: { key }, returning: true }
    );

    if (updatedCount === 0) {
      return res.status(404).json({ error: 'Key not found' });
    }
    res.json({ data: updatedPairs[0] });
  } catch (error) {
    next(error);
  }
});
```

`update` returns how many rows it changed. With `returning: true`, which PostgreSQL supports, it also returns the rows themselves, which saves a second query.

**Delete**, and the export at the end of the file:

```js
// Delete a pair: 204 with no body, or 404.
apiRouter.delete('/kv/:key', async (req, res, next) => {
  try {
    const { key } = req.params;
    const deletedCount = await KeyValue.destroy({ where: { key } });

    if (deletedCount === 0) {
      return res.status(404).json({ error: 'Key not found' });
    }
    res.sendStatus(204);
  } catch (error) {
    next(error);
  }
});

module.exports = { apiRouter };
```

`sendStatus(204)` sends the response. `res.status(204)` alone would only set the code, and the client would wait forever.

> **Always pass `where`.** `update` and `destroy` act on every row that matches. Sequelize refuses to run either without a `where`, but a filter that's too broad changes or deletes too much, without a warning.

### Connect the routes

In `src/index.js`, import the router below the `db` line:

```js
const { apiRouter } = require('./routes');
```

Then add this between the `Hello World!` route and `let server;`:

```js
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
```

- **`app.use('/api', apiRouter)`** puts every route of the router under `/api`, so `/kv` becomes `/api/kv`.
- **The 404 handler** answers any path under `/api` that no route matched, such as a typo. Without it, Express sends an HTML page, which a client expecting JSON can't read.
- **The error handler** comes last. A mistake by the client, such as invalid JSON, gets its own 4xx code and message. Anything else is logged in full, and the client sees only `Internal server error`, because a database error can reveal details that are none of its business.

### Try it

```bash
docker compose up --build --watch
```

Among the startup messages, Sequelize now creates the table:

```text
app-1   | Executing (default): CREATE TABLE IF NOT EXISTS "key_values" ("id"   SERIAL , "key" VARCHAR(255) NOT NULL UNIQUE, "value" TEXT NOT NULL, …
```

In another terminal, create a pair:

```bash
curl -X POST localhost:3000/api/kv \
  -H 'Content-Type: application/json' \
  -d '{"key": "theme", "value": "dark"}'
```

```text
{"data":{"id":1,"key":"theme","value":"dark","updatedAt":"…","createdAt":"…"}}
```

Without the `Content-Type` header, `body-parser` ignores the body, and you get a 400 that says both fields are required. Read the pair back:

```bash
curl localhost:3000/api/kv/theme
```

```text
{"data":{"id":1,"key":"theme","value":"dark","createdAt":"…","updatedAt":"…"}}
```

And ask for one that doesn't exist, with `-i` to see the status code too:

```bash
curl -i localhost:3000/api/kv/nope
```

```text
HTTP/1.1 404 Not Found
…
{"error":"Key not found"}
```

The code is complete. The [next page](docker-images.md) tests every route, then builds the production image and pushes it to Docker Hub.

---

[← PostgreSQL Setup](postgresql-setup.md) · [↑ Contents](../../README.md) · [Testing, Building, and Pushing the Docker Images →](docker-images.md)
