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
sha256sum nginx-0.4.0.tgz
grep digest ~/.cache/helm/repository/my-charts-index.yaml
```

The checksum `sha256sum` prints is the `digest` that `helm repo index` wrote, now in your cached copy of the index. It's the same file you packaged on [Packaging Our Helm Chart](packaging.md), byte for byte, downloaded from GitHub. Clean up:

```bash
cd ~ && rm -rf ~/pulled
```

### Install it

```bash
helm install super-nginx my-charts/nginx --version 0.4.0
helm list
```

```text
NAME         NAMESPACE  REVISION  UPDATED  STATUS    CHART        APP VERSION
super-nginx  default    1         …        deployed  nginx-0.4.0  1.27.0
```

`--version` pins the chart version, as you did with `bitnami/wordpress --version 34.2.7`; without it, Helm takes the newest version in the index. The objects carry the names the templates build from the release name:

```bash
kubectl get deploy,pods,svc -l release=super-nginx
```

```text
NAME                                READY   UP-TO-DATE   AVAILABLE   AGE
deployment.apps/super-nginx-nginx   1/1     1            1           12s

NAME                                     READY   STATUS    RESTARTS   AGE
pod/super-nginx-nginx-7d9c6b5f4c-m4xkq   1/1     Running   0          12s

NAME                            TYPE        CLUSTER-IP     EXTERNAL-IP   PORT(S)   AGE
service/super-nginx-nginx-svc   ClusterIP   10.101.27.83   <none>        80/TCP    12s
```

Check that NGINX answers, through a port-forward as on [Creating Our First Helm Chart](first-chart.md#install-it):

```bash
kubectl port-forward svc/super-nginx-nginx-svc 8080:80 &
sleep 2
curl -s localhost:8080 | grep '<title>'
kill %1
```

```text
<title>Welcome to nginx!</title>
```

Values work as they do for any chart, with `--set` or `-f`. `helm upgrade super-nginx my-charts/nginx --set replicaCount=2` scales it, straight from the repository.

### When you publish a new version

Say you publish `0.4.1` as on [Publishing the next version](publishing-github-pages.md#publishing-the-next-version). Your users' machines don't know until they refresh their cached index, the same step as for any repository:

```bash
helm repo update my-charts
helm search repo my-charts/nginx --versions    # 0.4.1 and 0.4.0
helm upgrade super-nginx my-charts/nginx --version 0.4.1
```

The upgrade uses the new chart's defaults for every value you don't pass again, as on [Setting Values via the CLI](../helm-fundamentals/values-cli.md). If you scaled the release with `--set replicaCount=2` above, that upgrade sets it back to 1; repeat the `--set`, or keep your values in a file and pass it with `-f` every time.

And because `0.4.0` is still in the index, `helm upgrade super-nginx my-charts/nginx --version 0.4.0`, or `helm rollback`, takes them back.

### Clean up

```bash
helm uninstall super-nginx
```

Keep `my-charts` added if you want to use it again later; `helm repo remove my-charts` removes it from your machine only. The repository on GitHub stays up.

### The loop is closed

The NGINX chart has now gone all the way: written as templates and values, checked with `helm template` and `helm lint`, packaged, published, and installed from a repository by name, like any public chart. The [recap](recap.md) puts those steps side by side. First, the [next page](helm-create.md) shows the shortcut most charts start from: `helm create`.

---

[← Publishing Our Helm Chart with GitHub Pages](publishing-github-pages.md) · [↑ Contents](../../README.md) · [Creating New Charts with the Helm CLI →](helm-create.md)
