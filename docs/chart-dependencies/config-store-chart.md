# Bootstrapping the Config Store Chart

> Scaffold the parent chart with `helm create` and fit it to the `config-store` app: its image, its port, a security context and resource limits. It installs, but the app crashes, because there's no database yet.

---

The [previous page](subcharts.md) explained what subcharts are. Before you can add one, you need a parent chart to add it to. This page writes it, for `config-store`.

### The app in brief

`config-store` is a small API that stores key-value pairs in PostgreSQL. Its code is in [`apps/config-store/`](../../apps/config-store/). For the chart, only this matters:

| What the app does | What the chart has to do |
|-------------------|--------------------------|
| listens on the port in `PORT`, 3000 by default | use the same port in the Deployment |
| answers `GET /` with `Hello World!` | nothing: the scaffold's probes already request `/` |
| reads the database's address and password from `DB_URL`, and exits without it | provide `DB_URL`, on a later page |

### Get the image

The chart needs the app's image on Docker Hub. If you pushed one in the optional section, use that. If you skipped it, pick one of these:

- **Use the ready-made image**, `r97221004/config-store:1.0.0`. It's public, so there's nothing to build and no account to create. Wherever this part says `<YOUR_DOCKERHUB_USER>`, write `r97221004`.
- **Build your own** from the finished code, without writing any. You need Docker and a Docker Hub account.

To build your own, clone this repository on your laptop:

```bash
git clone https://github.com/r97221004/helm-tutorial.git
cd helm-tutorial/apps/config-store
```

