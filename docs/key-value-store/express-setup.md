# Express App Setup

> Write a first Express server and run it in a container. One multi-stage Dockerfile builds both a development image that restarts on every change and a small production image without npm or a shell, and Compose runs the development one.

---

The [previous page](project-setup.md) installed the packages and left the `Dockerfile` and `compose.yaml` empty. This page fills them in, along with the first version of the server. It only answers `Hello World!` for now, but it does so from a container.

Keep working on your laptop, in `~/apps/config-store`. The code is also in [`apps/config-store/`](../../apps/config-store/), which later pages extend.

### The server

Create `src/index.js`:

```js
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
```

- **`app.use(…)`** adds middleware: functions that run on every request before its route does. `cors` is called to create one, and `bodyParser.json()` creates the one that parses JSON.
- **`PORT`** comes from the environment, with 3000 as the default. Whoever runs the app, Compose now and a chart later, can change the port without touching the code.
- **`app.get('/', …)`** is a placeholder route. [Implementing API Routes](api-routes.md) adds the real ones.
- **The signal handlers** matter once the app runs in a container. Without them, the app ignores the request to stop, and is killed when time runs out, along with any request it's still answering. `kubectl delete pod` waits 30 seconds by default; `docker stop` normally waits 10, though Docker Desktop may use less.

### Run it with nodemon

Add a `dev` script to `package.json`, and point `main` at the new file:

```bash
npm pkg set main=src/index.js scripts.dev="nodemon src/index.js"
npm pkg delete scripts.test
```

The second command removes the placeholder `test` script `npm init` created. Start the server:

```bash
npm run dev
```

```text
[nodemon] starting `node src/index.js`
Server running on port 3000
```

In a second terminal:

```bash
curl localhost:3000
```

```text
Hello World!
```

Save a change to `src/index.js` and nodemon restarts the server by itself. If you save while the code is half-written, it prints the syntax error and waits for the next save. Stop it with Ctrl+C before going on, because Compose will use port 3000 too.

### The Dockerfile

Development and production need different images. Development needs nodemon; production should contain only what the app needs to run. A **multi-stage build** describes both in one `Dockerfile`:

```dockerfile
# Development: all dependencies, and nodemon to restart on changes.
FROM node:24-alpine AS development
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY src ./src
CMD ["npm", "run", "dev"]

# Only the packages the app needs to run.
FROM node:24-alpine AS prod-dependencies
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

# Production: Node.js and the app, with no npm and no shell.
FROM gcr.io/distroless/nodejs24-debian13:nonroot AS production
WORKDIR /app
COPY --from=prod-dependencies /app/node_modules ./node_modules
COPY src ./src
EXPOSE 3000
# The image's entrypoint is already node, so CMD is only the file to run.
CMD ["src/index.js"]
```

Each `FROM` starts a new stage, named with `AS`:

| Stage | Based on | What it does |
|-------|----------|--------------|
| `development` | `node:24-alpine` | installs everything and starts nodemon |
| `prod-dependencies` | `node:24-alpine` | installs the packages without `nodemon`, and is never run |
| `production` | distroless | copies in those packages and the code |

The production image is [distroless](https://github.com/GoogleContainerTools/distroless): it has Node.js and the libraries it needs, but no shell and no package manager, so there's less to attack and less to patch. It has no npm either, which is why the packages are installed in a separate stage and copied over with `COPY --from`. The `:nonroot` tag runs the app as an unprivileged user.

In the first two stages, the package files are copied before the code. Docker reuses the result of `npm ci` until those files change, so editing `src/` doesn't reinstall anything.

### Build the production image

`--target` picks the stage to build. The `sleep` gives the server a moment to start:

```bash
docker build --target production -t config-store:test .
docker run --rm -d --name config-store-test -p 3001:3000 config-store:test
sleep 2
curl localhost:3001
```

`curl` prints `Hello World!`. Now try to open a shell in the container:

```bash
docker exec config-store-test sh
```

```text
OCI runtime exec failed: exec failed: unable to start container process: exec: "sh": executable file not found in $PATH
```

There isn't one. Debugging a distroless container takes other tools, such as `docker logs`, or `kubectl debug` in a cluster. Stop it:

```bash
docker stop config-store-test
```

It stops at once, thanks to the `SIGTERM` handler, and `--rm` removes it. This build is only a check; [the last page](docker-images.md) builds the image you'll push.

### Compose

Development happens in the `development` stage, started by `compose.yaml`:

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
    develop:
      watch:
        - action: sync
          path: ./src
          target: /app/src
        - action: rebuild
          path: package-lock.json
    networks:
      - config-store-net

networks:
  config-store-net:
```

- **`target: development`** builds only that stage. The other two are skipped, because `development` doesn't need them.
- **`ports: "3000:80"`** maps port 3000 on your laptop to port 80 in the container. `PORT: 80` makes the app listen there. The two must match.
- **`develop.watch`** reacts to changes on your laptop. A change in `src/` is **synced** into the running container, where nodemon sees it and restarts the server. A change to `package-lock.json`, which happens when you install a package, **rebuilds** the image instead.
- **`networks`** gives the project a network with a name of its own. The database joins it on the [next page](postgresql-setup.md), and the two containers reach each other by service name.

> **Why not a bind mount?** Mounting `./src` into the container is the older way to do this. It depends on the container being told about each file change, which isn't reliable on every combination of laptop and Docker setup, and then nodemon never restarts. `watch` copies the files in, so nodemon sees an ordinary change.

### Start it

```bash
docker compose up --build --watch
```

`--build` rebuilds the image if anything changed, and `--watch` turns on the `develop.watch` rules. Without `--watch`, they're ignored.

```text
        ⦿ Watch enabled
app-1   | [nodemon] starting `node src/index.js`
app-1   | Server running on port 80
```

The app says port 80, because that's the port inside the container. From your laptop it's still 3000. Change `Hello World!` to `Hello again!` in `src/index.js`, save, and watch the log:

```text
        ⦿ Syncing service "app" after 1 changes were detected
app-1   | [nodemon] restarting due to changes...
app-1   | [nodemon] starting `node src/index.js`
app-1   | Server running on port 80
```

```bash
curl localhost:3000
```

```text
Hello again!
```

Change the text back to `Hello World!`. Leave this terminal running while you develop, and use another one for everything else.

`--watch` can't be combined with `-d`, so `docker compose up -d --watch` stops with an error. To keep the app in the background, split it in two. The first command starts the app, and the second watches the files and keeps this terminal busy:

```bash
docker compose up -d --build
docker compose watch
```

When you're done, press Ctrl+C, then remove the container and the network:

```bash
docker compose down
```

The app runs, but it has nowhere to store anything. The [next page](postgresql-setup.md) adds PostgreSQL.

---

[← Project Setup](project-setup.md) · [↑ Contents](../../README.md) · [PostgreSQL Setup →](postgresql-setup.md)
