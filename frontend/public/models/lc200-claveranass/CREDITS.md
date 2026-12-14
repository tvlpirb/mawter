# LC200 3D model credits

This work is based on **"Toyota Landcruiser 200 Series Stock .FBX"** by
**claveranass** (https://sketchfab.com/claveranass), licensed under
**CC-BY-4.0** (http://creativecommons.org/licenses/by/4.0/).

Source: https://sketchfab.com/3d-models/toyota-landcruiser-200-series-stock-fbx-3020fa24fc0b4f0bbf2b8d79e2a0af8c

Changes for OdoJournal: decimated and quantised with `gltf-transform optimize`,
scaled and rotated for the service map, and rendered with translucent skeleton
materials in skeleton mode. The optimisation command was:

```bash
npx @gltf-transform/cli optimize scene.gltf scene.glb \
  --compress meshopt --flatten false --join false --instance false \
  --palette false --simplify true --simplify-ratio 0.15 \
  --simplify-error 0.01
```

The original `license.txt` from the download is kept beside this file.
