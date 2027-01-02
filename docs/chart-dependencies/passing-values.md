# Passing Values from Parent to Subchart

> To set a subchart's values from the parent chart, nest them under the subchart's name. The subchart sees them as its own `.Values`, and nothing else from the parent. Try it on a tiny subchart of your own, then set PostgreSQL's user and database.

---

The [previous page](postgresql-dependency.md) put PostgreSQL in the release, with the chart's default settings. Now you need some settings of your own, such as the name of the database. The PostgreSQL chart is a downloaded package, and the next `helm dependency update` would undo any change you made inside it. So the parent has to pass them in.

PostgreSQL's templates are long, which makes it hard to see what a value does. So first, write a subchart with a single value.

The finished files are in [`examples/chart-dependencies/passing-values/config-store/`](../../examples/chart-dependencies/passing-values/config-store/).

> **No `~/charts/config-store` yet?** Start from the chart as the previous page left it. This overwrites a chart that's already there:
>
> ```bash
> mkdir -p ~/charts
> cp -r ~/helm-tutorial/examples/chart-dependencies/postgresql-dependency/config-store ~/charts/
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

### A subchart of your own

A subchart can be a plain folder in `charts/`. This one needs three files:

```bash
cd ~/charts/config-store
mkdir -p charts/demo-subchart/templates
```

`charts/demo-subchart/Chart.yaml`:

```yaml
apiVersion: v2
name: demo-subchart
description: A tiny subchart for trying out how values are passed
version: 0.1.0
```

`charts/demo-subchart/values.yaml`:

```yaml
# The message the ConfigMap holds.
customValue: hello from demo-subchart
```

`charts/demo-subchart/templates/configmap.yaml`:

```yaml
apiVersion: v1
kind: ConfigMap
metadata:
  name: {{ .Release.Name }}-{{ .Chart.Name }}
data:
  test-value: {{ .Values.customValue | quote }}
```

It's an ordinary chart. Nothing in it mentions `config-store`, and you could install it on its own.

In the parent's `Chart.yaml`, raise `version` to `0.3.0`, and add the subchart to the end of `dependencies:`, without a repository:

```yaml
  - name: demo-subchart
    version: 0.1.0
```

Then update:

```bash
helm dependency update .
```

```text
…
Dependency demo-subchart did not declare a repository. Assuming it exists in the charts directory
…
```

Check that both are there:

```bash
helm dependency list .
```

```text
NAME         	VERSION	REPOSITORY                        	STATUS
postgresql   	19.0.0 	https://charts.bitnami.com/bitnami	ok
demo-subchart	0.1.0  	                                  	unpacked
```

Render only its ConfigMap, with `-s` (`--show-only`):

```bash
helm template config-store . -s charts/demo-subchart/templates/configmap.yaml
```

```yaml
# Source: config-store/charts/demo-subchart/templates/configmap.yaml
apiVersion: v1
kind: ConfigMap
metadata:
  name: config-store-demo-subchart
data:
  test-value: "hello from demo-subchart"
```

Two things to notice. The value comes from the subchart's own `values.yaml`. And each chart has its own `.Chart`, so `.Chart.Name` is `demo-subchart`, while `.Release` is the same for both.

> **Is a folder in `charts/` a good idea?** For a quick experiment like this, or a part that only makes sense inside its parent, yes. A chart that others could use is better kept in a folder or repository of its own, with its own versions, and listed with a `repository`.

### Override it from the parent

The obvious try is to set the same key in the parent. Add it to the end of the parent's `values.yaml`:

```yaml
customValue: hello from config-store
```

Render the ConfigMap again with the same command:

```text
  test-value: "hello from demo-subchart"
```

No change, and no error. That line set the **parent's** own `customValue`, which no template reads.

To reach the subchart, put the value under the subchart's name. Replace the line with:

```yaml
# Values for the subcharts. Each block is passed to the dependency of that name.
demo-subchart:
  customValue: hello from config-store
```

```text
  test-value: "hello from config-store"
```

The subchart's template didn't change: it still reads `.Values.customValue`. Helm takes the block called `demo-subchart`, merges it over the subchart's own `values.yaml`, and hands the result to the subchart as its `.Values`. The key must match the dependency's `name` exactly, or its [`alias`](subcharts.md#declare-it-in-chartyaml) if it has one.

The same path works on the command line:

```bash
helm template config-store . -s charts/demo-subchart/templates/configmap.yaml \
  --set demo-subchart.customValue="hello from the command line"
```

```text
  test-value: "hello from the command line"
