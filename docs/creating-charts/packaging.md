# Packaging Our Helm Chart

> `helm package` turns a chart folder into one versioned file, `nginx-0.4.0.tgz`. That file is the chart: you can install from it, share it, and publish it to a repository.

---

The NGINX chart is finished for now: version 0.4.0, from [Conditionally Deploying Kubernetes Resources](conditionals.md). So far you've always installed it from its folder, `./nginx`. To share it, you need what every public chart you've installed is: a **package**, one archive with a version in its name. This page builds one; the [next page](publishing-github-pages.md) publishes it.

> **No `~/charts/nginx` yet?** Start from version 0.4.0, the finished chart from [Conditionally Deploying Kubernetes Resources](conditionals.md), instead of redoing the earlier pages. This overwrites a chart that's already there:
>
> ```bash
> mkdir -p ~/charts
> cp -r ~/helm-tutorial/examples/creating-charts/conditionals/nginx ~/charts/
> ```
>
> The copy comes from your clone of this repository. No `~/helm-tutorial` either? Run `git clone https://github.com/r97221004/helm-tutorial.git ~/helm-tutorial` first.

### Check the chart first

A package is a snapshot of the folder, mistakes included. Give the chart a last check the way [Creating Our First Helm Chart](first-chart.md) did, rendering it, and installing it if you've changed anything since the last page. At the very least, lint it:

```bash
cd ~/charts
helm lint ./nginx
```

```text
==> Linting ./nginx
[INFO] Chart.yaml: icon is recommended

1 chart(s) linted, 0 chart(s) failed
```

`0 chart(s) failed` means it passed. The `[INFO]` line only suggests an icon for sites like Artifact Hub to show, and you can ignore it. Fix any `[ERROR]` before you package.

### helm package

```bash
helm package ./nginx
```

```text
Successfully packaged chart and saved it to: /home/<you>/charts/nginx-0.4.0.tgz
```

Helm names the file `<name>-<version>.tgz`, both taken from `Chart.yaml`. It's an ordinary gzipped tar archive; list what's inside:

```bash
tar tzf nginx-0.4.0.tgz
```

You'll see five entries, all under `nginx/`, in an order that may differ:

```text
nginx/Chart.yaml
nginx/values.yaml
nginx/templates/deployment.yaml
nginx/templates/service.yaml
nginx/.helmignore
```

That's the whole chart, the same files as the folder. It's exactly the kind of file you downloaded with `helm pull` in [Chart Structure](chart-structure.md#look-inside-a-real-chart), just smaller.

### .helmignore at work

`helm package` is where [`.helmignore`](first-chart.md#helmignore) matters most. Create two files the chart doesn't need, one that's in `.helmignore` and one that isn't:

```bash
touch nginx/.env nginx/NOTES-FOR-ME.md
helm package ./nginx
tar tzf nginx-0.4.0.tgz | grep -E '\.env|NOTES-FOR-ME'
```

```text
nginx/NOTES-FOR-ME.md
```

`.env` was left out; `NOTES-FOR-ME.md` went into the package, where anyone who installs the chart would get it. Anything in the chart folder ends up in the package unless `.helmignore` says otherwise, so check the listing before you publish. Remove both files and package again:

```bash
rm nginx/.env nginx/NOTES-FOR-ME.md
helm package ./nginx
```

> **Package from outside the chart folder**, as above. If you run `helm package .` inside `nginx/`, the `.tgz` lands in the chart folder, and the next `helm package` puts the old package inside the new one. If you prefer to work in there, add `*.tgz` to `.helmignore`.

### The version is in the file name

Bump `version` in `Chart.yaml` to `0.4.1` and package again:

```bash
helm package ./nginx
ls *.tgz
```

```text
nginx-0.4.0.tgz  nginx-0.4.1.tgz
```

A new version means a new file, and the old one is untouched, so each file names exactly one version of the chart. That's what makes `--version 0.4.0` in `helm install` meaningful.

The reverse also holds: package again without bumping, and Helm **overwrites** `nginx-0.4.0.tgz` without a word. Locally that's harmless. But once a version is published, people expect it to never change, so every change you publish needs a new version. Set `version` back to `0.4.0` and delete the extra file:

```bash
rm nginx-0.4.1.tgz
```

`helm package` has a few flags for when you package in CI:

| Flag | What it does |
|------|--------------|
| `-d`, `--destination <dir>` | write the `.tgz` to another folder, instead of the current one |
| `--version <v>` | override `version` from `Chart.yaml`, e.g. with a build number |
| `--app-version <v>` | override `appVersion`, e.g. with the image tag CI just built |
| `-u`, `--dependency-update` | download the chart's [dependencies](chart-structure.md#charts) into `charts/` before packaging |

### Install from the package

A `.tgz` works anywhere a chart folder does. Install from it:

```bash
helm install my-nginx ./nginx-0.4.0.tgz
helm list
```

```text
NAME      NAMESPACE  REVISION  UPDATED  STATUS    CHART        APP VERSION
my-nginx  default    1         …        deployed  nginx-0.4.0  1.27.0
```

The same release as installing from the folder, because it's the same chart. `helm template`, `helm show values` and `helm lint` all accept the `.tgz` too. You could copy this one file to another machine, or email it, and anyone with a cluster could install it.

```bash
helm uninstall my-nginx
```

Keep `nginx-0.4.0.tgz`: the next page publishes it.

### Signing a package

**Optional: nothing later in this course needs it.** It's worth setting up once you publish charts other teams depend on.

Anyone can build a `.tgz` called `nginx-0.4.0.tgz`. To let users check that a package really came from you and wasn't changed, Helm can sign it with a GPG key. Helm only reads keys in GnuPG's older keyring format, which GnuPG 2.1 and later no longer write by default, so export the key you sign with first:

```bash
(umask 077; gpg --export-secret-keys 'you@example.com' > ~/helm-signing-key.gpg)
helm package ./nginx --sign --key 'you@example.com' --keyring ~/helm-signing-key.gpg
rm ~/helm-signing-key.gpg
```

> **That file is your private key.** Anyone who gets it, and its passphrase if it has one, can sign as you. `umask 077` makes it readable only by you, naming the key keeps your other keys out of it, and the last line deletes it once the package is signed.

`helm package --sign` writes a second file, `nginx-0.4.0.tgz.prov`, the **provenance file**, holding the package's checksum and your signature. To check it, users need your **public** key, in the same older format:

```bash
gpg --export 'you@example.com' > ~/helm-public-key.gpg
helm verify nginx-0.4.0.tgz --keyring ~/helm-public-key.gpg
```

```text
Signed by: Your Name <you@example.com>
Using Key With Fingerprint: …
Chart Hash Verified: sha256:…
```

> **Get the public key from somewhere other than the chart repository**, such as the author's website or GitHub profile, and compare the fingerprint. Someone who can replace the package could replace a key stored next to it too, and the check would still pass.

`helm install --verify` does the same check before installing, with the same `--keyring`. That's what the **Signed** badge on [Artifact Hub](../helm-fundamentals/artifact-hub.md) means. Helm's [provenance guide](https://helm.sh/docs/topics/provenance/) has the details.

> **Keep packages out of Git.** A `.tgz` is a build artifact, generated from the chart folder whenever you need it, like a compiled binary. Commit the folder, not the package; this repository's `.gitignore` ignores `*.tgz` for that reason. A chart repository, like the one on the next page, is the exception: serving packages is its whole job.

---

[← Conditionally Deploying Kubernetes Resources](conditionals.md) · [↑ Contents](../../README.md) · [Publishing Our Helm Chart with GitHub Pages →](publishing-github-pages.md)