Then follow [Log in to Docker Hub](../key-value-store/docker-images.md#log-in-to-docker-hub) and [Build and push](../key-value-store/docker-images.md#build-and-push) from that folder.

### Scaffold the chart

Everything else on this page happens on the VM. Writing a chart by hand was for learning; now use [`helm create`](../creating-charts/helm-create.md):

```bash
cd ~/charts
helm create config-store
```

The next four steps turn the scaffold into a chart for this app. The finished files are in [`examples/chart-dependencies/config-store-chart/config-store/`](../../examples/chart-dependencies/config-store-chart/config-store/).

The scaffold also has templates for an Ingress, an HTTPRoute and autoscaling. They're switched off in `values.yaml` and render nothing, so leave them. In a chart you maintain, you'd [delete what you don't use](../creating-charts/helm-create.md#deleting-an-optional-object).

### 1. The metadata

In `Chart.yaml`, change two fields:

```yaml
description: A key-value store API backed by PostgreSQL
```

```yaml
appVersion: "1.0.0"
```

`appVersion` does real work here: it's the image tag, unless `image.tag` says otherwise. So it has to be a tag you've pushed.

### 2. The image

In `values.yaml`, set the repository, with your Docker Hub username, or `r97221004` for the ready-made image:

```yaml
image:
  repository: "<YOUR_DOCKERHUB_USER>/config-store"
  # This sets the pull policy for images.
  pullPolicy: IfNotPresent
  # Overrides the image tag whose default is the chart appVersion.
  tag: ""
```

Leave `tag` empty, so it follows `appVersion`. With `IfNotPresent`, a node that already has the tag doesn't download it again. That's one more reason to push changed code under a [new tag](../key-value-store/docker-images.md#releasing-a-new-version).

### 3. The port

The scaffold uses one value, `service.port`, for both the Service and the container. That would tell Kubernetes the app listens on 80, while it listens on 3000. The probes would knock on a closed port, and Kubernetes would restart a healthy app over and over.

Give the container a port of its own, as you did for [NGINX](../creating-charts/values-yaml.md#containerportshttp). In `values.yaml`, above the `service:` block and its comment:

```yaml
# The port the app listens on inside the container. The chart passes it to the app as PORT.
containerPorts:
  http: 3000
```

In `templates/deployment.yaml`, replace the `ports:` block with:

```yaml
          env:
            - name: PORT
              value: {{ .Values.containerPorts.http | quote }}
          ports:
            - name: http
              containerPort: {{ .Values.containerPorts.http }}
              protocol: TCP
```

Now one value sets both the port the app opens and the port Kubernetes expects, so they can't drift apart. `quote` is needed because an environment variable must be a string, and a bare `3000` is a number. The Service needs no change: it sends traffic to the port **named** `http`, whatever its number.

### 4. Security and resources

The scaffold comes with sensible settings commented out. `values.yaml` has two similar keys, one right after the other. Leave the first, `podSecurityContext`, as `{}`: its `fsGroup` is for volumes, and the app has none. Change the second, **`securityContext`**.

Uncomment its settings, and remove the `{}` after the key. `{}` is an empty map, and a key can't have an empty map and fields of its own:

```yaml
securityContext:
  capabilities:
    drop:
    - ALL
  readOnlyRootFilesystem: true
  runAsNonRoot: true
  runAsUser: 1000
```

The app doesn't need root, special privileges, or to write files, so nothing stops you from ruling them out.

Do the same for `resources`, with higher limits than the scaffold suggests:

```yaml
resources:
  limits:
    cpu: 200m
    memory: 256Mi
  requests:
    cpu: 100m
    memory: 128Mi
```

`deployment.yaml` copies both blocks into the manifest with `with` and `toYaml`, the [pattern](../template-deep-dive/with-blocks.md) from Part 5, so it needs no change.

### Lint and render

```bash
helm lint ./config-store
```

```text
==> Linting ./config-store
[INFO] Chart.yaml: icon is recommended

1 chart(s) linted, 0 chart(s) failed
```

Then look at the parts you changed:

```bash
helm template config-store ./config-store | grep -E '^kind:|image:|containerPort:'
```

```text
kind: ServiceAccount
kind: Service
kind: Deployment
          image: "<YOUR_DOCKERHUB_USER>/config-store:1.0.0"
              containerPort: 3000
kind: Pod
      image: busybox
```

Check that the image shows the right username, and a tag that's on Docker Hub. The `Pod` at the end is the scaffold's [test](../creating-charts/chart-structure.md#tests), which an install doesn't create.

### Install it, and watch it crash

```bash
helm install config-store ./config-store
```

The release is called `config-store`, the same as the chart, so the objects are too: the `fullname` helper [avoids](../creating-charts/helm-create.md#whats-new) `config-store-config-store`. Helm reports `STATUS: deployed`. Wait half a minute, then look at the Pod:

```bash
kubectl get pods
```

```text
NAME                            READY   STATUS             RESTARTS      AGE
config-store-798bc4756f-kk2w8   0/1     CrashLoopBackOff   2 (13s ago)   40s
```

Ask the app why:

```bash
kubectl logs deploy/config-store
```

```text
DB_URL is not set
```

The chart itself is fine: the image was pulled and the container started. Then the app found no database address, and exited, as it's [meant to](../key-value-store/postgresql-setup.md#connect-with-sequelize). Kubernetes keeps restarting it, with longer and longer pauses.

`deployed` only means that Kubernetes accepted the objects. To make Helm wait for the Pods and report a failure, add [`--wait`](../helm-fundamentals/upgrade-flags.md).

If you see a different status, find it here:

| STATUS | What it means | What to do |
|--------|---------------|------------|
| `Error` | the same crash, caught just before the next restart | nothing, it's expected here |
| `ContainerCreating` | the node is still downloading the image, which can take a minute the first time | wait, and look again |
| `InvalidImageName` | `<YOUR_DOCKERHUB_USER>` is still in `values.yaml` | put in [the right username](#2-the-image) |
| `ErrImagePull`, `ImagePullBackOff` | the image isn't on Docker Hub under that name and tag, or its repository is private | check both on Docker Hub |

After a change to the chart, run `helm upgrade config-store ./config-store`.

### Clean up

```bash
helm uninstall config-store
```

Keep `~/charts/config-store`; the rest of Part 6 builds on it.

The app needs a PostgreSQL database. You could write a StatefulSet, a Service, a Secret and a volume for it yourself. The [next page](postgresql-dependency.md) adds a chart that already has them.

---

[← What Are Subcharts?](subcharts.md) · [↑ Contents](../../README.md) · [Adding PostgreSQL as a Chart Dependency →](postgresql-dependency.md)
