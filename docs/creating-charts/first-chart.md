# Creating Our First Helm Chart

> A chart can start as nothing more than `Chart.yaml` and plain Kubernetes YAML in `templates/`. Build one for NGINX by hand, check it with `helm template` and `helm lint`, and install it like any other chart.

---

The [previous page](chart-structure.md) took a large chart apart. This one builds the smallest useful chart from scratch: NGINX, as one Deployment and one Service. The templates start as plain YAML, with every value hard-coded. The rest of Part 4 turns them into real templates, one feature at a time, so this chart grows with you.

The chart as it stands at the end of this page is in [`examples/creating-charts/first-chart/nginx/`](../../examples/creating-charts/first-chart/nginx/). Every page that changes the chart has its own folder there, named after the page, so you can always compare your files with the version that matches what you've read.

### Create the chart folder

On the VM, make a folder for your charts, and one inside it for this chart:

```bash
mkdir -p ~/charts/nginx/templates
cd ~/charts
```

The convention is to name the folder after the chart, as here. Helm doesn't insist, and `nginx-chart` would work too: what makes a folder a chart is what's inside it.

Create each file below with any editor on the VM, like `nano` or `vim`. Typing them is the best way to learn the layout, but if you'd rather copy them, use the clone of this repository from [Setting Values via Files](../helm-fundamentals/values-files.md#start-clean):

```bash
git -C ~/helm-tutorial pull                                     # get the latest examples
cp -r ~/helm-tutorial/examples/creating-charts/first-chart/nginx ~/charts/
```

Either way, here's what you'll end up with:

```text
nginx/
├── Chart.yaml
├── values.yaml
├── .helmignore
└── templates/
    ├── deployment.yaml
    └── service.yaml
```

### Chart.yaml

`nginx/Chart.yaml` is the one required file. The name is case-sensitive: Helm looks for exactly `Chart.yaml`, and a file called `chart.yaml` doesn't count, even on macOS.

```yaml
apiVersion: v2
name: nginx
description: A Helm chart for deploying NGINX to Kubernetes
type: application
version: 0.1.0
appVersion: "1.27.0"
```

