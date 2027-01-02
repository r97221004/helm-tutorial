# What Are Subcharts?

> A subchart is a complete chart that another chart depends on, such as a database. List it in `Chart.yaml`, let Helm download it into `charts/`, and both install as one release. `Chart.lock` records the exact versions.

---

Part 5 ended with a chart that stands on its own. Most real applications don't: they need a database, a cache or a message queue, and someone has already written a good chart for each. Part 6 shows how to use those charts inside yours.

The example is `config-store`, the small API from the [optional section](../key-value-store/project-setup.md), which keeps its data in PostgreSQL. You don't need to have written it: a chart only needs its [Docker image and a few facts about it](../key-value-store/docker-images.md#what-a-chart-needs-to-know). Over the next pages you'll write a chart for the app, add PostgreSQL as a dependency, and connect the two. This page covers the ideas first.

### A chart inside a chart

A **dependency** is a chart that your chart needs, or can use for an optional feature. Once it's inside your chart, it's called a **subchart**, and yours is the **parent**. The two words mean nearly the same thing.

You've already installed some. The WordPress chart from Part 3 has three:

```mermaid
---
config:
  look: handDrawn
  layout: dagre
  theme: default
  flowchart:
    wrappingWidth: 300
  themeVariables:
    fontFamily: '"Comic Sans MS", "Comic Sans", "Segoe Print", "Bradley Hand", cursive'
    clusterBkg: '#94A3B81A'
    clusterBorder: '#94A3B8'
    lineColor: '#94A3B8'
    edgeLabelBackground: '#F1F5F9'
  themeCSS: |
    .edgeLabel, .edgeLabel p, .edgeLabel span { color: #1E293B !important; }
    .edgeLabel p { padding: 0 5px !important; }
    .cluster-label span, .cluster-label p { color: #1E293B !important; }
    .cluster-label p { background-color: #F1F5F9 !important; padding: 0 5px !important; }
    .node path:first-of-type, .rough-node path:first-of-type, .cluster path:first-of-type { stroke-width: 6.5px !important; }
---
flowchart LR
    subgraph parent["📦 wordpress · the parent chart"]
        direction TB
        own["🧩 its own templates<br/>Deployment · Service · …"]
        db["🗄️ mariadb<br/>the database"]
        cache["⚡ memcached<br/>an optional cache"]
        lib["📚 common<br/>shared helpers, no objects"]
    end
    rel["☸️ one release<br/>my-wordpress"]

    own --> rel
    db --> rel
    cache -.->|"if enabled"| rel
    lib -.->|"used by templates"| own

    classDef ctrl fill:#DBEAFE,stroke:#2563EB,stroke-width:2px,color:#1E293B
    classDef eng fill:#FBBF24,stroke:#B45309,stroke-width:3px,color:#1E293B
    classDef tgt fill:#DCFCE7,stroke:#16A34A,stroke-width:2px,color:#1E293B
    class own eng
    class db,cache,lib ctrl
    class rel tgt
    style parent fill:#94A3B81A,stroke:#94A3B8
```

They show the three usual reasons to have one:

