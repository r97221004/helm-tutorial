# Managing Helm Repositories

> A chart repository is a web server with an index of charts. `helm repo` registers repositories on your machine, keeps a local copy of their index, and lets you search and download charts by name.

---

To install `bitnami/wordpress` by name, Helm first needs to know where `bitnami` lives. That's what `helm repo` manages. Everything on this page runs on your machine; none of it needs the cluster.

### How a repository works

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
    subgraph remote["🌐 chart repository"]
        direction TB
        idx["📇 index.yaml<br/>every chart · every version<br/>download URL"]
        tgz["📦 chart packages<br/>app-chart-2.1.0.tgz · …<br/>at the URL the index lists"]
    end

    subgraph local["💻 your machine"]
        direction TB
        cfg["📝 repositories.yaml<br/>name → URL"]
        cache["📁 cached index<br/>bitnami-index.yaml"]
        cli["⎈ helm CLI"]
    end

    cli -->|"helm repo add"| cfg
    idx ==>|"helm repo add / update<br/>download the index"| cache
    cli -.->|"helm search repo<br/>reads the cache only"| cache
    tgz -->|"helm install / pull<br/>download the chart"| cli

    classDef ctrl fill:#DBEAFE,stroke:#2563EB,stroke-width:2px,color:#1E293B
    classDef eng fill:#FBBF24,stroke:#B45309,stroke-width:3px,color:#1E293B
    classDef tgt fill:#DCFCE7,stroke:#16A34A,stroke-width:2px,color:#1E293B
    class idx,tgz ctrl
    class cli eng
    class cfg,cache tgt
    linkStyle 1 stroke:#D97706,stroke-width:3px
    style remote fill:#94A3B81A,stroke:#94A3B8
    style local fill:#94A3B81A,stroke:#94A3B8
```

A classic Helm repository is just files on a web server: an `index.yaml` listing every chart, every version and its download URL, and the chart packages at those URLs. The packages usually sit next to the index, but the URL can point anywhere; Bitnami's point at its OCI registry, as [the end of this page](#oci-registries-no-repo-add-needed) shows. Helm keeps two things locally:

- **`repositories.yaml`**: the short name you chose (`bitnami`) and its URL.
- **The cached index**: a copy of the repository's `index.yaml`. `helm search repo` reads this copy, never the network.

`helm env` shows where both live on your machine (`HELM_REPOSITORY_CONFIG` and `HELM_REPOSITORY_CACHE`).

### Add a repository

```bash
helm repo add bitnami https://charts.bitnami.com/bitnami
```

```text
"bitnami" has been added to your repositories
```

The name `bitnami` is yours to choose. It's the prefix you'll type in `bitnami/wordpress`.

### List, search and inspect

```bash
helm repo list
```

```text
NAME     URL
bitnami  https://charts.bitnami.com/bitnami
```

Search the cached index by keyword:

```bash
helm search repo wordpress
```

```text
NAME                     CHART VERSION  APP VERSION  DESCRIPTION
bitnami/wordpress        34.2.7         7.1.4        WordPress is the world's most popular blogging ...
bitnami/wordpress-intel  2.1.31         6.1.1        DEPRECATED WordPress for Intel is the most popu...
```

Add `--versions` to see every release of a chart, not just the newest:

```bash
helm search repo bitnami/wordpress --versions | head -4
```

Look inside a chart without installing it:

```bash
helm show chart  bitnami/wordpress    # Chart.yaml: version, appVersion, dependencies
helm show values bitnami/wordpress    # every setting and its default
helm show readme bitnami/wordpress    # the chart's documentation
```

> Your output will show newer versions than the ones on this page. That's expected: the cached index is a snapshot of the repository at the moment you added or updated it.

### Update the cached index

The cache doesn't refresh itself. When a repository publishes a new chart version, your machine doesn't know until you run:

```bash
helm repo update            # all repositories
helm repo update bitnami    # just one
```

Run it before installing or upgrading, so `helm search repo` and `helm install` see the latest versions. Forgetting it is the usual reason a version you saw on Artifact Hub "doesn't exist".

### Download a chart

`helm install` downloads the chart for you. To keep a copy, for example to read its templates, pull it:

```bash
helm pull bitnami/wordpress --version 34.2.7            # wordpress-34.2.7.tgz
helm pull bitnami/wordpress --version 34.2.7 --untar    # a wordpress/ folder
```

### Private repositories

Public repositories need no credentials. A private one, such as your team's internal charts, does:

```bash
# classic HTTP repository: credentials are saved with the repository entry
helm repo add internal https://charts.example.com --username <USER> --password-stdin

# OCI registry: log in once per registry, like docker login
echo "$TOKEN" | helm registry login registry.example.com --username <USER> --password-stdin
```

`--password-stdin` keeps the password out of your shell history. Note that `helm repo add` stores the credentials in plain text in `repositories.yaml`.

### Remove a repository

> Don't run this now: the next pages install from `bitnami`. If you do, add it back with `helm repo add`.

```bash
helm repo remove bitnami
```

This only removes the name and cached index from your machine. Releases already installed from that repository keep running, and `helm rollback` still works, since each revision stores its own copy of the chart. But `helm upgrade my-wordpress bitnami/wordpress` fails until you add the repository back, because Helm can no longer resolve `bitnami/`.

### OCI registries: no `repo add` needed

Charts can also live in an **OCI registry**, the same kind of registry that stores container images. There's no index to download: you refer to the chart by its full `oci://` URL.

```bash
helm show chart oci://registry-1.docker.io/bitnamicharts/wordpress --version 34.2.7
```

`helm install`, `helm pull` and the other commands take the same `oci://` reference in place of `bitnami/wordpress`.

| | Classic HTTP repository | OCI registry |
|---|---|---|
| Setup | `helm repo add`, then `helm repo update` | none |
| Chart reference | `bitnami/wordpress` | `oci://registry-1.docker.io/bitnamicharts/wordpress` |
| Search | `helm search repo` | not supported; search Artifact Hub or the registry |
| Publish | upload `.tgz` + regenerate `index.yaml` | `helm push` |

Bitnami offers both. In fact, entries in its HTTP index point at its OCI registry, so `helm install bitnami/wordpress` downloads the same package. This tutorial uses `bitnami/wordpress` because the short name is easier to read.

### Commands on this page

| Command | What it does |
|---------|--------------|
| `helm repo add <name> <url>` | register a repository and download its index |
| `helm repo list` | show registered repositories |
| `helm repo update [name]` | refresh the cached index |
| `helm repo remove <name>` | unregister a repository |
| `helm search repo <keyword>` | search the cached indexes |
| `helm search hub <keyword>` | search Artifact Hub |
| `helm show chart\|values\|readme <chart>` | inspect a chart without installing it |
| `helm pull <chart>` | download a chart package |

---

[← Exploring Artifact Hub](artifact-hub.md) · [↑ Contents](../../README.md) · [Installing the WordPress Chart →](installing-wordpress.md)
