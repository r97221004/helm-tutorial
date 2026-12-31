# Installing Our Newly Published Helm Chart

> Your repository works like any other: `helm repo add`, `helm search repo`, `helm install`. Installing your own chart from it, the way you installed WordPress from Bitnami, closes the loop from a folder of YAML to a published package.

---

The [previous page](publishing-github-pages.md) put `index.yaml` and `nginx-0.4.0.tgz` on GitHub Pages. Now use that repository the way a stranger would, with nothing but its URL. Every command here is one you already know from [Part 3](../helm-fundamentals/managing-repositories.md); only the repository is new.

### Add the repository

The repository URL is the folder that holds `index.yaml`, not the file itself. Helm appends `/index.yaml` on its own:

```bash
helm repo add my-charts https://<your-user>.github.io/helm-charts
```

```text
"my-charts" has been added to your repositories
```

`my-charts` is a local nickname, like `bitnami`; users of your repository can pick any name they like. Your GitHub username is a common choice.

```bash
helm repo list
```

```text
NAME       URL
bitnami    https://charts.bitnami.com/bitnami
my-charts  https://<your-user>.github.io/helm-charts
```

### Find the chart

```bash
helm search repo nginx
```

```text
NAME             CHART VERSION  APP VERSION  DESCRIPTION
bitnami/nginx    …              …            NGINX Open Source is a web server that can be a…
my-charts/nginx  0.4.0          1.27.0       A Helm chart for deploying NGINX to Kubernetes
…
```

Your chart shows up next to Bitnami's, with the version, app version and description you wrote in `Chart.yaml`. Since both are called `nginx`, the repository prefix is what tells them apart: always install with the full `my-charts/nginx`.

A user can read everything about it before installing, exactly as you did for WordPress on [Exploring the Chart's Configuration](../helm-fundamentals/exploring-configuration.md):

```bash
helm show chart my-charts/nginx
helm show values my-charts/nginx
```

`helm show values` prints your `values.yaml`, `## @param` comments and all. This is where the documentation from [Adding Values to values.yaml](values-yaml.md) pays off: it's the only manual your users get.

### Check the download

`helm pull` downloads the same package `helm install` would:

```bash
mkdir -p ~/pulled && cd ~/pulled
helm pull my-charts/nginx --version 0.4.0
```

Compute its checksum:

```bash
sha256sum nginx-0.4.0.tgz
```

```text
7a22ad2d…  nginx-0.4.0.tgz
```

And look up the `digest` that `helm repo index` wrote, now in your cached copy of the index:

```bash
grep digest ~/.cache/helm/repository/my-charts-index.yaml
```

```text
    digest: 7a22ad2d…
```

Yours will be a different number, but the two should match each other: the file you downloaded from GitHub is, byte for byte, the one you indexed. (Once you've published several versions there's one `digest` line for each, newest version first.)

Clean up:

```bash
cd ~ && rm -rf ~/pulled
```

### Install it

Version 0.4.0 of the chart can pin a nodePort, so use that to make NGINX reachable from outside the cluster:

```bash
helm install super-nginx my-charts/nginx --version 0.4.0 \
  --set service.type=NodePort --set service.nodePort=30080
```

`--version` pins the chart version, as you did with `bitnami/wordpress --version 34.2.7`; without it, Helm takes the newest version in the index. Values work as they do for any chart, with `--set` or `-f`.

> **`provided port is already allocated`?** Another Service is using 30080, perhaps a WordPress release left over from Part 3. Run `helm uninstall super-nginx`, then install again with another port from 30000–32767.

Check the release:

```bash
helm list
```

```text
NAME         NAMESPACE  REVISION  UPDATED  STATUS    CHART        APP VERSION
super-nginx  default    1         …        deployed  nginx-0.4.0  1.27.0
```

The objects carry the names the templates build from the release name:

```bash
kubectl get deploy,pods,svc -l release=super-nginx
```

```text
NAME                                READY   UP-TO-DATE   AVAILABLE   AGE
deployment.apps/super-nginx-nginx   1/1     1            1           12s

NAME                                     READY   STATUS    RESTARTS   AGE
pod/super-nginx-nginx-56977b99c8-w5ngg   1/1     Running   0          12s

NAME                            TYPE       CLUSTER-IP     EXTERNAL-IP   PORT(S)        AGE
service/super-nginx-nginx-svc   NodePort   10.99.243.90   <none>        80:30080/TCP   12s
```

Once the Pod is `Running`, check on the VM that NGINX answers:

```bash
curl -s http://localhost:30080 | grep '<title>'
```

```text
<title>Welcome to nginx!</title>
```

Or open `http://<YOUR_VM_IP>:30080` in your browser. If it can't connect, use the SSH tunnel from [Installing WordPress](../helm-fundamentals/installing-wordpress.md#open-the-site).

### When you publish a new version

Say you've published `0.5.0` as on [Publishing the next version](publishing-github-pages.md#publishing-the-next-version). (If you haven't, just read along: these commands need it in the repository.) Your users' machines don't know until they refresh their cached index, the same step as for any repository:

```bash
helm repo update my-charts
```

Both versions are now listed:

```bash
helm search repo my-charts/nginx --versions
```

```text
NAME             CHART VERSION  APP VERSION  DESCRIPTION
my-charts/nginx  0.5.0          1.27.0       A Helm chart for deploying NGINX to Kubernetes
my-charts/nginx  0.4.0          1.27.0       A Helm chart for deploying NGINX to Kubernetes
```

Upgrade to the new one:

```bash
helm upgrade super-nginx my-charts/nginx --version 0.5.0
```

What happens to the NodePort you set at install depends on what you pass now:

- **No values at all**, as here: Helm keeps the ones from the previous revision, and NGINX still answers on port 30080.
- **Even one value**, say `--set replicaCount=2`: Helm starts from the chart's defaults and adds only that. The Service goes back to `ClusterIP`, and **port 30080 stops answering**.

It's the same surprise as on [Setting Values via the CLI](../helm-fundamentals/values-cli.md#upgrading-which-values-survive). To avoid it, keep all your values in one file, here `~/my-values.yaml`:

```yaml
replicaCount: 2
service:
  type: NodePort
  nodePort: 30080
```

Then pass the file with every upgrade. This one scales to two replicas and keeps the port:

```bash
helm upgrade super-nginx my-charts/nginx --version 0.5.0 -f ~/my-values.yaml
```

To go back, run `helm rollback super-nginx 1`. Because `0.4.0` is still in the index, `helm upgrade super-nginx my-charts/nginx --version 0.4.0` works too.

### Clean up

```bash
helm uninstall super-nginx
```

Keep `my-charts` added if you want to use it again later; `helm repo remove my-charts` removes it from your machine only. The repository on GitHub stays up.

### The loop is closed

The NGINX chart has now gone all the way: written as templates and values, checked with `helm template` and `helm lint`, packaged, published, and installed from a repository by name, like any public chart. The [recap](recap.md) puts those steps side by side. First, the [next page](helm-create.md) shows the shortcut most charts start from: `helm create`.

---

[← Publishing Our Helm Chart with GitHub Pages](publishing-github-pages.md) · [↑ Contents](../../README.md) · [Creating New Charts with the Helm CLI →](helm-create.md)