- **`apiVersion: v2`** is the chart format for Helm 3 and 4. It's always `v2` for a chart you write.
- **`type: application`**, because this chart installs something. A `library` chart [can't be installed](chart-structure.md#chartyaml).
- **`version: 0.1.0`** is the chart's first version. You'll bump it every time the chart changes.
- **`appVersion: "1.27.0"`** is the NGINX version the chart deploys, quoted as the previous page recommended. It's deliberately older than the newest NGINX on [Docker Hub](https://hub.docker.com/_/nginx/tags), so there's a newer version to upgrade to later.

### values.yaml

Create `nginx/values.yaml` with nothing but a comment:

```yaml
# No values yet: the templates are still plain YAML.
```

The templates don't read any values yet. You'll fill this file in once they do, starting on [Adding Values to values.yaml](values-yaml.md).

### The templates

`nginx/templates/deployment.yaml` is an ordinary Deployment, the same YAML you'd give `kubectl apply`:

```yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: nginx
  labels:
    app: nginx
spec:
  replicas: 1
  selector:
    matchLabels:
      app: nginx
  template:
    metadata:
      labels:
        app: nginx
    spec:
      containers:
        - name: nginx
          image: nginx:1.27.0
          ports:
            - containerPort: 80
```

The Pod labels under `template` must include every label in `selector.matchLabels`, or the API server rejects the Deployment.

`nginx/templates/service.yaml` sends traffic on port 80 to every Pod labeled `app: nginx`:

```yaml
apiVersion: v1
kind: Service
metadata:
  name: nginx-svc
  labels:
    app: nginx
spec:
  type: ClusterIP
  selector:
    app: nginx
  ports:
    - protocol: TCP
      port: 80
      targetPort: 80
```

Neither file uses any template syntax. That's allowed: Helm renders them, finds nothing to fill in, and outputs them as they are.

### .helmignore

`nginx/.helmignore` keeps files that aren't part of the chart out of it:

```text
# Files to leave out when Helm loads or packages this chart.
.env
.DS_Store
.git/
```

`.env` is a local settings file that may hold secrets, `.DS_Store` is a file macOS's Finder leaves in every folder it opens, and `.git/` matters if the chart lives in its own Git repository. None of them belong in a package someone else installs. [Packaging Our Helm Chart](packaging.md#helmignore-at-work) puts it to the test.

### Render it with `helm template`

Before installing, see what Helm would send to the cluster:

```bash
helm template ./nginx
```

```text
---
# Source: nginx/templates/service.yaml
apiVersion: v1
kind: Service
metadata:
  name: nginx-svc
  labels:
    app: nginx
spec:
  type: ClusterIP
  selector:
    app: nginx
  ports:
    - protocol: TCP
      port: 80
      targetPort: 80
---
# Source: nginx/templates/deployment.yaml
apiVersion: apps/v1
kind: Deployment
…
```

Two manifests, exactly as you wrote them. Notice the order: the Service comes first, even though `deployment.yaml` sorts first. Helm orders manifests by kind, not by file name, so that objects other objects depend on, like Namespaces, ConfigMaps and Services, are applied first.

The `./` tells Helm this is a folder. Without it, `helm template nginx` still works as long as a folder called `nginx` exists here, but the `./` makes it obvious to the reader, and to you later, that it isn't a chart from a repository.

### Check it with `helm lint`

`helm lint` checks the chart for errors and common mistakes, without contacting the cluster:

```bash
helm lint ./nginx
```

```text
==> Linting ./nginx
[INFO] Chart.yaml: icon is recommended

1 chart(s) linted, 0 chart(s) failed
```

`[INFO]` is only a suggestion: an `icon` URL is shown on sites like Artifact Hub, and a chart you don't publish doesn't need one. A `[WARNING]` is worth fixing, and an `[ERROR]`, like a missing `Chart.yaml` or a template that isn't valid YAML, fails the lint. Run `helm lint` after every change; it's also what a CI pipeline should run on every chart.

What `helm lint` doesn't know is Kubernetes. Misspell `replicas` as `replcas`, or give the selector a label the Pods don't have, and the lint still passes. To catch those before installing, let the API server check the rendered objects without creating them:

```bash
helm template ./nginx | kubectl apply --dry-run=server -f -
```

```text
service/nginx-svc created (server dry run)
deployment.apps/nginx created (server dry run)
```

Despite the word `created`, nothing was. A mistake would show up here as an error naming the field.

### Install it

Install the chart from the folder, exactly as you installed WordPress from a repository:

```bash
helm install my-nginx ./nginx
```

```text
NAME: my-nginx
LAST DEPLOYED: …
NAMESPACE: default
STATUS: deployed
REVISION: 1
DESCRIPTION: Install complete
TEST SUITE: None
```

There's no `NOTES:` section, because the chart has no `NOTES.txt`. Check what was created:

```bash
helm list
kubectl get pods,svc
```

```text
NAME      NAMESPACE  REVISION  UPDATED  STATUS    CHART        APP VERSION
my-nginx  default    1         …        deployed  nginx-0.1.0  1.27.0

NAME                         READY   STATUS    RESTARTS   AGE
pod/nginx-7c79c4bf97-q8zxs   1/1     Running   0          20s

NAME                 TYPE        CLUSTER-IP      EXTERNAL-IP   PORT(S)   AGE
service/kubernetes   ClusterIP   10.96.0.1       <none>        443/TCP   5d
service/nginx-svc    ClusterIP   10.105.38.214   <none>        80/TCP    20s
```

The CHART column comes from `name` and `version` in `Chart.yaml`, and APP VERSION from `appVersion`. This Service is a `ClusterIP`, reachable only from inside the cluster, so there's no nodePort to open as there was [for WordPress](../helm-fundamentals/installing-wordpress.md#open-the-site). `kubectl port-forward` opens a temporary tunnel instead: here, from port 8080 on the VM to the Service's port 80. Confirm NGINX answers:

```bash
kubectl port-forward svc/nginx-svc 8080:80 &   # runs in the background
sleep 2                                       # give it a moment to connect
curl -s localhost:8080 | grep '<title>'
kill %1
```

```text
<title>Welcome to nginx!</title>
```

The terminal also shows `Forwarding from 127.0.0.1:8080 -> 80` from the port-forward, and `Terminated` when `kill` stops it. Both are normal.

> **Why hard-coded names are a problem.** Every name in these templates is fixed: the Deployment is always `nginx`, the Service always `nginx-svc`. Try `helm install second ./nginx` and Helm refuses, because those objects already exist and belong to the `my-nginx` release. A real chart builds its names from the release name, so one chart can be installed many times. That's what [Using Release and Chart Information](built-in-objects.md) adds.

### Clean up

Uninstall the release. The chart has no PersistentVolumeClaims, so [nothing is left behind](../helm-fundamentals/cleaning-up.md):

```bash
helm uninstall my-nginx
kubectl get pods,svc      # after a few seconds, only service/kubernetes remains
```

Keep `~/charts/nginx`: the next pages build on it.

### Why not `helm create`?

`helm create` scaffolds a complete chart in one command. It's a good reference, but not a good first chart: its templates are full of `{{ include … }}`, `{{- with … }}` and `nindent`, and its `values.yaml` sets options you haven't met yet. Building the chart by hand first makes the scaffold readable later. [Creating New Charts with the Helm CLI](helm-create.md), at the end of this part, comes back to it.

---

[← Helm Chart Structure and Files](chart-structure.md) · [↑ Contents](../../README.md) · [Introduction to Go Templates: Part 1 →](go-templates-1.md)
