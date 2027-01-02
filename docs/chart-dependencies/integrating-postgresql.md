# Integrating PostgreSQL into Our Kubernetes Resources

> Keep the database's password in a Secret you create yourself, and have both PostgreSQL and the app read it. The Deployment builds `DB_URL` from the same values the subchart uses, and the app finally starts.

---

So far, the app and its database are in the same release, but the app still crashes with `DB_URL is not set`. It needs an address like this one:

```text
postgresql://<user>:<password>@<host>:5432/<database>
```

The user and the database are already in [`values.yaml`](passing-values.md#now-for-postgresql), and you know how to get the host, the [name of PostgreSQL's Service](subchart-named-templates.md#the-same-with-postgresql). That leaves the password, and putting the four together.

The finished files are in [`examples/chart-dependencies/integrating-postgresql/config-store/`](../../examples/chart-dependencies/integrating-postgresql/config-store/).

> **No `~/charts/config-store` yet?** Start from the chart as the previous pages left it. This overwrites a chart that's already there:
>
> ```bash
> mkdir -p ~/charts
> cp -r ~/helm-tutorial/examples/chart-dependencies/subchart-named-templates/config-store ~/charts/
> ```
>
> If you don't have `~/helm-tutorial`, run `git clone https://github.com/r97221004/helm-tutorial.git ~/helm-tutorial` first. Then replace `<YOUR_DOCKERHUB_USER>` in `~/charts/config-store/values.yaml` with your username, or with `r97221004` to use the [ready-made image](config-store-chart.md#get-the-image).
>
> You also need the `bitnami` repository:
>
> ```bash
> helm repo add bitnami https://charts.bitnami.com/bitnami
> ```

### Remove the demo subchart

`demo-subchart` has done its job. Delete its folder:

```bash
cd ~/charts/config-store
rm -r charts/demo-subchart
```

In `Chart.yaml`, raise `version` to `0.6.0`, and remove `demo-subchart` from `dependencies:`. Only PostgreSQL is left:

```yaml
dependencies:
  - name: postgresql
    version: 19.0.0
    repository: https://charts.bitnami.com/bitnami
```

In `values.yaml`, remove the `demo-subchart:` block, and the `global:` block with its comments, which only `demo-subchart` used.

`Chart.lock` still lists the old subchart, so update it:

```bash
helm dependency update .
```

Then check the result:

```bash
helm dependency list .
```

```text
NAME      	VERSION	REPOSITORY                        	STATUS
postgresql	19.0.0 	https://charts.bitnami.com/bitnami	ok
```

### Put the passwords in a Secret

Until now, the PostgreSQL chart generated a password. Create the Secret yourself instead: you know the password, and the Secret [survives](conditional-subcharts.md#switching-off-a-running-database) whatever happens to the release.

The chart expects two keys in it, `password` for your own user and `postgres-password` for the administrator. Write both to a file called `~/charts/.env`:

```text
password=config_store_password
postgres-password=some-random-long-password
```

These are for the lab. For anything real, generate long random ones, but **use only letters, digits, `-` and `_`**. The password becomes part of a URL, where characters such as `/`, `#`, `?` and `%` have a meaning of their own.

> **Keep `.env` out of the chart and out of Git.** That's why it's next to the chart's folder, not in it: `helm package` would pack it with everything else. If `~/charts` is a Git repository, add `.env` to its `.gitignore`.

Create the Secret from the file:

```bash
kubectl create secret generic postgres-creds --from-env-file="$HOME/charts/.env"
```

`describe` shows its keys, but not the passwords:

```bash
kubectl describe secret postgres-creds
```

```text
…
Data
====
password:           21 bytes
postgres-password:  25 bytes
```

Now tell PostgreSQL to use it. In `values.yaml`, add to the `postgresql:` block:

```yaml
postgresql:
  auth:
    username: config_store_user
    database: config_store
    # A Secret you create yourself, before the install.
    existingSecret: postgres-creds
    secretKeys:
      # The key in that Secret that holds the user's password.
      userPasswordKey: password
```

`password` is already the chart's default for `userPasswordKey`. It's written out because your own Deployment is about to use it too.

### Give the app its DB_URL

PostgreSQL already reads its settings from `values.yaml` and the Secret. Let the app read the same ones, and the two always match:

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
    vals["📄 values.yaml<br/>postgresql.auth:<br/>username · database"]
    sec["🔑 Secret postgres-creds<br/>password"]
    db["🗄️ PostgreSQL<br/>creates the user<br/>and the database"]
    app["🧩 config-store<br/>builds DB_URL"]

    vals --> db
    vals --> app
    sec --> db
    sec --> app
    app -->|"connects with DB_URL"| db

    classDef ctrl fill:#DBEAFE,stroke:#2563EB,stroke-width:2px,color:#1E293B
    classDef eng fill:#FBBF24,stroke:#B45309,stroke-width:3px,color:#1E293B
    classDef tgt fill:#DCFCE7,stroke:#16A34A,stroke-width:2px,color:#1E293B
    class vals,sec ctrl
    class app eng
    class db tgt
```

In `templates/deployment.yaml`, add four variables below `PORT`:

```yaml
          env:
            - name: PORT
              value: {{ .Values.containerPorts.http | quote }}
            {{- with .Values.postgresql.auth }}
            - name: DB_USER
              value: {{ .username | quote }}
            - name: DB_NAME
              value: {{ .database | quote }}
            - name: DB_PASSWORD
              valueFrom:
                secretKeyRef:
                  name: {{ .existingSecret }}
                  key: {{ .secretKeys.userPasswordKey }}
            {{- end }}
            # Kubernetes fills in $(...) from the variables above.
            - name: DB_URL
              value: postgresql://$(DB_USER):$(DB_PASSWORD)@{{ include "postgresql.v1.primary.fullname" .Subcharts.postgresql }}:5432/$(DB_NAME)
```

Three things happen here:

- **The app reads PostgreSQL's own values.** The parent [can see](passing-values.md#who-can-see-what) everything under `postgresql:`, so the user, the database and the Secret are each written only once.
- **The password never appears in the manifest.** `secretKeyRef` only names the Secret and the key. Kubernetes looks the password up when it starts the container.
- **`$(DB_USER)` isn't Helm.** `{{ }}` is filled in by Helm, before anything reaches the cluster. `$( )` is filled in by Kubernetes, from variables defined **earlier in the same list**, so `DB_URL` has to come last.

[`with`](../template-deep-dive/with-blocks.md) saves writing `.Values.postgresql.auth` four times. It has to end before `DB_URL`: inside it, `.` is the `auth` block, which has no `.Subcharts`.

Render the Deployment to check:

```bash
helm template config-store . -s templates/deployment.yaml | sed -n '/env:/,/ports:/p'
```

```text
          env:
            - name: PORT
              value: "3000"
            - name: DB_USER
              value: "config_store_user"
            - name: DB_NAME
              value: "config_store"
            - name: DB_PASSWORD
              valueFrom:
                secretKeyRef:
                  name: postgres-creds
                  key: password
            # Kubernetes fills in $(...) from the variables above.
            - name: DB_URL
              value: postgresql://$(DB_USER):$(DB_PASSWORD)@config-store-postgresql:5432/$(DB_NAME)
          ports:
```

The host is filled in, and the three `$( )` are still there, waiting for Kubernetes.

> **Another way to get the host.** Many charts give the database a fixed name with `postgresql.fullnameOverride: postgresql-db`, and use `{{ .Values.postgresql.fullnameOverride }}` in the URL. It's easier to read, and doesn't depend on a template inside Bitnami's chart. But the name no longer contains the release's name, so a second release in the same namespace fails with `"postgresql-db" … exists and cannot be imported into the current release`.

### Install it

Lint first:

```bash
helm lint .
```

```text
…
1 chart(s) linted, 0 chart(s) failed
```

Then install, with a NodePort so you can reach the API from outside the cluster:

```bash
helm install config-store . --set service.type=NodePort
```

Wait about ten seconds, and look at the Pods:

```bash
kubectl get pods
```

```text
NAME                            READY   STATUS             RESTARTS     AGE
config-store-78c784dbc9-qmqf5   0/1     CrashLoopBackOff   1 (4s ago)   11s
config-store-postgresql-0       0/1     Running            0            11s
```

The app crashes again, but for a different reason this time. Helm creates everything at once, and the app starts faster than the database. It can't connect, exits, and Kubernetes starts it again. Half a minute later, it works:

```text
NAME                            READY   STATUS    RESTARTS      AGE
config-store-78c784dbc9-qmqf5   1/1     Running   2 (24s ago)   31s
config-store-postgresql-0       1/1     Running   0             31s
```

A few restarts at the start are normal. The app's log confirms the connection:

```bash
kubectl logs deploy/config-store | grep -v Executing
```

```text
Connected to PostgreSQL
Database synchronized, starting server
Server running on port 3000
```

`grep -v` hides the SQL statements that Sequelize logs.

If it doesn't get that far, find the symptom here:

| What you see | Why | What to do |
|--------------|-----|------------|
| the app is at `CreateContainerConfigError`, PostgreSQL stays at `ContainerCreating` | `postgres-creds` doesn't exist in this namespace | [create it](#put-the-passwords-in-a-secret); the Pods then continue on their own, within a minute or two |
| the log says `password authentication failed` | a volume from an earlier install still has the old password | [clean up](#clean-up), create the Secret again, and install |
| the log says `Invalid URL`, `URI malformed`, or `getaddrinfo ENOTFOUND` with an odd host name | the password has a character that breaks the URL | the same, with a [simpler password](#put-the-passwords-in-a-secret) |

### Use the API

Kubernetes picked a port for the Service. Put the API's address in a variable:

```bash
NODE_PORT=$(kubectl get svc config-store -o jsonpath='{.spec.ports[0].nodePort}')
API=http://localhost:$NODE_PORT/api/kv
```

`localhost` works on the VM. From your laptop, use `http://<YOUR_VM_IP>:<NODE_PORT>/api/kv`, in a browser or a tool like Postman.

There's nothing stored yet:

```bash
curl $API
```

```text
{"data":[]}
```

Store a pair:

```bash
curl -X POST $API -H 'Content-Type: application/json' -d '{"key": "theme", "value": "dark"}'
```

```text
{"data":{"id":1,"key":"theme","value":"dark","updatedAt":"…","createdAt":"…"}}
```

And read it back:

```bash
curl $API
```

```text
{"data":[{"id":1,"key":"theme","value":"dark","createdAt":"…","updatedAt":"…"}]}
```

The request went through the Service to the app, and from there to the database: one chart, one release, two programs that know about each other.

### Clean up

```bash
helm uninstall config-store
```

Two things aren't part of the release, so they stay: the database's volume, and the Secret you created. Delete both:

```bash
kubectl delete pvc data-config-store-postgresql-0
kubectl delete secret postgres-creds
```

Delete them together, or keep them together. The password is stored in the volume too, so a new Secret with a different password wouldn't open the old database.

### Part 6 in brief

`config-store` started as a scaffold, and now installs an app together with the database it needs. What got it there:

| To do this | Use |
|------------|-----|
| add another chart to yours | [`dependencies:`](postgresql-dependency.md) in `Chart.yaml`, then `helm dependency update` |
| set a subchart's values | a block with the [subchart's name](passing-values.md) in `values.yaml` |
| set one value for every chart | [`global:`](global-values.md), where the templates support it |
| ask a subchart for a name | `include` with [`.Subcharts.<name>`](subchart-named-templates.md) |
| make a subchart optional | [`condition` or `tags`](conditional-subcharts.md), with an alternative to fall back on |
| share a password between two charts | a Secret you create yourself, and `existingSecret` |

---

[← Conditionally Enabling Subcharts](conditional-subcharts.md) · [↑ Contents](../../README.md)