| Use | Example | What it saves you |
|-----|---------|-------------------|
| **A service the app needs** | `mariadb`, `postgresql` | writing and maintaining a database's YAML |
| **An optional or shared service** | `memcached`, or an internal chart that several teams use | repeating the same setup in every chart |
| **Shared helpers** | `common`, a [library chart](../creating-charts/chart-structure.md#chartyaml) | writing the same named templates again. It creates no objects itself. |

> **A subchart isn't always the right home for a database.** It suits development, demos and small installs. In production, many teams run the database separately, often as a managed cloud service, so that its data doesn't depend on the app's release. A good chart supports both, by making the subchart [optional](#switching-a-subchart-off).

### One release

The parent and its subcharts install **together, as one release**. They share its name and namespace, and one `helm upgrade`, `helm rollback` or `helm uninstall` covers them all. The exception you already know still applies: uninstalling usually [leaves the database's PVC behind](../helm-fundamentals/cleaning-up.md).

"Together" doesn't mean "in order", though. Helm sends every object to the cluster without waiting for the database to be ready before it creates the app. The app has to cope with that. `config-store` does: it exits if it can't connect, and Kubernetes restarts it until it can.

### Declare it in Chart.yaml

Dependencies go in a list in `Chart.yaml`. The version and the address here are only placeholders; the real ones come [later](postgresql-dependency.md):

```yaml
apiVersion: v2
name: config-store
version: 0.1.0
dependencies:
  - name: postgresql
    version: "~1.2.0"
    repository: https://charts.example.com
```

- **`name`** is the chart's name in its repository.
- **`version`** is the **chart's** version, not PostgreSQL's. It can be exact, such as `1.2.3`, or a range: `~1.2.0` means any 1.2.x.
- **`repository`** says where to download it: an `https://` address for a classic repository, `oci://` for a [registry](../helm-fundamentals/managing-repositories.md#oci-registries-no-repo-add-needed), or `file://` for a folder on your machine. Leave it out if you put the chart into `charts/` yourself.
- **`alias`**, which is optional, gives the subchart another name. You need it to use the same chart twice, for example for two separate databases.

#### Switching a subchart off

A `condition` names a value that turns the subchart on or off. This is how WordPress declares its database:

```yaml
  - name: mariadb
    version: 28.1.6
    repository: oci://registry-1.docker.io/bitnamicharts
    condition: mariadb.enabled
```

Install WordPress with `--set mariadb.enabled=false`, and none of the database's objects are created. That's for when you already have a database elsewhere: WordPress still needs one, so you'd also set `externalDatabase.host` and the other `externalDatabase` values to say where it is.

`tags` does the same for a whole group of subcharts. [Conditionally Enabling Subcharts](conditional-subcharts.md) covers both.

### Where it lives: charts/

Subcharts go in the parent's `charts/` folder, in either of two forms:

```text
config-store/
├── Chart.yaml
├── Chart.lock
├── charts/
│   ├── postgresql-1.2.3.tgz    # a package, as Helm downloads it
│   └── my-subchart/            # or a folder, with its own Chart.yaml and templates/
├── templates/
└── values.yaml
```

Packages are the usual form for other people's charts. A folder suits a subchart you write yourself and keep next to the parent.

> **Helm renders everything in `charts/`, listed or not.** A chart left there installs with the parent even if `Chart.yaml` doesn't mention it. Two commands notice: `helm lint` fails with `chart metadata is missing these dependencies`, and `helm dependency list` warns that the folder `is not in Chart.yaml`. List every subchart.

### Chart.lock

`Chart.yaml` above allows any 1.2.x, so two people could download different versions on different days. **`Chart.lock`** prevents that. Helm writes it when it picks the versions, and it records exactly which ones. Here it picked 1.2.3, the newest 1.2.x at the time:

```yaml
dependencies:
- name: postgresql
  repository: https://charts.example.com
  version: 1.2.3
digest: sha256:8ccc36…
generated: "…"
```

The `digest` is a fingerprint of the dependency list, not of the downloaded files. Helm uses it to notice that `Chart.yaml` has changed since the lock file was written. It's the same idea as `package-lock.json` in Node.js. Don't edit it by hand, and commit it to Git with `Chart.yaml`.

### Three commands

| Command | What it does | When to run it |
|---------|--------------|----------------|
| `helm dependency list <chart>` | compares `Chart.yaml` with what's in `charts/` | to check |
| `helm dependency update <chart>` | picks versions that match `Chart.yaml`, downloads them, and **rewrites** `Chart.lock` | after changing `dependencies:` |
| `helm dependency build <chart>` | downloads exactly the versions in `Chart.lock` | after a fresh clone, or in CI |

`helm dep` is the short form of `helm dependency`.

`build` never chooses a version, so it stops if the two files disagree:

```text
Error: the lock file (Chart.lock) is out of sync with the dependencies file (Chart.yaml). Please update the dependencies with 'helm dependency update'
```

That's what you want in CI: a forgotten `update` fails the pipeline instead of installing something nobody tested. For a classic `https://` repository, `build` also needs `helm repo add` first, while `update` doesn't.

> **Changing `Chart.yaml` alone changes nothing.** Helm installs what's in `charts/`. If the chart is missing there, `helm install` stops with an error. But if an **older version** is there, `helm install`, `helm template`, `helm lint` and `helm package` all use it without a word. Only `helm dependency list` shows it, with the status `wrong version`. So run `helm dependency update` after every change to `dependencies:`.

### See it on WordPress

On the VM, download the chart again, unpacked into `~/wordpress`:

```bash
cd ~
helm pull bitnami/wordpress --version 34.2.7 --untar
```

List its dependencies:

```bash
helm dependency list ./wordpress
```

```text
NAME     	VERSION	REPOSITORY                              	STATUS
memcached	8.8.7  	oci://registry-1.docker.io/bitnamicharts	unpacked
mariadb  	28.1.6 	oci://registry-1.docker.io/bitnamicharts	unpacked
common   	2.41.0 	oci://registry-1.docker.io/bitnamicharts	unpacked
```

STATUS is the column to read:

| Status | Meaning |
|--------|---------|
| `ok` | the package in `charts/` matches `Chart.yaml` |
| `unpacked` | it's there as a folder, and matches |
| `missing` | it's listed but not in `charts/`: run `update` or `build` |
| `wrong version` | the version in `charts/` doesn't match `Chart.yaml`: run `update` |

Now see which chart each object comes from:

```bash
helm template my-wordpress ./wordpress | grep '^# Source:' | cut -d/ -f1-3 | sort | uniq -c
```

```text
   8 # Source: wordpress/charts/mariadb
   1 # Source: wordpress/templates/deployment.yaml
   1 # Source: wordpress/templates/networkpolicy.yaml
   1 # Source: wordpress/templates/pdb.yaml
   1 # Source: wordpress/templates/pvc.yaml
   1 # Source: wordpress/templates/secrets.yaml
   1 # Source: wordpress/templates/serviceaccount.yaml
   1 # Source: wordpress/templates/svc.yaml
```

The first line counts the database's objects: eight, from `wordpress/charts/mariadb`, rendered by the same command and part of the same release. `memcached` and `common` don't appear: the first is off by default, and the second is a library. Remove the folder:

```bash
rm -rf ~/wordpress
```

The [next page](config-store-chart.md) writes the parent chart, for `config-store` itself.

---

[← Testing, Building, and Pushing the Docker Images](../key-value-store/docker-images.md) · [↑ Contents](../../README.md) · [Bootstrapping the Config Store Chart →](config-store-chart.md)
