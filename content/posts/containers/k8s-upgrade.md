---
date: 2026-12-12
description: "How to upgrade your cluster node for node."
---


# Upgrade Kubernetes (kubeadm)

These clusters are kubeadm on Debian, with packages from pkgs.k8s.io.

Rules:

- Upgrade one minor version at a time (1.35 -> 1.36 -> 1.37). Don't skip a minor version.
- Upgrade the control plane first, then the workers, one worker at a time.
- A kubelet must never be newer than the kube-apiserver. Keep the packages on `apt-mark hold` so a routine `apt upgrade` can't push them ahead.

## Check current state

```sh
kubectl config current-context

kubectl get nodes -o wide

kubectl version

kubectl -n kube-system get pods -l tier=control-plane \
 -o custom-columns=NAME:.metadata.name,IMAGE:.spec.containers[0].image

```

If any worker's kubelet is newer than the apiserver, start by upgrading the control plane to the latest patch of its current minor version.

## Before you start

### Back up etcd (on the control plane)

```sh
sudo ETCDCTL_API=3 etcdctl --endpoints=https://127.0.0.1:2379 \
 --cacert=/etc/kubernetes/pki/etcd/ca.crt \
 --cert=/etc/kubernetes/pki/etcd/server.crt \
 --key=/etc/kubernetes/pki/etcd/server.key \
 snapshot save /root/etcd-$(date +%F).db

sudo tar czf /root/etc-kubernetes-$(date +%F).tgz /etc/kubernetes
```

Copy both files off the node.

### Check for removed APIs

```sh
pluto detect-all-in-cluster --target-versions k8s=v1.37.0
```

or

```sh
kubent
```

### Check add-on compatibility

Check that the versions of Calico, Flux, MetalLB and ingress-nginx support the target Kubernetes minor version.

### Pause Flux (optional)

```sh
flux suspend kustomization --all -n flux-system
```

## Control plane

Run on the control plane node. Replace `1.37` / `1.37.x` with the target version.

### Switch the apt repo to the target minor version

```sh
sudo sed -i 's#/v1.36/#/v1.37/#' /etc/apt/sources.list.d/kubernetes.sources

sudo apt update

apt-cache madison kubeadm

### Upgrade kubeadm and apply

sudo apt-mark unhold kubeadm && \
  sudo apt install -y kubeadm='1.37.4-1.1' && \
  sudo apt-mark hold kubeadm

kubeadm version

sudo kubeadm upgrade plan

sudo kubeadm upgrade apply v1.37.4
```

With a single control plane, the API server is unavailable for a minute or so during this step. Running workloads keep going.

### Upgrade kubelet and kubectl

```sh
sudo apt-mark unhold kubelet kubectl && \
 sudo apt install -y kubelet='1.37.4-1.1' kubectl='1.37.4-1.1' && \
 sudo apt-mark hold kubelet kubectl

sudo systemctl daemon-reload

sudo systemctl restart kubelet

kubectl uncordon <control-plane-node>
```

## Workers (one at a time)

### On the worker

```sh
sudo sed -i 's#/v1.36/#/v1.37/#' /etc/apt/sources.list.d/kubernetes.sources

sudo apt update

sudo apt-mark unhold kubeadm && \
 sudo apt install -y kubeadm='1.37.4-1.1' && \
 sudo apt-mark hold kubeadm

sudo kubeadm upgrade node
```

### From your machine

```sh
kubectl drain k8s-worker-01 --ignore-daemonsets --delete-emptydir-data
```

### On the worker

```sh
sudo apt-mark unhold kubelet kubectl && \
 sudo apt install -y kubelet='1.37.4-1.1' kubectl='1.37.4-1.1' && \
 sudo apt-mark hold kubelet kubectl

sudo systemctl daemon-reload

sudo systemctl restart kubelet
```

### From your machine

```sh
kubectl uncordon <worker>

kubectl get nodes

Before moving to the next worker, wait until this node is `Ready` and the pods it had are healthy again.
```

## Local PVs

Pods with local PVs are pinned to their node and can't reschedule elsewhere. In cluster-02 these are Forgejo on `k8s-02-worker-01` and the forgejo-runner on `k8s-02-worker-02`. They are down from the drain until that node is uncordoned, so expect a short Forgejo outage.

## After the upgrade

```sh
flux resume kustomization --all -n flux-system

flux get kustomizations -A

flux get helmreleases -A

kubectl get pods -A | grep -vE 'Running|Completed'

Repeat the whole process for each further minor version.
```

## Rollback

kubeadm can't downgrade. If the control plane upgrade fails, `kubeadm upgrade apply` rolls back on its own and keeps backups under `/etc/kubernetes/tmp/`. As a last resort, restore etcd from the snapshot:

```sh
sudo ETCDCTL_API=3 etcdutl snapshot restore /root/etcd-<date>.db --data-dir /var/lib/etcd-restore
```

Then point the etcd static pod manifest (`/etc/kubernetes/manifests/etcd.yaml`) at the restored data dir.
