# Helm Chart Structure and Files

> A chart is a folder with a fixed layout. Only `Chart.yaml` is required; everything else is a convention Helm knows how to use. The WordPress chart you installed in Part 3 uses many of them.

---

The [architecture page](../helm-intro/architecture.md#the-chart-files) showed the layout a new chart starts with. Before you write one yourself, this page goes through each file and folder: what it's for, whether you need it, and what Helm does with it. The examples come from a real, mature chart: `bitnami/wordpress` 34.2.7, the one from Part 3.

On a first read, concentrate on `Chart.yaml`, `values.yaml` and `templates/`, the three the next pages use. Come back for the rest when you need it.

### Look inside a real chart

Download the chart and unpack it on the VM, as on [Managing Helm Repositories](../helm-fundamentals/managing-repositories.md):

```bash
cd ~
helm pull bitnami/wordpress --version 34.2.7 --untar
ls -A wordpress wordpress/templates wordpress/charts
```

`ls` prints flat lists; drawn as a tree and trimmed to the parts this page covers, it looks like this:

```text
wordpress/
├── Chart.yaml              # name, versions, dependencies
├── values.yaml             # 1,479 lines of defaults
├── README.md               # 945 lines of documentation
├── .helmignore             # files left out of the package
├── .relok8s-images.yaml    # Bitnami's own tooling, not a Helm file
├── charts/                 # the dependencies, each a complete chart
│   ├── common/
│   ├── mariadb/
│   └── memcached/
└── templates/
    ├── NOTES.txt           # printed after install and upgrade
    ├── _helpers.tpl        # named templates, not rendered on its own
    ├── deployment.yaml     # one template per kind of object…
    ├── svc.yaml
    ├── ingress.yaml
    ├── pvc.yaml
    ├── secrets.yaml
    └── …                   # 21 files in all
```

### The full layout

Here is every file and folder Helm gives a meaning to. The WordPress chart doesn't have them all, and neither will yours:

| Path | Required? | What it is |
|------|-----------|------------|
| `Chart.yaml` | **yes** | metadata: name, versions, type, dependencies |
| `Chart.lock` | no, generated | the exact dependency versions Helm resolved |
| `values.yaml` | no, but almost always | the default values for the templates |
| `values.schema.json` | no | a JSON Schema that checks the values before rendering |
| `README.md` | no, but expected | documentation for the people installing the chart |
| `LICENSE` | no | the chart's license, as plain text |
| `.helmignore` | no | files to leave out when Helm loads or packages the chart |
| `charts/` | no | dependency charts, also called **subcharts** |
| `crds/` | no | CustomResourceDefinitions, installed before anything else |
| `templates/` | no, but it's where the work is | the templates Helm renders into Kubernetes manifests |
| `templates/NOTES.txt` | no | a message printed after install and upgrade |
| `templates/_*.tpl` | no | named templates (helpers) that other templates reuse |
| `templates/tests/` | no | by convention, where test Pods for `helm test` live |

A chart with only `Chart.yaml` is valid. It just installs nothing.

You can add other files too, like a config file in `files/`. Helm packages them but does nothing with them on its own; a template can read one with `{{ .Files.Get "files/app.conf" }}`.

### Chart.yaml

`Chart.yaml` is the chart's identity card. Here is WordPress's, trimmed and commented:

```yaml
apiVersion: v2              # chart format: v2 for Helm 3 and 4
name: wordpress
version: 34.2.7             # the chart's version: MAJOR.MINOR.PATCH
appVersion: 7.1.4           # the WordPress version it deploys: any string
description: "WordPress is the world's most popular blogging and content management platform. …"
keywords:
  - blog
  - cms
  - wordpress
dependencies:
  - name: mariadb
    version: 28.1.6
    repository: oci://registry-1.docker.io/bitnamicharts
    condition: mariadb.enabled         # skipped when mariadb.enabled is false
  - name: memcached
    version: 8.8.7
    repository: oci://registry-1.docker.io/bitnamicharts
    condition: memcached.enabled
  - name: common
    version: 2.41.0
    repository: oci://registry-1.docker.io/bitnamicharts
```

| Field | Required? | What it means |
|-------|-----------|---------------|
| `apiVersion` | yes | `v2` for any chart you write. `v1` is the Helm 2 format, which kept dependencies in a separate `requirements.yaml`; you'll only see it in old charts. |
| `name` | yes | the chart's name. Keep it the same as the folder name; `helm package` names the `.tgz` after it. |
| `version` | yes | the chart's version, in [SemVer](https://semver.org/) (`MAJOR.MINOR.PATCH`). Write all three numbers: Helm rejects something like `abc`, but lets a sloppy `1.2` through. |
| `appVersion` | no | the version of the app inside, shown as APP VERSION in `helm list`. Any string, like `7.1.4`, `2024-06` or a Git SHA. Quote it, so YAML doesn't turn `1.10` into the number `1.1`. |
| `description` | no | one line about the chart, shown by `helm search` |
| `type` | no | `application` (the default) or `library`. See below. |
| `keywords` | no | words that describe the chart; `helm search repo` matches them too |
| `dependencies` | no | other charts to install with this one. See [charts/](#charts) below. |
| `kubeVersion` | no | the Kubernetes versions the chart supports, like `">=1.30.0"`. On any other version, Helm stops with an error before installing. |

The two versions move independently. Bump `version` on **every** change to the chart, even one that only changes `appVersion`. A new WordPress release means a new `appVersion` and a new chart `version`; a fix to a template means a new chart `version` only. [Versioned packages](../helm-intro/benefits.md#-versioned-packages) covered why that matters.

> **Application or library.** An `application` chart creates objects, like WordPress. A `library` chart only provides named templates for other charts to use, and Helm refuses to install it on its own. WordPress's `common` dependency is a library chart: it creates nothing, it supplies the helpers that WordPress, MariaDB and Memcached share.

### values.yaml and values.schema.json

`values.yaml` holds the defaults that every install starts from, the first row in the [precedence table](../helm-fundamentals/values-files.md#which-value-wins). Whatever might differ between installs belongs here instead of being hard-coded in a template, so users can change it without editing the chart. WordPress's 1,479 lines show how far that goes for a chart everyone uses; for your own app, the [over-templating](../helm-intro/benefits.md#-over-templating) rule still applies.

`values.schema.json` is an optional [JSON Schema](https://json-schema.org/) for those values. Helm checks the merged values against it on `install`, `upgrade`, `lint` and `template`, and stops with an error before rendering anything, for example when `replicaCount` is a string or a required key is missing.

### README.md and LICENSE

The README is for the people installing your chart: what it deploys, its prerequisites, how to install it, and what every value does. That's what makes WordPress's 945 lines long, and why mature public charts like it are good models when you write your own. `helm show readme bitnami/wordpress --version 34.2.7` prints it without downloading the chart.

`LICENSE` is a plain-text license for the chart itself. WordPress doesn't ship one; it states its license in an annotation in `Chart.yaml` instead.

### .helmignore

`.helmignore` lists files Helm should skip when it loads the chart from a folder or packages it into a `.tgz`, one pattern per line, like `*.md` or `.git/`. Use it to keep editor files, CI config and notes out of the package. WordPress's ends with two entries of its own:

```text
# Changelog
CHANGELOG.md
# Schema validation (temporarily disabled)
values.schema.json
```

So the WordPress source has a schema, but the published chart doesn't: `.helmignore` dropped it from the package.

> **It looks like `.gitignore`, but it isn't.** `**` isn't supported and stops Helm with an error. And don't use `!` to make an exception: Helm skips every file that *doesn't* match the `!` pattern, so adding `!keep.md` drops even `Chart.yaml`, and Helm fails with `Chart.yaml file is missing`. List what to skip instead.

### charts/

`charts/` holds the chart's dependencies. Each one is a complete chart with its own `Chart.yaml`, `values.yaml` and `templates/`, and can have dependencies of its own: `wordpress/charts/mariadb/charts/common/` is in there too.

You don't copy them in by hand: you list them under `dependencies:` in `Chart.yaml`, and `helm dependency update` downloads them into `charts/`.

It also writes `Chart.lock`, which records the exact versions it picked. That matters when `Chart.yaml` gives a range, like `1.x.x`. Commit the lock file to Git: `helm dependency build` then downloads those same versions, on a colleague's machine or in CI, instead of whatever is newest that day.

When you install the parent chart, its dependencies' templates render as part of the same release, and values under a dependency's name, like `mariadb:`, are passed to it, as you saw on the [previous page](why-own-charts.md#6-reusing-existing-charts).

### crds/

`crds/` holds CustomResourceDefinitions, as plain YAML that isn't templated. Helm installs them before anything else, and never upgrades or deletes them afterwards, as [Benefits](../helm-intro/benefits.md#-upgrades-need-care) noted. You'll mostly see it in charts that install an operator; WordPress has none.

### templates/

Every file in `templates/` goes through Helm's template engine. The result is the Kubernetes manifests Helm sends to the cluster, as on [What happens on `helm install`](../helm-intro/architecture.md#what-happens-on-helm-install). WordPress has one file per kind of object: `deployment.yaml`, `svc.yaml`, `ingress.yaml`, `pvc.yaml`, and so on. Apart from two special cases below, file names are only for people: Helm renders `svc.yaml` the same as it would `service.yaml`.

Those two are files whose name tells Helm not to treat their output as a manifest: names starting with `_`, and `NOTES.txt`. Test Pods, the third section below, are ordinary templates with an annotation.

#### Files starting with `_`

A file whose name starts with an underscore is never rendered as a manifest. Helm still reads it, so it's where **named templates** live: snippets defined once and reused by other templates, like a name or a set of labels. By convention it's called `_helpers.tpl`. Here's one of the definitions in WordPress's, which runs to 299 lines:

```yaml
{{- define "wordpress.image" -}}
{{- include "common.images.image" (dict "imageRoot" .Values.image "global" .Values.global) -}}
{{- end -}}
```

`deployment.yaml` then writes `{{ include "wordpress.image" . }}` wherever it needs the image name. The rule is the underscore, not the name `_helpers.tpl`: the `common` library chart has sixteen such files, `_labels.tpl`, `_names.tpl`, `_images.tpl` and more.

#### NOTES.txt

`NOTES.txt` is also a template, but its output is printed to your terminal after `helm install` and `helm upgrade`, never sent to the cluster. It's the text you saw after `NOTES:` when you [installed WordPress](../helm-fundamentals/installing-wordpress.md). The first lines of WordPress's:

```text
CHART NAME: {{ .Chart.Name }}
CHART VERSION: {{ .Chart.Version }}
APP VERSION: {{ .Chart.AppVersion }}
```

Because it's a template, it can print the release's own names and ports, so its instructions work as they are, whatever the release is called. `helm get notes <release>` shows it again later.

#### tests/

`templates/tests/` is where charts keep test Pods: a Pod that, say, curls the app's Service and exits 0 if it answers. After an install, `helm test <release>` runs them and reports which passed.

Unlike the two cases above, the name means nothing to Helm. A test is an ordinary template, rendered like any other, so it shows up in `helm template` output. What makes it a test is an annotation, `helm.sh/hook: test`: Helm then leaves it out of the install and creates the Pod only when you run `helm test`. Without the annotation, it's just a Pod, created on install wherever the file lives. WordPress ships no tests; `helm create` scaffolds one, `tests/test-connection.yaml`, which you'll run on [Creating New Charts with the Helm CLI](helm-create.md).

### See the rules for yourself

`helm template` renders the chart locally without installing anything, and marks each manifest with the file it came from:

```bash
helm template my-wordpress ./wordpress | grep '^# Source:'
```

Each line is one manifest, from `wordpress/templates/` or from a subchart under `wordpress/charts/`. Look for what's missing: there's no line for `_helpers.tpl`, and none for `NOTES.txt`. Some ordinary templates are missing too, like `ingress.yaml` and `hpa.yaml`; they render nothing until their values switch them on, as [Conditionally Deploying Kubernetes Resources](conditionals.md) explains later in this part.

When you're done exploring, remove the folder:

```bash
rm -rf ~/wordpress
```

---

[← Why Create Our Own Charts?](why-own-charts.md) · [↑ Contents](../../README.md) · [Creating Our First Helm Chart →](first-chart.md)
