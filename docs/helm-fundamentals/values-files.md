# Setting Values via Files

> Put your values in a YAML file, install with `-f`, and keep the file in Git. Passwords stay out of it: the file only names the Secret that holds them.

---

The [previous page](values-cli.md) set everything with `--set`. Every new setting makes that command longer, and nothing records what you typed. A values file fixes both: the settings live in YAML, and the command stays short.

This page installs WordPress from a file that sets your own username, a password kept out of the file, and three replicas.

### Start clean

Remove the release from the previous page, if you have one, and its database volume. The volume still holds the old passwords, and you're about to choose new ones:

```bash
helm uninstall my-wordpress --ignore-not-found
kubectl delete pvc data-my-wordpress-mariadb-0 --ignore-not-found
```

The file is in this repository, and so are the ones the next pages use. If you haven't cloned it on the VM yet, do it now, and run the commands from its folder:

```bash
cd ~
git clone https://github.com/r97221004/helm-tutorial.git
cd helm-tutorial
```

### Find the keys

Look up each setting on [Artifact Hub](artifact-hub.md), under **Default values**, or with `helm show values`:

| You want | Key |
|----------|-----|
| your own username | `wordpressUsername` |
| your own password | `wordpressPassword`, or `existingSecret` |
| three WordPress Pods | `replicaCount` |

The password has two keys for a reason. `wordpressPassword` takes the password itself, so it would end up in the file, and in Git with it. `existingSecret` takes only the **name** of a Kubernetes Secret that you create. See what the chart expects in it:

```bash
helm show values bitnami/wordpress --version 34.2.7 | grep -A4 '@param existingSecret'
```

```text
## @param existingSecret Name of existing secret containing WordPress credentials
## NOTE: Must contain key `wordpress-password`
## NOTE: When it's set, the `wordpressPassword` parameter is ignored
##
existingSecret: ""
```

The MariaDB chart has the same option, `mariadb.auth.existingSecret`, with the keys `mariadb-root-password` and `mariadb-password`. One Secret can hold all three.

### Create the Secret

The Secret has to exist before the install, because the Pods read their passwords from it:

```bash
kubectl create secret generic custom-wordpress-credentials \
  --from-literal=wordpress-password=lab-password \
  --from-literal=mariadb-root-password=lab-root-password \
  --from-literal=mariadb-password=lab-db-password
```

The name doesn't start with `my-wordpress`, so it's easy to tell apart from the objects Helm manages. This one is yours: `helm uninstall` won't delete it, so a reinstall gets the same passwords.

> `--from-literal` still leaves the passwords in your shell history. That's fine for a lab. In production, a tool such as Sealed Secrets, SOPS or External Secrets usually creates the Secret.

### Write the values file

A values file uses the same structure as the chart's `values.yaml`, but contains **only what you change**. This is [`examples/helm-fundamentals/wordpress.yaml`](../../examples/helm-fundamentals/wordpress.yaml):

```yaml
wordpressUsername: admin
existingSecret: custom-wordpress-credentials
wordpressBlogName: My Helm Blog

replicaCount: 3

service:
  type: NodePort
  nodePorts:
    http: 30080

mariadb:
  auth:
    existingSecret: custom-wordpress-credentials
```

The blog name and the NodePort are the ones you set with `--set` on the previous page.

> Don't start from a copy of `helm show values`. Copying all 1,000+ lines makes it impossible to see what you actually changed, and freezes the chart's defaults into your file so you miss improvements in later versions. Copy in only the keys you change.

### Install with `-f`

Pass the file with `-f`, short for `--values`:

```bash
helm install my-wordpress bitnami/wordpress --version 34.2.7 \
  -f examples/helm-fundamentals/wordpress.yaml
```

Check what the release recorded. It's the file's contents, with the Secret's name but no passwords:

```bash
helm get values my-wordpress
```

