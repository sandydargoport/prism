#!/usr/bin/env bash
# Last step of .github/workflows/docker-publish.yml: gives the amd64 and arm64
# images, already in the registry without a tag, one shared version tag, then
# checks that the tag serves both.
#
# IMAGE    ghcr.io/sandydargoport/prism
# VERSION  1.37.0, or v1.37.0
# NEWEST   true to move the major.minor and latest tags as well. An older
#          version published late must not become what new installs get.
# VARIANT  all-in-one for the one-container image, tagged 1.37.0-all-in-one and
#          all-in-one. Empty for the image Docker Compose uses.
# AMD64    digest of each half (sha256:...)
# ARM64
set -euo pipefail

VERSION="${VERSION#v}"
[[ "$VERSION" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || { echo "ERROR: not a version: $VERSION"; exit 1; }

if [ -n "${VARIANT:-}" ]; then
  tags=("$VERSION-$VARIANT")
  if [ "${NEWEST:-false}" = "true" ]; then tags+=("$VARIANT"); fi
else
  tags=("$VERSION")
  if [ "${NEWEST:-false}" = "true" ]; then tags+=("${VERSION%.*}" latest); fi
fi

args=()
for tag in "${tags[@]}"; do args+=(-t "$IMAGE:$tag"); done
docker buildx imagetools create "${args[@]}" "$IMAGE@$AMD64" "$IMAGE@$ARM64"

for tag in "${tags[@]}"; do
  found=$(docker buildx imagetools inspect "$IMAGE:$tag" \
    --format '{{range .Manifest.Manifests}}{{println .Platform.OS .Platform.Architecture}}{{end}}')
  for want in "linux amd64" "linux arm64"; do
    grep -qx "$want" <<<"$found" || { echo "ERROR: $IMAGE:$tag has no $want"; exit 1; }
  done
  echo "Published $IMAGE:$tag for amd64 and arm64"
done
