# Upgrading Releases: Setting New Chart Versions

> Moving a release to a newer chart is the same `helm upgrade`, with a new `--version`. Read the version number before you run it: the first number tells you whether to read the chart's upgrade notes first.

---

The [previous page](upgrading-values.md) changed a release's values and kept the chart at 34.2.7. Charts get new versions too, with bug fixes, new settings and newer images, and staying current is how you get them. The command barely changes. Deciding _which_ version to move to is the real work.

### Find the newer versions

Refresh your local copy of the repository index first. Without it, Helm only knows the versions that existed when you last ran it, as the [repositories page](managing-repositories.md) explained:

```bash
helm repo update
helm search repo bitnami/wordpress --versions | head -5
```

```text
NAME               CHART VERSION  APP VERSION  DESCRIPTION
bitnami/wordpress  34.2.16        7.2.0        WordPress is the world's most popular blogging ...
bitnami/wordpress  34.2.15        7.1.5        WordPress is the world's most popular blogging ...
bitnami/wordpress  34.2.14        7.1.5        WordPress is the world's most popular blogging ...
bitnami/wordpress  34.2.13        7.1.5        WordPress is the world's most popular blogging ...
```

That was the list when this page was written. Bitnami releases often, so yours will start higher. This page upgrades to **34.2.16**. Use the same version to match the output here, or pick the newest one by the rules below.

### Read the version number

