# PostgreSQL Setup

> Add PostgreSQL as a second Compose service and connect the app to it with Sequelize. Credentials come from a `.env` file, the data lives in a volume, and a health check makes the app wait until the database is ready.

---

The [previous page](express-setup.md) got the server running in a container, with nowhere to store anything. This page gives it a database. The app will read a single setting, **`DB_URL`**, which says where the database is and how to log in. Compose sets it here, and a Helm chart can set it later, without any change to the code.

Keep working in `~/apps/config-store`. If the app is still running, stop it with Ctrl+C and `docker compose down`.

### The credentials

Create `.env.example`, next to `compose.yaml`. It lists the settings the app needs, with sample values:

```text
# Local development only. Copy this file to .env, which Git ignores.
DB_USER=config_store_user
DB_PASSWORD=config_store_password
DB_NAME=config_store
```

Then copy it to `.env`, the file with your own values:

```bash
cp .env.example .env
```

Compose reads `.env` by itself and fills in `${DB_USER}` and the others wherever `compose.yaml` mentions them. Only the example goes into Git: [the ignore files](project-setup.md#add-the-ignore-files) keep `.env` out of both Git and the image. After a fresh clone, run the same `cp` again. If Compose warns `The "DB_USER" variable is not set` and ends with `dependency failed to start`, you haven't run it yet.

Never put a real password in `.env.example`. The sample values work as they are for local development.

### The database service

Replace `compose.yaml` with this version:

```yaml
services:
  app:
    build:
      context: .
      target: development
    ports:
      - "3000:80"
    environment:
      PORT: 80
      DB_URL: postgresql://${DB_USER}:${DB_PASSWORD}@db:5432/${DB_NAME}
    depends_on:
      db:
        condition: service_healthy
    develop:
      watch:
        - action: sync
          path: ./src
          target: /app/src
        - action: rebuild
          path: package-lock.json
    networks:
      - config-store-net

  db:
    image: postgres:17.12
    environment:
      POSTGRES_USER: ${DB_USER}
      POSTGRES_PASSWORD: ${DB_PASSWORD}
      POSTGRES_DB: ${DB_NAME}
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -h 127.0.0.1 -U $$POSTGRES_USER -d $$POSTGRES_DB"]
      interval: 2s
      timeout: 5s
      retries: 15
    volumes:
      - type: volume
        source: postgres-data
        target: /var/lib/postgresql/data
    networks:
      - config-store-net

networks:
  config-store-net:

volumes:
  postgres-data:
```

In the `app` service, two settings are new:

- **`DB_URL`** has the form `postgresql://user:password@host:port/database`. The host is `db`, the name of the other service, which works because both are on `config-store-net`.
- **`depends_on`** starts `db` first, and holds the app back until `db` is healthy. More on that [below](#waiting-for-the-database).

The `db` service is the official [`postgres`](https://hub.docker.com/_/postgres) image:

- **`POSTGRES_USER`, `POSTGRES_PASSWORD` and `POSTGRES_DB`** make the image create that user and database the first time it starts.
- **`volumes`** keeps the data in a named volume, `postgres-data`. Containers come and go, but the volume stays.
- **No `ports`.** The app reaches the database over the Compose network, so nothing on your laptop needs to.

> **Special characters in the password.** `DB_URL` is a URL, so characters like `/` or `#` in the password break it unless they're [percent-encoded](https://developer.mozilla.org/en-US/docs/Glossary/Percent-encoding). For local development, stick to letters, digits and underscores. If the app crashes with `TypeError: Invalid URL`, this is the likely cause.

### Connect with Sequelize

Create `src/db.js`:

```js
const { Sequelize } = require('sequelize');

const dbUrl = process.env.DB_URL;
if (!dbUrl) {
  console.error('DB_URL is not set');
  process.exit(1);
}

const sequelize = new Sequelize(dbUrl, { dialect: 'postgres' });

module.exports = sequelize;
```

This only creates the Sequelize object; nothing connects yet. The check at the top turns a missing setting into a message that names it.

Then update `src/index.js`, so the server starts only after the database answers. Three things change from the previous page:

- It loads `./db`.
- `app.listen` moves into a new `start` function, after the database calls.
- The signal handler also closes the database connections, and copes with a signal that arrives before the server has started.

The routes and middleware stay the same. Here's the whole file:

```js
const express = require('express');
const cors = require('cors');
const bodyParser = require('body-parser');
const db = require('./db');

const app = express();
const port = Number(process.env.PORT) || 3000;

app.use(cors());
app.use(bodyParser.json()); // parse JSON request bodies into req.body

app.get('/', (req, res) => {
  res.send('Hello World!\n');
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
```

- **`db.authenticate()`** runs a tiny query to prove that the URL, the user and the password work.
- **`db.sync()`** creates a table for every model that doesn't have one. There are no models yet, so it does nothing until the [next page](api-routes.md). It never changes a table that already exists; a production app uses migrations for that.
- **`process.exit(1)`** ends the app if either step fails. Exit code 1 means failure, so Kubernetes restarts the container and tries again.

### Start both

```bash
docker compose up --build --watch
```

After PostgreSQL's own startup messages:

```text
app-1   | Executing (default): SELECT 1+1 AS result
app-1   | Connected to PostgreSQL
app-1   | Executing (default): SELECT 1+1 AS result
app-1   | Database synchronized, starting server
app-1   | Server running on port 80
```

The `Executing` lines are Sequelize logging each SQL statement it runs. In another terminal, check that the app answers:

```bash
curl localhost:3000
```

```text
Hello World!
```

And that both containers are up, with the database `healthy`:

```bash
docker compose ps
```

```text
NAME                 IMAGE              …   SERVICE   STATUS                    PORTS
config-store-app-1   config-store-app   …   app       Up 10 seconds             0.0.0.0:3000->80/tcp
config-store-db-1    postgres:17.12     …   db        Up 12 seconds (healthy)   5432/tcp
```

From here on, run the app through Compose. With `npm run dev` straight on your laptop, the app now crashes with `DB_URL is not set`, and nodemon sits waiting for a file change until you press Ctrl+C.

### Waiting for the database

The short form of `depends_on`, a plain list with `- db`, only waits for the database **container** to start. PostgreSQL inside it needs a few seconds more, above all the first time, when it creates its files. The app would try too early and crash:

```text
app-1  | Unable to connect to the database: connect ECONNREFUSED 172.19.0.2:5432
app-1  | [nodemon] app crashed - waiting for file changes before starting...
```

nodemon then waits for you to save a file, even though the database is ready moments later. The health check prevents that. Every 2 seconds, Compose runs `pg_isready` in the `db` container, and `condition: service_healthy` holds the app back until it succeeds. Two details in that command:

- **`-h 127.0.0.1`** checks over the network. On its first start, the image briefly runs a temporary server to create your user and database, then restarts it. That server only listens on a local socket, which is what `pg_isready` checks by default, so without `-h` the database could look ready too early.
- **`$$`** is an escaped `$`. Compose would replace `$POSTGRES_USER` itself, from your `.env`, where it doesn't exist. `$$` leaves it for the shell in the container.

Kubernetes has no `depends_on`. There, a container that exits is simply restarted until the database is up, which is why the app exits with an error instead of carrying on without one.

### Look inside the database

`psql`, PostgreSQL's command-line client, is in the `db` container:

```bash
docker compose exec db psql -U config_store_user -d config_store -c '\dt'
```

`\dt` lists the tables. There are none yet: `Did not find any relations.`

### Stop, or start over

This removes the containers and the network, but the data stays:

```bash
docker compose down
```

With `-v`, it also deletes the volume and all the data in it:

```bash
docker compose down -v
```

### Changing the password later

The `POSTGRES_…` settings only count when the volume is empty. If you change only `.env`, the app uses the new password while the database still has the old one, and the app stops with `password authentication failed`.

In development, `docker compose down -v` is the quick fix: the next start creates everything again, with an empty database.

To keep the data, change the password in the database too. If the containers aren't running, start them with `docker compose up --build --watch`. Then, in another terminal:

```bash
docker compose exec db psql -U config_store_user -d config_store \
  -c "ALTER USER config_store_user PASSWORD 'new_password'"
```

```text
ALTER ROLE
```

Put the same password in `.env`. Then press Ctrl+C in the first terminal and run `docker compose up --build --watch` again, because Compose reads `.env` only when it starts.

The app has a database. The [next page](api-routes.md) adds the first model, and the routes that read and write key-value pairs.

---

[← Express App Setup](express-setup.md) · [↑ Contents](../../README.md) · [Implementing API Routes →](api-routes.md)