```text
USER-SUPPLIED VALUES:
existingSecret: custom-wordpress-credentials
mariadb:
  auth:
    existingSecret: custom-wordpress-credentials
replicaCount: 3
service:
  nodePorts:
    http: 30080
  type: NodePort
wordpressBlogName: My Helm Blog
wordpressUsername: admin
```

Watch the Pods start, and press `Ctrl+C` once they're all ready:

```bash
kubectl get pods -w
```

```text
NAME                            READY   STATUS    RESTARTS      AGE
my-wordpress-5d56b8dfb7-6ph27   1/1     Running   0             2m
my-wordpress-5d56b8dfb7-jdqmg   1/1     Running   2 (1m ago)    2m
my-wordpress-5d56b8dfb7-x75f7   1/1     Running   1 (1m ago)    2m
my-wordpress-mariadb-0          1/1     Running   0             2m
```

Three WordPress Pods, as the file asked. A restart or two is normal here: all three start at once, while the database is still being set up.

Open `http://<YOUR_VM_IP>:30080/wp-admin` and log in as `admin` with `lab-password`. (If a firewall blocks the port, go [through SSH](installing-wordpress.md#open-the-site).)

### Layer several files

Pass `-f` more than once to combine files. Later files override earlier ones, key by key. [`wordpress-scale.yaml`](../../examples/helm-fundamentals/wordpress-scale.yaml) adds only what's needed to scale up:

```yaml
replicaCount: 4
resourcesPreset: small
```

`helm template` renders the result without touching your release:

```bash
helm template my-wordpress bitnami/wordpress --version 34.2.7 --show-only templates/deployment.yaml \
  -f examples/helm-fundamentals/wordpress.yaml \
  -f examples/helm-fundamentals/wordpress-scale.yaml | grep 'replicas:'
```

```text
  replicas: 4
```

This is how one chart serves several environments, the pattern from [The Role of Helm](../helm-intro/role-of-helm.md): a shared file with what every environment has in common, plus a small file per environment. The files below are only an illustration; they aren't in this repository, so don't run the command:

```text
values/
├── common.yaml     # username, blog name, Secret name
├── dev.yaml        # replicaCount: 1, small disks
└── prod.yaml       # replicaCount: 3, ingress.enabled: true, bigger disks
```

```bash
helm install my-wordpress bitnami/wordpress --version 34.2.7 -f values/common.yaml -f values/prod.yaml
```

### Which value wins?

When the same key is set in several places, Helm merges them in this order, lowest to highest:

| Precedence | Source |
|------------|--------|
| 1 (lowest) | the chart's `values.yaml` (and a dependency's own defaults) |
| 2 | `-f` files, in the order given; the last one wins |
| 3 (highest) | `--set`, `--set-string`, `--set-json`, `--set-file` |

`--set` beats every file, wherever it appears on the command line. Preview the result to be sure:

```bash
helm template my-wordpress bitnami/wordpress --version 34.2.7 --show-only templates/deployment.yaml \
  -f examples/helm-fundamentals/wordpress.yaml \
  -f examples/helm-fundamentals/wordpress-scale.yaml \
  --set replicaCount=5 | grep 'replicas:'
```

```text
  replicas: 5
```

3 in `wordpress.yaml`, 4 in `wordpress-scale.yaml`, 5 from `--set`: the `--set` wins. Use `--set` for a one-off override on top of your files, like a test image tag, and keep everything permanent in the files.

### Keep values files in Git

A values file in Git gives you what `--set` never does:

- **Review.** A change to production is a pull request someone can read.
- **History.** `git log` shows who changed which value, when, and why.
- **Reproducibility.** The same chart version plus the same file gives the same release, on any cluster.

The one thing that doesn't belong in Git is a plain-text password. That's why `wordpress.yaml` holds only the Secret's name, and is safe to commit.

### Keep the release

Leave WordPress running if you're continuing: the next pages upgrade it with new values and a new chart version, then roll it back. Part 3's cleanup steps come at the end of those pages.

---

[← Setting Values via the CLI](values-cli.md) · [↑ Contents](../../README.md) · [Upgrading Releases: Setting New Values →](upgrading-values.md)
