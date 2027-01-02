# Project Setup

> Set up `config-store`, a small Node.js API that stores key-value pairs in PostgreSQL: a `package.json` with exact dependency versions, a `.dockerignore`, and empty files for the Docker setup that follows.

---

**This section is optional.** It writes the application that later charts will deploy, and it's about Node.js and Docker, not Helm. If you don't want to write the code, skip it: the code is in this repository, in [`apps/config-store/`](../../apps/config-store/), and all a chart needs is the app's Docker image.

`config-store` is an HTTP API that saves settings as key-value pairs, such as `theme` = `dark`. It needs two containers: the API itself, written with [Express](https://expressjs.com/), and a [PostgreSQL](https://www.postgresql.org/) database. An app plus a database is what most real charts have to handle.

| Page | What it adds |
|------|--------------|
| Project Setup (this page) | the folder, the dependencies, and the ignore files |
| [Express App Setup](express-setup.md) | a first running server, in a container |
| [PostgreSQL Setup](postgresql-setup.md) | the database, next to the app in Compose |
| [Implementing API Routes](api-routes.md) | reading and writing key-value pairs |
| [Testing, Building, and Pushing the Docker Images](docker-images.md) | images on Docker Hub, ready for a chart |

### Before you start

Work on your **laptop** in this section, not on the VM. You need:

- **Node.js 22 or newer**, which includes npm; an LTS version, such as 24, is the safe choice. Check with `node --version`.
- **Docker Desktop**, for the next pages. Check with `docker version`: it should show both a Client and a Server section.

### Create the project folder

The app in this repository is in [`apps/config-store/`](../../apps/config-store/). To write it yourself, use a folder of your own outside the clone, so you can compare the two:

```bash
mkdir -p ~/apps/config-store
cd ~/apps/config-store
```

Every command on this page runs from there. Generate a `package.json`, the file that describes a Node.js project:

```bash
npm init -y
```

`-y` accepts the default answer to every question. The name comes from the folder, `config-store`.

### Install the dependencies

```bash
npm install --save-exact \
  express@4.22.3 \
  sequelize@6.37.8 \
  pg@8.23.1 \
  pg-hstore@2.3.4 \
  body-parser@1.20.9 \
  cors@2.8.6
```

| Package | What it's for |
|---------|---------------|
| `express` | the web server and its routes |
| `sequelize` | an ORM: it lets the code work with database rows as JavaScript objects instead of writing SQL |
| `pg` | the PostgreSQL driver Sequelize uses to connect |
| `pg-hstore` | converts PostgreSQL's `hstore` type; Sequelize's PostgreSQL setup asks for it alongside `pg` |
| `body-parser` | turns a JSON request body into an object, as `req.body`. Express 4 includes it too, as `express.json()`; installing it separately lets you pick its version |
| `cors` | lets web pages from other origins call the API |

Then install `nodemon`, which restarts the server whenever a file changes. It's only useful while developing, so `--save-dev` records it separately:

```bash
npm install --save-exact --save-dev nodemon@3.1.15
```

`package.json` now lists both groups:

```json
  "dependencies": {
    "body-parser": "1.20.9",
    "cors": "2.8.6",
    "express": "4.22.3",
    "pg": "8.23.1",
    "pg-hstore": "2.3.4",
    "sequelize": "6.37.8"
  },
  "devDependencies": {
    "nodemon": "3.1.15"
  }
```

Because of the split, the production image can leave `nodemon` out, with `npm ci --omit=dev`.

### Why exact versions

Without `--save-exact`, npm writes `^4.22.3`. The caret means "4.22.3 or any newer 4.x", so the same `package.json` can install different versions later. With the exact number, you get the versions this tutorial was written with.

That only pins the packages you named. They bring in over a hundred more, and **`package-lock.json`** records the exact version of every one. Commit both files. To install exactly what the lock file says, for example in a Dockerfile, use `npm ci`: it never changes the lock file, and it stops with an error if the two files disagree.

> **`npm audit` reports 2 moderate vulnerabilities.** Both are one problem: Sequelize 6 depends on an old `uuid`, whose bug affects only its v3, v5 and v6 functions when they're given a buffer. Sequelize calls only v1 and v4, so this app isn't affected. Don't run the suggested `npm audit fix --force`: it "fixes" the warning by downgrading Sequelize to version 3. New advisories appear over time, so your count may be higher.

### Add the ignore files

Create `.dockerignore`, which keeps files out of what `docker build` sends to Docker:

```text
node_modules
.env
.env.*
```

- **`node_modules`** is installed inside the image instead. A copy from your laptop would be slow to send, and packages compiled for macOS or Windows don't run on Linux.
- **`.env` files** hold local settings, often passwords. Copied into an image, they're readable by anyone who can pull it.

Create `.gitignore` with the same entries, for the same reasons: the packages can be reinstalled, and passwords don't belong in Git. The last line is new:

```text
node_modules/
.env
.env.*
!.env.example
```

`!` makes an exception. `.env.example` will list which settings the app needs, with sample values, so it does belong in Git. You'll create it on the [PostgreSQL page](postgresql-setup.md#the-credentials).

### Create the remaining files

The next pages fill these in, so create them empty:

```bash
touch Dockerfile compose.yaml
mkdir src
```

- **`Dockerfile`** will build the app's image.
- **`compose.yaml`** will start the app and PostgreSQL together, with one command.
- **`src/`** will hold the code. Git doesn't track empty folders, so it won't show up in a commit until it has a file in it.

The project now looks like this:

```text
config-store/
├── .dockerignore
├── .gitignore
├── Dockerfile            # empty
├── compose.yaml          # empty
├── node_modules/         # not in Git, not in the image
├── package-lock.json
├── package.json
└── src/                  # empty
```

Check that the dependencies are in place:

```bash
npm ls
```

```text
config-store@1.0.0 /Users/you/apps/config-store
├── body-parser@1.20.9
├── cors@2.8.6
├── express@4.22.3
├── nodemon@3.1.15
├── pg-hstore@2.3.4
├── pg@8.23.1
└── sequelize@6.37.8
```

There's nothing to run yet. The [next page](express-setup.md) writes the server and the Dockerfile.

---

[← Implementing Custom Validation Logic](../template-deep-dive/custom-validation.md) · [↑ Contents](../../README.md) · [Express App Setup →](express-setup.md)
