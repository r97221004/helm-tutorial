# Testing, Building, and Pushing the Docker Images

> Test every route of the finished API with `curl`, build one production image for both amd64 and arm64, push it to Docker Hub, and run the pushed image against a real database.

---

The [previous page](api-routes.md) finished the code. This one checks that it works, then publishes it as a Docker image, which is the form a Helm chart needs.

Keep working in `~/apps/config-store`.

### Test the API

Start with an empty database: `down -v` deletes the old test data. Run the app in the background this time, since you won't be changing any code. The `sleep` gives the server a moment to start:

```bash
docker compose down -v
docker compose up -d --build
sleep 3
```

Every request goes to the same address, so save some typing:

```bash
API=localhost:3000/api/kv
JSON='Content-Type: application/json'
```

Add `-i` to any `curl` below to see the status code too. You can use a tool like [Postman](https://www.postman.com/) instead: the method, the address and the JSON body are all you need.

**List.** There's nothing yet:

```bash
curl $API
```

```text
{"data":[]}
```

**Create.** The first request forgets the key, the second is complete, and the third uses the same key again. Expect 400, 201 and 409:

```bash
curl -X POST $API -H "$JSON" -d '{"value": "blue"}'
curl -X POST $API -H "$JSON" -d '{"key": "primary", "value": "blue"}'
curl -X POST $API -H "$JSON" -d '{"key": "primary", "value": "red"}'
```

```text
{"error":"Both key (1 to 255 characters) and value are required, as strings"}
{"data":{"id":1,"key":"primary","value":"blue","updatedAt":"…","createdAt":"…"}}
{"error":"Key already exists"}
```

> **Gaps in `id` are normal.** PostgreSQL takes the next number before it checks that the key is unique, so the failed create used up number 2. The next pair you create gets 3, and no data is missing.

**Read**, a key that exists and one that doesn't. Expect 200 and 404:

```bash
curl $API/primary
curl $API/secondary
```

```text
{"data":{"id":1,"key":"primary","value":"blue","createdAt":"…","updatedAt":"…"}}
{"error":"Key not found"}
```

**Update**, first without a value, then a real change, then a key that doesn't exist. Expect 400, 200 and 404:

```bash
curl -X PUT $API/primary -H "$JSON" -d '{}'
curl -X PUT $API/primary -H "$JSON" -d '{"value": "yellow"}'
curl -X PUT $API/secondary -H "$JSON" -d '{"value": "yellow"}'
```

```text
{"error":"value is required, as a string"}
{"data":{"id":1,"key":"primary","value":"yellow","createdAt":"…","updatedAt":"…"}}
{"error":"Key not found"}
```

**Delete**, twice. The first has no body to show, so `-i` is the only way to see that it worked. Expect 204 and 404:

```bash
curl -i -X DELETE $API/primary
curl -i -X DELETE $API/primary
```

**A path that doesn't exist.** Expect 404, in JSON like every other error:

```bash
curl localhost:3000/api/nope
```

```text
{"error":"Not found"}
```

If every answer matches, the API works. Leave Compose running: the database is useful again [below](#run-the-pushed-image).

### Log in to Docker Hub

You need a free account on [Docker Hub](https://hub.docker.com/). On this page, replace `<YOUR_DOCKERHUB_USER>` with your username.

Log in with a **personal access token** rather than your password. You can limit what a token may do, and revoke it without touching your account. In Docker Hub's account settings, open **Personal access tokens** and generate one with **Read & Write** permission. Docker Hub shows it only once, so copy it right away. Then:

```bash
docker login -u <YOUR_DOCKERHUB_USER>
```

Paste the token when it asks for a password. Nothing appears as you paste. It ends with `Login Succeeded`.

### Build and push

Most laptops and servers have an `amd64` processor; Apple Silicon Macs and some cloud servers have `arm64`. An image built for one fails on the other with `exec format error`. Build for both, and every machine pulls the version it needs:

```bash
docker build --platform linux/amd64,linux/arm64 \
  -t <YOUR_DOCKERHUB_USER>/config-store:1.0.0 --push .
```

- **`-t`** names the image: your username, the repository, and the version as the tag. Docker Hub creates the repository on the first push.
- **`--push`** uploads the result as soon as it's built, so there's no separate `docker push`.
- **There's no `--target`.** Docker then builds the last stage in the `Dockerfile`, which is [`production`](express-setup.md#the-dockerfile). It skips `development`, since nothing in `production` uses it.

The build for the other architecture runs under emulation, so it takes longer.

> **`Multi-platform build is not supported for the docker driver`?** Docker is using its older image store. In Docker Desktop, turn on **Settings → General → Use containerd for pulling and storing images**, and build again.

Check what's on Docker Hub:

```bash
docker buildx imagetools inspect <YOUR_DOCKERHUB_USER>/config-store:1.0.0 | grep Platform
```

```text
  Platform:    linux/amd64
  Platform:    linux/arm64
  Platform:    unknown/unknown
  Platform:    unknown/unknown
```

Both architectures are there. The two `unknown` entries are records of how each image was built, which Docker adds by itself. You can see the image in a browser too, at `https://hub.docker.com/r/<YOUR_DOCKERHUB_USER>/config-store/tags`. Each version is about 60 MB to download.

> **Check that the repository is public.** It is by default, and the cluster can then pull the image without logging in. The image contains only the code and its packages: `.env` never went in.

### Run the pushed image

So far you've tested the development image. Run the one you pushed, connected to the database Compose is still running:

```bash
docker run --rm -d --name config-store-test \
  --network config-store_config-store-net \
  -p 3001:3000 \
  -e DB_URL='postgresql://config_store_user:config_store_password@db:5432/config_store' \
  <YOUR_DOCKERHUB_USER>/config-store:1.0.0
sleep 3
curl -X POST localhost:3001/api/kv -H 'Content-Type: application/json' \
  -d '{"key": "image", "value": "1.0.0"}'
curl localhost:3000/api/kv
```

The first `curl` writes through the production container, on port 3001. The second reads the same pair through the development one, on port 3000, because both use the same database.

Compose puts the project name, `config-store` after the folder, in front of the network's name. If your folder has another name, find the network with `docker network ls`.

Clean up:

```bash
docker stop config-store-test
docker compose down -v
```

### Releasing a new version

When the code changes, build with a **new tag**, such as `1.0.1`. Don't push different code under a tag you've already used: a node that has `1.0.0` won't pull it again by default, so two nodes could run different code under the same name. The same rule applied to [chart versions](../creating-charts/publishing-github-pages.md#publishing-the-next-version).

### What a chart needs to know

This is everything the image expects from whoever deploys it, in Compose or in Kubernetes:

| What | Value |
|------|-------|
| Image | `<YOUR_DOCKERHUB_USER>/config-store:1.0.0` |
| Port | 3000, or whatever `PORT` says |
| `DB_URL` | required: `postgresql://user:password@host:port/database`. It contains a password, so it belongs in a Secret. |
| Database | PostgreSQL. The app creates its own table, and exits if it can't connect. |
| User | runs as non-root |

That's the end of this optional section. The app, the database and the settings that connect them are exactly what a chart has to describe.

---

[← Implementing API Routes](api-routes.md) · [↑ Contents](../../README.md) · [What Are Subcharts? →](../chart-dependencies/subcharts.md)