```

So the [order from Part 3](../helm-fundamentals/values-files.md#which-value-wins) gets one more layer. From weakest to strongest:

| | Where the value is set |
|---|---|
| 1 | the subchart's `values.yaml` |
| 2 | the parent's `values.yaml`, under the subchart's name |
| 3 | a file passed with `-f`, under the same name |
| 4 | `--set demo-subchart.…` |

> **A misspelled name fails silently.** Under `demo-subchrt:`, the values go nowhere, and the subchart keeps its defaults. Helm can't know you meant a subchart. Always render, and check that the value arrived.

### Who can see what

Each subchart gets only its own block. Put a setting under `postgresql:`, and `demo-subchart` can't read it. To check, add a line to the end of `charts/demo-subchart/templates/configmap.yaml`, for a value that only PostgreSQL is given:

```yaml
  test-value-2: {{ .Values.fullnameOverride | quote }}
```

```bash
helm template config-store . -s charts/demo-subchart/templates/configmap.yaml \
  --set postgresql.fullnameOverride=my-database
```

```text
data:
  test-value: "hello from config-store"
  test-value-2:
```

It's empty. Even `.Values.postgresql.fullnameOverride` wouldn't work here: this subchart has no `postgresql` in its values, so the render would stop with a `nil pointer` error.

**Remove the `test-value-2` line again** before you go on.

The parent is different. It can read its subcharts' values, including their defaults:

| Template in | Sees its own values | Sees the others' |
|-------------|---------------------|------------------|
| `config-store` (parent) | yes | yes, under each subchart's name, such as `.Values.postgresql.auth.database` |
| `demo-subchart` | yes | no |
| `postgresql` | yes | no |

This is what keeps subcharts reusable: they don't depend on who's using them. The exception is [global values](global-values.md), which are on the next page.

> **A dash in the name needs `index`.** In a parent's template, `.Values.demo-subchart.customValue` is a syntax error, `bad character U+002D '-'`, because Go templates don't allow a dash there. Write `{{ index .Values "demo-subchart" "customValue" }}` instead.

### Now for PostgreSQL

The same rule applies to any subchart. First find out what it accepts. `helm show values` reads the package you've already downloaded:

```bash
helm show values charts/postgresql-19.0.0.tgz | grep -E '@param auth\.(username|password|database|existingSecret) '
```

```text
  ## @param auth.username Name for a custom user to create
  ## @param auth.password Password for the custom user to create. Ignored if `auth.existingSecret` is provided
  ## @param auth.database Name for a custom database to create
  ## @param auth.existingSecret Name of existing secret to use for PostgreSQL credentials. …
```

Those are the names inside the PostgreSQL chart. In the parent's `values.yaml`, add `postgresql:` in front, below the `demo-subchart` block:

```yaml
postgresql:
  auth:
    username: config_store_user
    database: config_store
```

Look for them in the rendered StatefulSet:

```bash
helm template config-store . | grep -A1 -E 'name: POSTGRES_(USER|DATABASE)$'
```

```text
            - name: POSTGRES_USER
              value: "config_store_user"
--
            - name: POSTGRES_DATABASE
              value: "config_store"
```

On its first start, the database now creates a user and a database for the app, instead of leaving you only the `postgres` administrator. There's no password in `values.yaml`, on purpose: that file goes into Git. The chart generates one and keeps it in a Secret.

### Check it in the cluster

Install the chart:

```bash
helm install config-store .
```

Wait for the database:

```bash
kubectl rollout status statefulset/config-store-postgresql
```

```text
Waiting for 1 pods to be ready...
partitioned roll out complete: 1 new pods have been updated...
```

Despite the `...` at the end, `complete` means it's ready. The app itself still crashes, because nothing gives it a `DB_URL` yet. Read the generated password from the Secret:

```bash
DB_PASSWORD=$(kubectl get secret config-store-postgresql -o jsonpath='{.data.password}' | base64 -d)
```

Then log in to the new database as the new user:

```bash
kubectl exec config-store-postgresql-0 -- env PGPASSWORD="$DB_PASSWORD" \
  psql -h 127.0.0.1 -U config_store_user -d config_store -c 'SELECT current_user, current_database()'
```

```text
   current_user    | current_database
-------------------+------------------
 config_store_user | config_store
(1 row)
```

Both values made it from your `values.yaml` into the running database.

> **`role "config_store_user" does not exist`?** On its first start, PostgreSQL may still be creating the user. Wait a few seconds, and run the command again.

> **`password authentication failed`?** PostgreSQL creates the user and the database only when its volume is empty. A volume left over from an earlier install keeps what it had, whatever `values.yaml` says. [Clean up](#clean-up), and install again.

### Clean up

Remove the release, and the database's volume with it:

```bash
helm uninstall config-store
kubectl delete pvc data-config-store-postgresql-0
```

`demo-subchart` stays for now. The [next page](global-values.md) uses it to show how one value can reach every chart at once.

---

[← Adding PostgreSQL as a Chart Dependency](postgresql-dependency.md) · [↑ Contents](../../README.md) · [Global Values →](global-values.md)
