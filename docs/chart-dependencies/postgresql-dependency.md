# Adding PostgreSQL as a Chart Dependency

> Find the PostgreSQL chart, list it under `dependencies:` in `Chart.yaml`, and download it with `helm dependency update`. Then see how `Chart.lock`, `build` and `update` work together, and install the app and its database as one release.

---

The [`config-store` chart](config-store-chart.md) installs, but the app crashes without a database. This page adds one, by making Bitnami's `postgresql` chart a [subchart](subcharts.md). The app still won't connect at the end, because nothing tells it where the database is yet, but both will be in the same release.

The finished files are in [`examples/chart-dependencies/postgresql-dependency/config-store/`](../../examples/chart-dependencies/postgresql-dependency/config-store/).

> **No `~/charts/config-store` yet?** Start from the chart as the previous page left it. This overwrites a chart that's already there:
>
> ```bash
> mkdir -p ~/charts
> cp -r ~/helm-tutorial/examples/chart-dependencies/config-store-chart/config-store ~/charts/
> ```
>
> If you don't have `~/helm-tutorial`, run `git clone https://github.com/r97221004/helm-tutorial.git ~/helm-tutorial` first. Then replace `<YOUR_DOCKERHUB_USER>` in `~/charts/config-store/values.yaml` with your username, or with `r97221004` to use the [ready-made image](config-store-chart.md#get-the-image).

### Find the chart