Chart versions follow [Semantic Versioning](https://semver.org): `MAJOR.MINOR.PATCH`. Helm rejects a version it can't read as one. What each number means is a promise from the chart's authors, about the chart itself: its values, its templates, how it behaves on upgrade.

| Change    | Example          | Promise                                                      | Before upgrading             |
| --------- | ---------------- | ------------------------------------------------------------ | ---------------------------- |
| **PATCH** | 34.2.7 → 34.2.16 | fixes only; nothing breaks, nothing new                      | upgrade                      |
| **MINOR** | 34.2.16 → 34.3.0 | new features, nothing breaks                                 | skim what's new              |
| **MAJOR** | 34.2.16 → 35.0.0 | something may break: a renamed value, a new database version | read the upgrade notes first |

Two numbers in that list are easy to mix up:

- **CHART VERSION** is the version of the chart: the templates, the defaults, the dependencies. It's what `--version` selects and what the table above is about.
- **APP VERSION** is the version of the software the chart is meant to deploy, here WordPress. A chart patch can bring a new app version (34.2.16 moves from 7.1.4 to 7.2.0), and a new chart can keep the same one. The SemVer promise covers only the chart: "nothing new" in a patch means no new values or behavior to learn, not that the app inside stayed the same. What changed in the app is in the app's own release notes.

Bitnami lists the breaking changes for each major version in the chart's README, under _Upgrading_:

```bash
helm show readme bitnami/wordpress --version 34.2.16 | grep -A2 '^### To 34'
```

```text
### To 34.0.0

This major release bumps the MariaDB version to 13.1. Follow the [upstream instructions](https://mariadb.com/docs/server/server-management/install-and-upgrade-mariadb/upgrading) for upgrading from MariaDB 13.0 to 13.1. No major issues are expected during the upgrade.
```

To cross several majors, read every note in between, and upgrade one major at a time if any of them asks for manual steps. Back up the data before a major upgrade: `helm rollback` restores Kubernetes objects, not a database that a new version has already converted.

34.2.7 to 34.2.16 stays inside 34.2, so it's a patch upgrade. Nothing to read first.

### Run the upgrade

> **Preview it first.** Add `--dry-run=server --hide-secret` to the command below, and Helm prints every object it would send, without changing anything. To see only the _differences_, use the optional [helm-diff](https://github.com/databus23/helm-diff) plugin: `helm diff upgrade` with the same arguments. Helm 4 checks plugin signatures, so follow the Helm 4 steps in its README to install it.

The same command as on the previous page, with the new version:

```bash
helm upgrade my-wordpress bitnami/wordpress --version 34.2.16 \
  -f examples/helm-fundamentals/wordpress.yaml \
  -f examples/helm-fundamentals/wordpress-autoscale.yaml
```

```text
Release "my-wordpress" has been upgraded. Happy Helming!
NAME: my-wordpress
LAST DEPLOYED: …
NAMESPACE: wordpress
STATUS: deployed
REVISION: 3
DESCRIPTION: Upgrade complete
…
```

Passing the values files again matters more on a version upgrade than anywhere else, because each way of passing values decides which chart's defaults you get:

| How you upgrade                         | Your values                            | Defaults from     |
| --------------------------------------- | -------------------------------------- | ----------------- |
| `-f` with all your files (above)        | exactly the files                      | the **new** chart |
| no `-f` or `--set` at all               | the previous revision's                | the **new** chart |
| `--reuse-values -f new.yaml`            | the previous revision's + the new file | the **old** chart |
| `--reset-then-reuse-values -f new.yaml` | the previous revision's + the new file | the **new** chart |

The third row is the trap from the [previous page](upgrading-values.md#what-about---reuse-values): with `--reuse-values`, Helm swaps in the old chart's `values.yaml` for the new one, so any default the new version added or changed never reaches your release. Between 34.2.7 and 34.2.16 `values.yaml` happens not to change, so you'd get away with it this time. Across a minor or major upgrade you usually won't.

The second row works too, but only as long as no one adds a `--set` to the command; then the [CLI page's rule](values-cli.md#upgrading-which-values-survive) applies and every other value is dropped. Passing the files is the version that can't go wrong, which is why a CI pipeline passes them on every run, whether they changed or not.

### Watch the rollout

```bash
kubectl get pods -w
```

Unlike the previous upgrade, this one replaces the Pods, and the site goes down briefly. The WordPress Pods aren't the reason: the Deployment starts a new one and waits for it to be ready before it stops an old one. The database is: MariaDB is a StatefulSet with a single Pod, so nothing takes over while it restarts, and WordPress can't answer without it. In production, plan for that, or run a database with replicas. Press `Ctrl+C` once the Pods settle:

```bash
kubectl get pods
```

```text
NAME                            READY   STATUS    RESTARTS   AGE
my-wordpress-7b9f6c4d8e-k5n2w   1/1     Running   0          2m
my-wordpress-7b9f6c4d8e-p8h4t   1/1     Running   0          1m
my-wordpress-mariadb-0          1/1     Running   0          1m
```

The part after `my-wordpress-` changed (`5d8c7f9b6d` before, `7b9f6c4d8e` now; yours differ). That hash comes from the Pod template, so a new hash means the template changed and Kubernetes rolled out a new ReplicaSet.

### What actually changed

The values are the same, so why did the Pod template change? Compare the rendered manifests of revisions 2 and 3. The same few lines change in every object, so the second line of the command keeps only the lines that differ (`<` is revision 2, `>` is revision 3), tidies quotes and spaces, and lists each one once:

```bash
diff <(helm get manifest my-wordpress --revision 2) <(helm get manifest my-wordpress) \
  | grep '^[<>]' | tr -d '"' | sed 's/  */ /g' | sort -u
```

```text
< app.kubernetes.io/version: 13.1.1
< app.kubernetes.io/version: 7.1.4
< checksum/configuration: …
< helm.sh/chart: mariadb-28.1.6
< helm.sh/chart: wordpress-34.2.7
> app.kubernetes.io/version: 13.1.2
> app.kubernetes.io/version: 7.2.0
> checksum/configuration: …
> helm.sh/chart: mariadb-28.1.9
> helm.sh/chart: wordpress-34.2.16
```

That's the whole upgrade: labels carrying the chart and app versions, for WordPress and its MariaDB dependency, and a checksum of MariaDB's ConfigMap, whose labels changed too. The labels are also on the Pod templates, and any change to a Pod template rolls out new Pods.

Notice what's _not_ in the diff: the image. It didn't change, so revision 3 runs the same image as revision 2:

```bash
kubectl get deploy my-wordpress -o jsonpath='{.spec.template.spec.containers[0].image}{"\n"}'
```

```text
registry-1.docker.io/bitnami/wordpress:latest
```

As the [install page](installing-wordpress.md) warned, Bitnami's free images only come as `latest`. So APP VERSION 7.2.0 is just a label here; which WordPress actually runs depends on what `latest` meant when the node pulled it, and with `pullPolicy: IfNotPresent` the restarted Pods reuse the image already on the node. With a chart that pins image tags, which is most charts and what you want in production, a new app version is a new tag in the diff, and the upgrade really does replace the software.

### Check the history

```bash
helm history my-wordpress
```

```text
REVISION  STATUS      CHART              APP VERSION  DESCRIPTION
1         superseded  wordpress-34.2.7   7.1.4        Install complete
2         superseded  wordpress-34.2.7   7.1.4        Upgrade complete
3         deployed    wordpress-34.2.16  7.2.0        Upgrade complete
```

Revision 3 runs the new chart with the same values as revision 2: a version change and a values change are separate revisions, so if something breaks, you know which one did it.

> **Upgrade often, in small steps.** A patch upgrade every few weeks is routine; a jump across three majors after a year is a project. A tool like Renovate can watch the chart repository and open a pull request that bumps `--version` in your deployment config, so the upgrade gets reviewed like any other change.

Something broke after an upgrade? The [next page](rollbacks.md) breaks one on purpose and rolls it back.

---

[← Upgrading Releases: Setting New Values](upgrading-values.md) · [↑ Contents](../../README.md) · [Rollbacks in Helm →](rollbacks.md)
