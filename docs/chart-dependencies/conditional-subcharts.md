# Conditionally Enabling Subcharts

> A `condition` lets one value switch a subchart on or off, and `tags` do the same for a group. But only a dependency the app can live without should have a switch, or one you offer an alternative for.

---

The [previous page](subchart-named-templates.md) used PostgreSQL's templates from the parent. So far, PostgreSQL is always part of the release. Someone who already has a database, such as a managed one in the cloud, doesn't want a second one. They could delete the dependency from `Chart.yaml`, but then they'd have a chart of their own to maintain.

A switch in `values.yaml` solves that, and each environment can set it differently: on for development, off for production. Helm has two kinds, `condition` and `tags`. You'll try both on `config-store`, and remove them again at the end, for a reason that [comes up below](#optional-means-theres-an-alternative). So this page has no finished files of its own.

> **No `~/charts/config-store` yet?** Start from the chart as the previous page left it. This overwrites a chart that's already there:
>
> ```bash
> mkdir -p ~/charts
> cp -r ~/helm-tutorial/examples/chart-dependencies/subchart-named-templates/config-store ~/charts/
> ```
>
> If you don't have `~/helm-tutorial`, run `git clone https://github.com/r97221004/helm-tutorial.git ~/helm-tutorial` first. Then replace `<YOUR_DOCKERHUB_USER>` in `~/charts/config-store/values.yaml` with your username, or with `r97221004` to use the [ready-made image](config-store-chart.md#get-the-image).
>
> The PostgreSQL package isn't in the repository, so download it:
>
> ```bash
> helm repo add bitnami https://charts.bitnami.com/bitnami
> helm dependency build ~/charts/config-store
> ```

### One subchart: condition

In `Chart.yaml`, add a `condition` to the PostgreSQL dependency:

```yaml
  - name: postgresql
    version: 19.0.0
    repository: https://charts.bitnami.com/bitnami
    condition: postgresql.enabled
```

`condition` isn't true or false itself. It's the **path of a value**, which Helm looks up in the parent's values. You can choose any path, but `<subchart>.enabled` is the convention, and what people expect.

Then add the value to the `postgresql:` block in `values.yaml`:

```yaml
postgresql:
  enabled: true
  auth:
    username: config_store_user
    database: config_store
```

Count the objects that come from PostgreSQL:

```bash
cd ~/charts/config-store
helm template config-store . | grep -c '^# Source: config-store/charts/postgresql/'
```

```text
7
```

Now switch it off, and list everything that's left:

```bash
helm template config-store . --set postgresql.enabled=false | grep '^# Source:'
```

```text
# Source: config-store/templates/serviceaccount.yaml
# Source: config-store/charts/demo-subchart/templates/configmap.yaml
# Source: config-store/templates/service.yaml
# Source: config-store/templates/deployment.yaml
# Source: config-store/templates/tests/test-connection.yaml
```

All seven are gone, and nothing else changed. The package is still in `charts/`: a switch decides what gets installed, not what gets downloaded.

Three details can catch you out:

