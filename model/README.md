# SCUD GCS-30 2026 reference vehicle

`gcs30-reference.blend` is the editable source of the game's model. It includes
packed image maps and separate components for the cowl, cockpit, roll hoop,
aluminum side panels, drivetrain, frame, suspension, and wheel assemblies.

The component revision traces the steering yoke from IMG_4714 with a CNC-style
rolled perimeter, separate edge material and four through-holes. A compact
lower steering joint, recessed instrument cradle and independent switch pods
sit between the tapered inner panels. Separate closed webbing meshes hang from
the harness cross tube and curve over the shortened bucket. IMG_4709 and IMG_0039
locate the exposed lower side rail, damper clevis, folded shear panel and service
bay. The retained 05 plate occupies the same carrier. IMG_4708 locates the
shallower SCUD lid, flanges, carrier brackets, orange power leads and heatsinks.
The swept cockpit lip, exposed alloy tray and aft electronics shelf are
inferred from IMG_4715. Hidden measurements remain estimates.

This refinement uses the previous comparison sheets and workshop photos to
correct the rounded front-shell section and its undercut. The central deck
ends 44 mm further forward and the crown is 12 mm higher. A separate number
carrier, stepped central shear panel and recessed service cover expose the
front bulkhead and connect the visible rails below the cockpit. The revised
bucket leaves the metal footwell exposed. New hoop-foot and stay gussets,
traced rear harness branches and electronics mount plates are individually
editable. The root, axes, axle datums and wheel animation hierarchy continue
to use the same game convention.

The workshop revision reconstructs the nose and cowl with a rounded forward
return, changing transverse sections, a cut suspension opening and a rolled
cockpit edge. Workshop photographs IMG_4708–IMG_4716 govern the new geometry.
Competition photos complement the cropped noses and tails in those workshop
views. The concept is a secondary reference for the livery. Section radii,
hidden dimensions, cable paths and exact panel thicknesses are inferred.

The cockpit contains an open steering yoke, switches and controller display,
low bucket seat, harnesses, internal rack and wiring. The roll hoop is a
continuous bent tube with separate silver insulation sleeves and rear stays.
The aluminum skin has an inset service bay. The closed rear SCUD lid remains
a separate assembly, with wiring and heatsinks on its carrier. Front wheels
have a drilled face and the rears use a cast five-spoke rim.

Coordinate system in the game GLB is X across, +Y up and +Z forward. In Blender
it is X across, +Z up and −Y forward. Envelope is 2.600 m × 1.250 m, wheelbase
1.530 m, and effective slick radius .205 m. Preserve the four Steer → Spin
pairs with their origin locations and axes when editing the master.

## Yeonggwang GCS-30 no. 05

The workshop and track photographs in the 2026 report set the reference for
the shell, race markings, front and rear hubs, steering controls, rollover
camera and rear electronics carrier. The supplied 2,600 mm length, 1,250 mm
width and 1,530 mm wheelbase are the fixed dimensions. Internal clearances and
the driver's posture are estimated from the photographs.

The articulated driver is exported separately so the car can also be viewed
with the seat empty. Keep the yoke, display glass, LooseHarness, tail lamp and
driver articulation node names intact. Rebuild the driver and check both GLBs
from the repository root with the following commands.

```sh
blender -b --factory-startup --python-exit-code 1 -P model/build-scud-driver.py
node --test tests/gcs30-model.test.mjs
```

## Export

With Blender 4.3.2 on PATH, run from the repository root:

```sh
node model/export-gcs30.mjs
```

The exporter validates the envelope and wheel nodes, combines same-material
meshes inside static assemblies and individual wheel spinners, and writes
`src/car-assets/gcs30.glb` only after a successful export. The master retains
individual meshes, and the GLB uses standard glTF geometry and packed JPEG maps.

## Regenerate the mesh or review sheets

The packed master can be edited directly. To regenerate it entirely from
the geometry scripts and image maps, use a new output path so any manual
edits are preserved until you intentionally select the new master:

```sh
blender -b --factory-startup --python-exit-code 1 -P model/build-gcs30.py -- --out /tmp/gcs30-draft.blend
```

To compare the workshop revision with version 13, extract the previous Blender
master from the backup, then render both versions with the same settings:

```sh
mkdir -p /tmp/scud-v13
tar -xzf model/gcs30-backup-v13.tar.gz -C /tmp/scud-v13 model/gcs30-reference.blend
blender -b /tmp/scud-v13/model/gcs30-reference.blend -P model/render-comparison.py -- paint /tmp/scud-old front headon profile plan back cockpit electrics topphoto sidephoto
blender -b model/gcs30-reference.blend -P model/render-comparison.py -- paint /tmp/scud-new front headon profile plan back cockpit electrics topphoto sidephoto
python model/compose-comparison.py /path/to/original/photos /tmp/scud-old /tmp/scud-new model/review --workshop
```

The view settings in `review_views.py` use source photo pixel coordinates.
The comparison images use approximate photographic camera registration.
The JPEG maps under `textures/` are sufficient to regenerate the current
model. `make-livery-maps.py` reconstructs the livery, carbon normal map and cockpit markings from the supplied
photographs using Pillow, NumPy and SciPy.

## Refinement comparison

Use the same cameras to render the previous master from
`gcs30-backup-v14.tar.gz` and the new master. Pass the two render directories
to `compose-comparison.py` in previous/new order with `--refinement paint`.
For the neutral silhouette sheet, render both masters with the `gray` option
for the `headon profile front` views and pass `--refinement gray`.

For this component revision use `gcs30-backup-v15.tar.gz` as the baseline.
Render both masters with `paint` for the `cockpit profile sidephoto electrics
topphoto` views and pass `--components paint` to the sheet composer. For the
geometry comparison use `gray` for both masters, omit `sidephoto`, and pass
`--components gray` to the composer.

## Backups

`gcs30-backup-v15.tar.gz` contains the model and generation files from before
the component revision.

`gcs30-backup-v14.tar.gz` contains the GLB, editable master, scripts and
textures immediately preceding this precision pass.

`gcs30-backup-v13.tar.gz` contains the GLB, Blender master, scripts and textures
from before the workshop revision.

`gcs30-backup-stage1.tar.gz` contains the first-stage game GLB, matching Blender
master, export scripts, and game fallback geometry scripts from commit
`d068a4f`. The original fallback remains available to the game. The archive
`gcs30-backup-v10.tar.gz` contains the version used as the base for Stage 1.
