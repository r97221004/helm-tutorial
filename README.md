# Helm in Practice

<p align="center">
  <img src="docs/images/helm-logo.svg" width="120" alt="Helm logo" />
</p>

> _Learn Helm by installing real charts and building your own, one concept at a time._

![Helm](https://img.shields.io/badge/Helm-4-0F1689?logo=helm&logoColor=white)
![Kubernetes](https://img.shields.io/badge/Kubernetes-1.30%2B-326CE5?logo=kubernetes&logoColor=white)
[![License: MIT](https://img.shields.io/badge/License-MIT-green)](LICENSE)

> **Problem**: _TODO_
>
> **Solution**: _TODO_

## What You'll Learn

_TODO_

## Prerequisites

_TODO_ — 建議先完成 [Kubernetes in Practice](https://github.com/r97221004/k8s-tutorial)。

## Table of Contents

**Part 1 — What is Helm?**

- [**The Role of Helm in Kubernetes**](docs/helm-intro/role-of-helm.md) — Kubernetes has no idea which objects form one app; Helm packages them as charts and tracks installs as releases.
- [**Benefits and Limitations of Helm**](docs/helm-intro/benefits.md) — seven benefits and five limitations: simpler deployments, consistent environments and rollbacks, weighed against templating complexity, chart security, in-cluster state and risky upgrades.
- [**Helm vs. Kustomize**](docs/helm-intro/helm-vs-kustomize.md) — templates and values vs. base and patches: the same change both ways, and when to use which.
- [**Helm Architecture**](docs/helm-intro/architecture.md) — how developers, chart repositories and CI/CD fit together; the chart files and common commands; and what `helm install` does, from rendering to the release Secret.

**Part 2 — Installing Tools**

- [**Installing Tools**](docs/installing-tools/install-tools.md) — a single-node kubeadm cluster plus Helm and k9s, via the companion Ansible tutorial.

**Part 3 — Helm Fundamentals**

- [**Exploring Artifact Hub**](docs/helm-fundamentals/artifact-hub.md) — find charts, read a chart's page, and choose between charts for the same software.
- [**Managing Helm Repositories**](docs/helm-fundamentals/managing-repositories.md) — `helm repo add`, `update`, `search` and `pull`, the local index cache, and OCI registries.
- [**Installing the WordPress Chart**](docs/helm-fundamentals/installing-wordpress.md) — a default StorageClass, one `helm install`, and what it created. *Lab:* open the site through its nodePort.
- [**Exploring the Chart's Configuration**](docs/helm-fundamentals/exploring-configuration.md) — `helm show` for a chart's defaults, `helm get` for what a release used.
- [**Uninstalling a Release**](docs/helm-fundamentals/uninstalling.md) — `helm uninstall`, `--keep-history`, and what uninstall leaves behind.
- [**Cleaning Up Kubernetes Resources**](docs/helm-fundamentals/cleaning-up.md) — the zombie volume problem, and a cleanup checklist. *Lab:* reinstall onto a leftover PVC and watch it fail.
- [**Setting Values via the CLI**](docs/helm-fundamentals/values-cli.md) — `--set` syntax, the type trap, and which values survive an upgrade.
- [**Setting Values via Files**](docs/helm-fundamentals/values-files.md) — install from a values file with `-f`, keep passwords in a Secret, layering, and precedence. *Lab:* install WordPress with your own login and three replicas.
- [**Upgrading Releases: Setting New Values**](docs/helm-fundamentals/upgrading-values.md) — `helm upgrade` instead of reinstalling: switch WordPress to an autoscaler with a values file, pin `--version`, the `--reuse-values` trade-off, and comparing revisions with `helm history` and `--revision`.
- [**Upgrading Releases: Setting New Chart Versions**](docs/helm-fundamentals/upgrading-versions.md) — find newer versions with `helm search repo --versions`, read `MAJOR.MINOR.PATCH` before upgrading, which chart's defaults each values flag keeps, and why a patch upgrade restarted every Pod without changing the image.
- [**Rollbacks in Helm**](docs/helm-fundamentals/rollbacks.md) — break an upgrade with an image that doesn't exist, see why Helm still says `deployed`, `helm rollback` to a revision number, and what a rollback doesn't undo: ReplicaSets, volumes, data and your values file.
- [**Upgrading Releases: Useful CLI Flags**](docs/helm-fundamentals/upgrade-flags.md) — Helm 4's renamed flags, `--wait` and `--timeout`, `--rollback-on-failure` (formerly `--atomic`) rolling back a broken upgrade on its own, what `--cleanup-on-fail` cleans, a command for pipelines, and Part 3's cleanup.

**Part 4 — Creating Our Own Helm Charts**

- [**Why Create Our Own Charts?**](docs/creating-charts/why-own-charts.md) — six reasons to write a chart: your own app has none, values tailored to it, full control of the templates, versioned rollbacks, organization-wide standards, and public charts reused as dependencies.
- [**Helm Chart Structure and Files**](docs/creating-charts/chart-structure.md) — every file and folder in a chart, from `Chart.yaml` to `templates/tests/`, using the WordPress chart from Part 3. *Lab:* unpack it and see which files render.
- [**Creating Our First Helm Chart**](docs/creating-charts/first-chart.md) — an NGINX chart by hand: `Chart.yaml`, plain YAML templates and `.helmignore`, checked with `helm template` and `helm lint`. *Lab:* install it and reach NGINX through its Service.
- [**Introduction to Go Templates: Part 1**](docs/creating-charts/go-templates-1.md) — a sandbox chart for trying template syntax: `{{ .Values }}`, YAML vs. template comments, and trimming blank lines with `{{-` and `-}}`.
- [**Introduction to Go Templates: Part 2**](docs/creating-charts/go-templates-2.md) — what the `.` refers to (`.Values`, `.Release`, `.Chart`), calling functions like `lower` and `replace`, and chaining them with parentheses or pipes.
- [**Introduction to Go Templates: Part 3**](docs/creating-charts/go-templates-3.md) — `if`, `else if`, `else` and `end` with comparison functions like `eq`, trimmed with `{{-`, plus a summary of all three Go template pages.
- [**Adding Values to values.yaml**](docs/creating-charts/values-yaml.md) — the NGINX chart's replicas, image, container port and Service as documented values, read with `{{ .Values }}`. *Lab:* override them with `--set` on a running release.
- [**Using Release and Chart Information in Templates**](docs/creating-charts/built-in-objects.md) — names and selectors built from `.Release.Name` and `.Chart.Name`, and the image tag defaulting to `.Chart.AppVersion`. *Lab:* install the chart twice side by side and see what Helm adds.
- [**Conditionally Deploying Kubernetes Resources**](docs/creating-charts/conditionals.md) — `service.enabled` wraps the whole Service in an `if`, and an inner `if` adds `nodePort` only for NodePort Services. *Lab:* switch the Service on and off on a running release.
- [**Packaging Our Helm Chart**](docs/creating-charts/packaging.md) — `helm package` turns the chart folder into `nginx-0.4.0.tgz`: what goes in it, how `.helmignore` and the version shape it, and signing. *Lab:* install the chart from the package.
- [**Publishing Our Helm Chart with GitHub Pages**](docs/creating-charts/publishing-github-pages.md) — a public GitHub repository with Pages turned on becomes a chart repository: add the package, generate `index.yaml` with `helm repo index`, push. Plus chart-releaser and OCI as alternatives.
- [**Installing Our Newly Published Helm Chart**](docs/creating-charts/installing-published-chart.md) — `helm repo add` your GitHub Pages repository, find the chart next to Bitnami's, check the download against its digest, and install, upgrade and roll back from it.
- [**Creating New Charts with the Helm CLI**](docs/creating-charts/helm-create.md) — `helm create` scaffolds a full chart: what matches the NGINX chart, what's new (`include`, `with`, `toYaml`), and how to turn the scaffold into your own. *Lab:* install it and run `helm test`.
- [**Recap: Building, Packaging, and Publishing Helm Charts**](docs/creating-charts/recap.md) — the whole process in one diagram, each step mapped to its page, a release checklist, and what real charts add next.

**Part 5 — Go Template Deep-Dive**

- [**Template Functions and Pipelines**](docs/template-deep-dive/template-functions-pipelines.md) — a new sandbox chart, where to find Helm's hundreds of functions, why `and` and `eq` are functions too, and printing `list` and `dict` results as YAML with `toYaml | nindent`.
- [**Named Templates**](docs/template-deep-dive/named-templates.md) — `define` a name and labels once in `_helpers.tpl`, `include` them with the right `nindent`, and split selector labels from labels that change.
- [**If and If-Else Statements**](docs/template-deep-dive/if-else.md) — the Service moves into the sandbox on the shared helpers, one value switches parts of two templates, and a whole `if`/`else` fits on one line.
- [**Variables**](docs/template-deep-dive/variables.md) — a `customName` value the user can set: create a variable with `:=`, change it with `=`, keep stray newlines out of named templates, then replace it all with `default`.
- [**Variable Scopes**](docs/template-deep-dive/variable-scopes.md) — a variable lives from its `:=` to the end of its block: why another template or the code after an `if` can't see it, and how `:=` inside an `if` silently ignores a value.
- [**Using range to Iterate over Lists**](docs/template-deep-dive/range-lists.md) — `service` becomes a `services` list: `range` with an index and an item, `$` once the dot moves, `---` between generated objects, and why index-based names aren't stable.
- [**Using range to Iterate over Dictionaries**](docs/template-deep-dive/range-dictionaries.md) — `services` becomes a map: `range $key, $value`, keys visited in sorted order, names that survive reordering, and why maps are easier to override than lists.
- [**Understanding the Dot**](docs/template-deep-dive/dot-variable.md) — print `.` and `$` from inside and outside a `range` to see what they hold, why `include` needed `$`, reading fields as `.type`, and which blocks move the dot.
- [**Using with Blocks**](docs/template-deep-dive/with-blocks.md) — a Pod security context read through `with`: shorter paths, the block skipped when the value is missing, `hasKey` for "unset" vs. `false`, and the scaffold's `with` + `toYaml` pattern.
- [**Validation Functions**](docs/template-deep-dive/validation-functions.md) — `required` for values that must be set, `fail` inside an `if` for rules like "never run as root", checks collected in `validation.yaml` with `$_`, and messages that say what to fix.
- [**Implementing Custom Validation Logic**](docs/template-deep-dive/custom-validation.md) — validators as named templates: a port check that returns its value for inline use, a Service validator for type and port with `has`, `printf` and `join`, and validators that include each other.

<details>
<summary><strong>Optional — Coding a Key-Value Store API</strong></summary>

- [**Project Setup**](docs/key-value-store/project-setup.md) — the `config-store` app in `apps/config-store/`: `npm init`, Express, Sequelize and the PostgreSQL driver at exact versions, what the lock file adds, and ignore files that keep `node_modules` and `.env` out of Git and the image.
- [**Express App Setup**](docs/key-value-store/express-setup.md) — a first server with a `PORT` setting and signal handlers, one multi-stage Dockerfile for a nodemon development image and a distroless production image, and Compose `watch` to sync code changes into the container.
- [**PostgreSQL Setup**](docs/key-value-store/postgresql-setup.md) — a `postgres` service with credentials from `.env` and data in a volume, Sequelize connecting through one `DB_URL`, and a health check so the app waits for the database instead of crashing.
- [**Implementing API Routes**](docs/key-value-store/api-routes.md) — a Sequelize model for the key-value table, five routes under `/api/kv` to list, read, create, update and delete pairs, a 409 from the database's unique constraint, and one error handler.
- [**Testing, Building, and Pushing the Docker Images**](docs/key-value-store/docker-images.md) — every route checked with `curl`, one production image built for amd64 and arm64 and pushed to Docker Hub, the pushed image run against the database, and what a chart needs to know about it.

</details>

**Part 6 — Managing Chart Dependencies**

- [**What Are Subcharts?**](docs/chart-dependencies/subcharts.md) — what a subchart is and when to use one, one release for parent and subcharts, `dependencies:` and `Chart.lock`, `helm dependency list`, `update` and `build`, and the trap of an outdated `charts/` folder. *Lab:* read the WordPress chart's dependencies.
- [**Bootstrapping the Config Store Chart**](docs/chart-dependencies/config-store-chart.md) — `helm create` scaffolds the parent chart, then four changes fit it to the app: metadata, image, a container port of its own, and security and resource settings. *Lab:* install it and read why it crashes without a database.
- [**Adding PostgreSQL as a Chart Dependency**](docs/chart-dependencies/postgresql-dependency.md) — find Bitnami's `postgresql` chart, declare it in `Chart.yaml`, download it with `helm dependency update`, and see when `build` refuses. *Lab:* install the app and its database as one release.
- [**Passing Values from Parent to Subchart**](docs/chart-dependencies/passing-values.md) — nest values under the subchart's name, which chart can see whose values, and why a wrong name fails silently. *Lab:* override a value in a tiny subchart of your own, then set PostgreSQL's user and database.
- [**Global Values**](docs/chart-dependencies/global-values.md) — one `global:` block that reaches the parent and every subchart, reading it safely with `(.Values.global)`, why it only works where a template asks for it, and who wins when both are set. *Lab:* set a StorageClass for every chart at once.
- [**Including Named Templates from a Subchart**](docs/chart-dependencies/subchart-named-templates.md) — the parent can `include` a subchart's templates, why `.` gives the parent's answer, `.Subcharts` for the subchart's own, and why to do it rarely. *Lab:* read the name of PostgreSQL's Service from the parent.
- [**Conditionally Enabling Subcharts**](docs/chart-dependencies/conditional-subcharts.md) — `condition` for one subchart, `tags` for a group, which one wins, what happens to a running database you switch off, and why an optional dependency needs an alternative. *Lab:* switch PostgreSQL off and on, then put everything back.
- [**Integrating PostgreSQL into Our Kubernetes Resources**](docs/chart-dependencies/integrating-postgresql.md) — keep the passwords in a Secret of your own, and build the app's `DB_URL` from the same values PostgreSQL uses. *Lab:* install the app with its database, and store a value through the API.