You added the `bitnami` repository in [Part 3](../helm-fundamentals/managing-repositories.md#add-a-repository). Refresh it, and look for PostgreSQL:

```bash
helm repo update
helm search repo bitnami/postgresql
```

```text
NAME                 	CHART VERSION	APP VERSION	DESCRIPTION
bitnami/postgresql   	19.0.0       	19.0.0     	PostgreSQL (Postgres) is an open source object-...
bitnami/postgresql-ha	16.3.2       	17.6.0     	This PostgreSQL cluster solution includes the P...
```

The dependency needs three facts:

- **The name**, `postgresql`. The `bitnami/` in front is only what your machine calls the repository, so leave it out.
- **The chart version**, `19.0.0`. Here the chart and PostgreSQL happen to have the same version, but it's always CHART VERSION you want.
- **The repository's address**. `helm repo list` shows it: `https://charts.bitnami.com/bitnami`.

You may see newer versions than these. Use 19.0.0 anyway, so your output matches this page.

> **The image isn't pinned, only the chart is.** As you saw with [WordPress](../helm-fundamentals/installing-wordpress.md), Bitnami's free images only come as `latest` since August 2025. Chart 19.0.0 therefore runs whichever PostgreSQL `latest` is on the day a node pulls it. That's fine for this lab, but risky for real data: a new major version of PostgreSQL can't read the files of an older one. For production, choose a chart whose images have fixed versions, or a managed database.

### Declare it

In `~/charts/config-store/Chart.yaml`, raise the chart's version, because the chart is about to change:

```yaml
version: 0.2.0
```

And add the dependency at the end of the file:

```yaml
# Charts this chart needs. Run `helm dependency update` after every change here.
dependencies:
  - name: postgresql
    version: 19.0.0
    repository: https://charts.bitnami.com/bitnami
```

Check what Helm makes of it:

```bash
cd ~/charts/config-store
helm dependency list .
```

```text
NAME      	VERSION	REPOSITORY                        	STATUS
postgresql	19.0.0 	https://charts.bitnami.com/bitnami	missing
```

`missing`: it's declared, but it isn't in `charts/`. Until it is, `helm template` and `helm install` stop with an error.

The `.` is the chart's folder. Run these commands inside it, as here, or pass its path, such as `~/charts/config-store`.

### Download it

```bash
helm dependency update .
```

```text
Hang tight while we grab the latest from your chart repositories...
...Successfully got an update from the "bitnami" chart repository
Update Complete. ⎈Happy Helming!⎈
Saving 1 charts
Downloading postgresql from repo https://charts.bitnami.com/bitnami
Pulled: registry-1.docker.io/bitnamicharts/postgresql:19.0.0
Digest: sha256:42aa22aa…
Deleting outdated charts
```

Two things are new in the chart's folder:

```text
config-store/
├── Chart.lock                     # new: the version Helm picked
├── Chart.yaml
├── charts/
│   └── postgresql-19.0.0.tgz      # new: the whole PostgreSQL chart
├── templates/
└── values.yaml
```

`helm dependency list .` now says `ok`.

> **What to commit.** Always commit `Chart.yaml` and `Chart.lock`. The `.tgz` is up to you: leave it out and everyone runs `helm dependency build` after cloning, or commit it and the chart installs without downloading anything. This repository leaves it out, so run `helm dependency build` first if you use the example files. If that stops with `no repository definition`, the machine doesn't know the repository yet: run `helm repo add bitnami https://charts.bitnami.com/bitnami`, and build again.

### Build: what the lock file says

Delete the download, as if you'd just cloned the chart:

```bash
rm -r charts
```

Bring it back from the lock file:

```bash
helm dependency build .
```

```text
…
Saving 1 charts
Downloading postgresql from repo https://charts.bitnami.com/bitnami
…
```

`helm dependency list .` says `ok` again, with the same 19.0.0 as before.

Now change the version in `Chart.yaml` to an older one:

```yaml
    version: 18.12.34
```

And build again:

```bash
helm dependency build .
```

```text
Error: the lock file (Chart.lock) is out of sync with the dependencies file (Chart.yaml). Please update the dependencies with 'helm dependency update'
```

`build` only follows the lock file, and it noticed that the lock file no longer matches. See what's really in `charts/`:

```bash
helm dependency list .
```

```text
NAME      	VERSION 	REPOSITORY                        	STATUS
postgresql	18.12.34	https://charts.bitnami.com/bitnami	wrong version
```

This is the [trap](subcharts.md#three-commands) from the first page. `Chart.yaml` says 18.12.34, but `charts/` still holds 19.0.0, and `helm install` would use 19.0.0 without a word.

### Update: what Chart.yaml says

`update` starts from `Chart.yaml` instead:

```bash
helm dependency update .
```

It downloads the version written there and deletes the old package:

```bash
ls charts
```

```text
postgresql-18.12.34.tgz
```

It also rewrites the lock file:

```bash
grep version Chart.lock
```

```text
  version: 18.12.34
```

All three agree again. Set the version back to `19.0.0` in `Chart.yaml`, and update once more:

```bash
helm dependency update .
```

Check the result before you go on:

```bash
helm dependency list .
```

```text
NAME      	VERSION	REPOSITORY                        	STATUS
postgresql	19.0.0 	https://charts.bitnami.com/bitnami	ok
```

### What the subchart adds

Render the chart, and look at where each object comes from:

```bash
helm template config-store . | grep '^# Source:'
```

```text
# Source: config-store/charts/postgresql/templates/primary/networkpolicy.yaml
# Source: config-store/charts/postgresql/templates/primary/pdb.yaml
# Source: config-store/charts/postgresql/templates/serviceaccount.yaml
# Source: config-store/templates/serviceaccount.yaml
# Source: config-store/charts/postgresql/templates/secrets.yaml
# Source: config-store/charts/postgresql/templates/primary/svc-headless.yaml
# Source: config-store/charts/postgresql/templates/primary/svc.yaml
# Source: config-store/templates/service.yaml
# Source: config-store/templates/deployment.yaml
# Source: config-store/charts/postgresql/templates/primary/statefulset.yaml
# Source: config-store/templates/tests/test-connection.yaml
```

Four lines of YAML added seven objects, including a StatefulSet for the database, a Secret with a generated password, and two Services.

### Install both

PostgreSQL needs a volume, so the cluster needs a default StorageClass. You set one up [before installing WordPress](../helm-fundamentals/installing-wordpress.md#before-you-start-storage). Without one, the database's Pod stays `Pending`; `kubectl get storageclass` should show one marked `(default)`.

```bash
helm install config-store .
```

Wait about a minute, then look at the result:

```bash
kubectl get pods,svc
```

```text
NAME                               READY   STATUS             RESTARTS      AGE
pod/config-store-996b77fc4-8xktm   0/1     CrashLoopBackOff   2 (27s ago)   55s
pod/config-store-postgresql-0      1/1     Running            0             55s

NAME                                 TYPE        CLUSTER-IP      EXTERNAL-IP   PORT(S)    AGE
service/config-store                 ClusterIP   10.43.121.135   <none>        80/TCP     55s
service/config-store-postgresql      ClusterIP   10.43.110.15    <none>        5432/TCP   55s
service/config-store-postgresql-hl   ClusterIP   None            <none>        5432/TCP   55s
…
```

The database is running. The subchart's objects are named after the release, `config-store`, and the subchart, `postgresql`. And `helm list` shows a single release for all of it.

The app still crashes, with the same `DB_URL is not set` as before. Having a database in the release doesn't connect the two: the app must be told the address, the user and the password.

### Clean up

```bash
helm uninstall config-store
kubectl delete pvc data-config-store-postgresql-0
```

The second command matters. Helm [leaves the database's volume behind](../helm-fundamentals/cleaning-up.md), and a later install would find the old data, with the old password in it. The new release generates a new password, so the database looks fine, `Running` and ready, but every login fails with `password authentication failed`.

If that happens, run both commands above, then install again. It deletes everything in the database, so it's only for a lab.

Before connecting the app, you need to control the database: its user, its password and its name. They're set in the subchart's values, and the [next page](passing-values.md) shows how to reach those from your own chart.

---

[← Bootstrapping the Config Store Chart](config-store-chart.md) · [↑ Contents](../../README.md) · [Passing Values from Parent to Subchart →](passing-values.md)