- **No value means on.** If `postgresql.enabled` isn't set anywhere, Helm ignores the condition and includes the subchart. That's why you write `enabled: true` in `values.yaml`, even though it changes nothing: it shows the reader that there's a switch.
- **It must be a real boolean.** With `enabled: "false"`, in quotes, the subchart stays **on**. Helm only warns, with `returned non-bool value`.
- **`Chart.lock` notices.** A `condition` is part of the dependency list, so `helm dependency build` now says the lock file is [out of sync](subcharts.md#three-commands). In a chart you keep, run `helm dependency update` after adding one, and commit both files. Here you'll remove it again, so leave the lock file alone.

### Switching off a running database

There's nothing to run in this section, but read it before you use a switch on a real release.

With `helm upgrade`, a switch works on a running release too. Turn PostgreSQL off, and Helm deletes its objects from the cluster, the StatefulSet and the Services as well as the **Secret with the generated password**. Only the volume stays, as after an [uninstall](postgresql-dependency.md#clean-up).

Turning it on again with another upgrade then fails:

```text
PASSWORDS ERROR: You must provide your current passwords when upgrading the release.
```

The data is still in the volume, but the password for it is gone from the cluster. If you switched it off by mistake, go back to the revision before:

```bash
helm rollback config-store <REVISION>
```

That revision still contains the old Secret, so the database comes back with its data and its password. `helm history config-store` lists the revisions.

Better still, avoid the problem. Put the passwords in a Secret you create yourself, and name it in `postgresql.auth.existingSecret`, as you did for [WordPress](../helm-fundamentals/values-files.md). The key names are different here: PostgreSQL expects `postgres-password` for the admin user and `password` for your own user. That Secret isn't part of the release, so switching PostgreSQL off doesn't touch it, and switching it on again just works.

### A group of subcharts: tags

Some subcharts only make sense together. With `tags`, one value switches all of them. In `Chart.yaml`, remove the `condition` line, and give both dependencies tags:

```yaml
dependencies:
  - name: postgresql
    version: 19.0.0
    repository: https://charts.bitnami.com/bitnami
    tags:
      - database
      - performance
  - name: demo-subchart
    version: 0.1.0
    tags:
      - performance
```

The names are up to you. `performance` makes no sense for these two; it's only here so that they share a tag.

Tags are set in a block of their own, `tags:`, at the top level of the parent's values. In `values.yaml` it would look like this:

```yaml
tags:
  database: true
  performance: false
```

For a quick try, use `--set` instead. This command lists which subcharts are in the result: `cut` takes the subchart's name out of each `# Source:` line, and `sort -u` removes the duplicates.

```bash
helm template config-store . --set tags.performance=false \
  | grep '^# Source: config-store/charts/' | cut -d/ -f3 | sort -u
```

It prints nothing: both subcharts have the tag, so both are off. Now turn `database` on as well:

```bash
helm template config-store . --set tags.performance=false --set tags.database=true \
  | grep '^# Source: config-store/charts/' | cut -d/ -f3 | sort -u
```

```text
postgresql
```

**One tag that's on is enough.** PostgreSQL has `performance`, which is off, and `database`, which is on, so it's included. `demo-subchart` has only `performance`, so it isn't. Here are all the cases:

| `tags.database` | `tags.performance` | `postgresql` | `demo-subchart` |
|-----------------|--------------------|--------------|-----------------|
| not set | not set | on | on |
| `false` | not set | **off** | on |
| not set | `false` | **off** | **off** |
| `true` | `false` | on | **off** |
| `false` | `true` | on | on |

As with a condition, a subchart is on when none of its tags is set.

### Which one to use

| | `condition` | `tags` |
|---|---|---|
| Switches | one subchart | every subchart with the tag |
| Set in | a value you choose, usually `<subchart>.enabled` | the top-level `tags:` block |
| Use it for | most cases | several subcharts that belong together |

**A condition beats tags.** If a dependency has both, and the condition's value is set, Helm doesn't look at the tags. WordPress's database, for example, follows [`mariadb.enabled`](subcharts.md#switching-a-subchart-off). Start with conditions; they're easier to find, next to the subchart's other values.

### Optional means there's an alternative

Helm lets you put a switch on any dependency. Whether you should is another question: switch PostgreSQL off here, and `config-store` has no database, so it can't start.

A switch makes sense in two cases:

- **The app works without it**, such as a cache that only makes things faster.
- **The user can bring their own.** WordPress has `externalDatabase.host` and its siblings for that.

For `config-store`, the second would mean a value for the address of another database, a template that uses it, and a [check](../template-deep-dive/validation-functions.md) that one of the two is there. The check could look like this, in a `templates/validation.yaml`:

```yaml
{{- if and (not .Values.postgresql.enabled) (not (.Values.externalDatabase).url) }}
{{- fail "Set externalDatabase.url when postgresql.enabled is false" }}
{{- end }}
```

It's only an illustration, so don't add it. Without all of that, a switch promises something the chart can't do. This chart doesn't offer an external database, so PostgreSQL stays **required**, and the switch goes.

### Clean up

Undo the changes on this page:

- In `Chart.yaml`, remove both `tags:` lists, and the `condition` line if it's still there.
- In `values.yaml`, remove `enabled: true` from the `postgresql:` block.

Check that the dependency list matches the lock file again:

```bash
helm dependency build .
```

If it downloads PostgreSQL without an `out of sync` error, the dependencies in `Chart.yaml` are back to how they were.

It doesn't look at `values.yaml`, so compare the whole chart with the example too:

```bash
diff -r ~/helm-tutorial/examples/chart-dependencies/subchart-named-templates/config-store .
```

Your username in `values.yaml` and the downloaded `postgresql-19.0.0.tgz` should be there. If you've built the chart yourself since the start, the `generated` time in `Chart.lock` and some comments may differ too. You can ignore those differences. But no line should mention `enabled`, `condition` or `tags`.

With PostgreSQL always there, the parent can rely on it. The [next page](integrating-postgresql.md) connects the two: the app finally gets its `DB_URL`.

---

[← Including Named Templates from a Subchart](subchart-named-templates.md) · [↑ Contents](../../README.md) · [Integrating PostgreSQL into Our Kubernetes Resources →](integrating-postgresql.md)
